import { createEmptyListing } from '../state.js'
import {
  buildSellerSummary,
  cleanField,
  formatWhatsAppShareText,
} from './shareFormatter.js'

const GEMINI_MODEL = 'gemini-3.5-flash-lite'
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`
const REQUEST_TIMEOUT_MS = 8000

const EDITABLE_FIELDS = new Set([
  'product_name',
  'category',
  'material',
  'craft_technique',
  'dimensions',
  'care_instructions',
  'price_inr',
  'stock_qty',
  'dispatch_days',
])

const VALID_INTENTS = new Set(['edit', 'confirm', 'decline', 'unclear'])

function getGeminiApiKey() {
  try {
    const key =
      typeof import.meta !== 'undefined' && import.meta.env
        ? import.meta.env.VITE_GEMINI_API_KEY
        : ''
    return typeof key === 'string' ? key.trim() : ''
  } catch {
    return ''
  }
}

/**
 * Returns true when an optional VITE_GEMINI_API_KEY is configured.
 */
export function isGeminiConfigured() {
  return Boolean(getGeminiApiKey())
}

async function callGeminiJson(promptText) {
  const apiKey = getGeminiApiKey()
  if (!apiKey || typeof fetch !== 'function') {
    return null
  }

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    const response = await fetch(
      `${GEMINI_ENDPOINT}?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: promptText }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.1,
          },
        }),
      }
    )

    if (!response.ok) {
      return null
    }

    const data = await response.json()
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text
    if (!rawText || typeof rawText !== 'string') {
      return null
    }

    const cleaned = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim()

    return JSON.parse(cleaned)
  } catch {
    return null
  } finally {
    clearTimeout(timeoutId)
  }
}

function sanitizeUpdatedFields(rawUpdates, currentListing) {
  const patch = {}
  if (!rawUpdates || typeof rawUpdates !== 'object') {
    return patch
  }

  const stringFields = [
    'product_name',
    'category',
    'material',
    'craft_technique',
    'dimensions',
    'care_instructions',
  ]

  for (const field of stringFields) {
    const cleaned = cleanField(rawUpdates[field])
    if (typeof cleaned === 'string') {
      patch[field] = cleaned
    }
  }

  const numericSpecs = [
    ['price_inr', (n) => n > 0],
    ['stock_qty', (n) => n > 0],
    ['dispatch_days', (n) => n >= 0],
  ]

  for (const [field, isValid] of numericSpecs) {
    const val = rawUpdates[field]
    if (val === null || val === undefined || val === '') continue
    const num = Number(val)
    if (Number.isFinite(num) && isValid(num)) {
      patch[field] = Math.round(num)
    }
  }

  if (Array.isArray(rawUpdates.whatsapp_tags)) {
    const tags = rawUpdates.whatsapp_tags
      .map((t) => cleanField(t))
      .filter((t) => typeof t === 'string')
      .map((t) => (t.startsWith('#') ? t : `#${t}`))
      .slice(0, 5)
    if (tags.length > 0) {
      patch.whatsapp_tags = tags
    }
  }

  // Never wipe existing non-empty fields with blanks
  return {
    ...currentListing,
    ...patch,
  }
}

function finalizeMergedListing(merged, editedField, lang) {
  const missing = []
  if (merged.price_inr == null) missing.push('price_inr')
  if (merged.stock_qty == null) missing.push('stock_qty')
  if (merged.dispatch_days == null) missing.push('dispatch_days')

  const nextConfidence = {
    ...merged.confidence,
    ...(editedField && Object.hasOwn(merged.confidence, editedField)
      ? { [editedField]: 1.0 }
      : {}),
  }

  const finalized = createEmptyListing({
    ...merged,
    price_candidates:
      editedField === 'price_inr' ? [] : merged.price_candidates,
    confidence: nextConfidence,
    missing_fields: missing,
  })

  const effectiveLang = lang || finalized.detected_language || 'hi-IN'
  finalized.seller_summary = buildSellerSummary(finalized, effectiveLang)
  finalized.whatsapp_share_text = formatWhatsAppShareText(finalized)
  return finalized
}

/**
 * Uses Gemini (when VITE_GEMINI_API_KEY is set) to interpret multilingual voice edits
 * for any product listing field. Returns null immediately if unconfigured or on error
 * so callers fall back silently to rule-based applyVoiceEdit.
 *
 * @param {import('../state').EMPTY_LISTING} currentListing
 * @param {string} transcript
 * @param {string} [lang]
 */
export async function aiEditListing(currentListing, transcript, lang = 'hi-IN') {
  const safeTranscript = typeof transcript === 'string' ? transcript.trim() : ''
  if (!safeTranscript || !isGeminiConfigured()) {
    return null
  }

  const snapshot = {
    product_name: currentListing?.product_name || '',
    category: currentListing?.category || '',
    material: currentListing?.material || '',
    craft_technique: currentListing?.craft_technique || '',
    dimensions: currentListing?.dimensions || '',
    care_instructions: currentListing?.care_instructions || '',
    price_inr: currentListing?.price_inr ?? null,
    stock_qty: currentListing?.stock_qty ?? null,
    dispatch_days: currentListing?.dispatch_days ?? null,
  }

  const prompt = [
    'You are an assistant for Indian artisans editing a product catalog card by voice.',
    `Seller language code: ${lang} (support Indian English, Hindi, Tamil, Kannada, Bengali, and code-mixed Hinglish/Tanglish/Kanglish/Banglish).`,
    `Current listing JSON: ${JSON.stringify(snapshot)}`,
    `Spoken user utterance: ${JSON.stringify(safeTranscript)}`,
    'Rules:',
    '1. Interpret Indian spoken numbers (e.g., saade chaar hazaar = 4500, dedh = 1.5, do sau = 200, moonu naal = 3 days).',
    '2. Classify intent as "edit", "confirm" (yes/share/ok/haan/bhej do), "decline" (no/nahi/change), or "unclear".',
    '3. For "edit", update ONLY the requested field(s) among product_name, category, material, craft_technique, dimensions, care_instructions, price_inr (integer), stock_qty (integer), dispatch_days (integer). Keep buyer-facing strings in clean English and preserve all unchanged fields.',
    '4. Identify "edited_field" (exact key of primary updated field, or null if not an edit).',
    '5. Provide a short "spoken_confirmation" in the seller language.',
    'Return strict JSON matching: {"intent":"edit|confirm|decline|unclear","edited_field":string|null,"updated_fields":{...},"spoken_confirmation":string}',
  ].join('\n')

  const parsed = await callGeminiJson(prompt)
  if (!parsed || typeof parsed !== 'object') {
    return null
  }

  const intent = VALID_INTENTS.has(parsed.intent) ? parsed.intent : 'unclear'
  const editedField = EDITABLE_FIELDS.has(parsed.edited_field)
    ? parsed.edited_field
    : null

  const merged =
    intent === 'edit'
      ? sanitizeUpdatedFields(parsed.updated_fields, currentListing)
      : createEmptyListing(currentListing)

  const listing = finalizeMergedListing(merged, editedField, lang)
  const spokenConfirmation =
    typeof parsed.spoken_confirmation === 'string'
      ? parsed.spoken_confirmation.trim()
      : ''

  return {
    intent,
    edited_field: editedField,
    listing,
    spoken_confirmation: spokenConfirmation,
  }
}

/**
 * Optional Gemini extraction for initial product descriptions when VITE_GEMINI_API_KEY
 * is set. Returns null when unconfigured or on failure so rule-based extraction runs.
 *
 * @param {string} transcript
 * @param {import('../state').EMPTY_LISTING | null} [existingListing]
 * @param {string} [lang]
 */
export async function aiExtractListing(
  transcript,
  existingListing = null,
  lang = 'hi-IN'
) {
  const safeTranscript = typeof transcript === 'string' ? transcript.trim() : ''
  if (!safeTranscript || !isGeminiConfigured()) {
    return null
  }

  const base = createEmptyListing(existingListing || {})
  const prompt = [
    'Extract structured Indian artisan product catalog fields from the spoken transcript.',
    `Detected seller language: ${lang}.`,
    `Spoken transcript: ${JSON.stringify(safeTranscript)}`,
    'Rules:',
    '1. Convert spoken Indian numbers (saade chaar hazaar = 4500, dedh = 1.5, moonu naal = 3, etc.).',
    '2. Keep buyer-facing fields (product_name, category, material, craft_technique, dimensions, care_instructions, whatsapp_tags) in clean English.',
    '3. Set price_inr, stock_qty, dispatch_days to integers or null if omitted.',
    '4. If multiple conflicting prices are given (e.g. "4200 ya 4500"), include price_candidates array of integers.',
    'Return strict JSON: {"product_name":string,"category":string,"material":string,"craft_technique":string,"dimensions":string,"care_instructions":string,"price_inr":number|null,"stock_qty":number|null,"dispatch_days":number|null,"price_candidates":number[],"whatsapp_tags":string[]}',
  ].join('\n')

  const parsed = await callGeminiJson(prompt)
  if (!parsed || typeof parsed !== 'object') {
    return null
  }

  const merged = sanitizeUpdatedFields(parsed, {
    ...base,
    detected_language: lang,
    raw_transcript: safeTranscript,
  })

  if (Array.isArray(parsed.price_candidates)) {
    const cands = [
      ...new Set(
        parsed.price_candidates
          .map((n) => Math.round(Number(n)))
          .filter((n) => Number.isFinite(n) && n > 0)
      ),
    ]
    if (cands.length > 1) {
      merged.price_candidates = cands
      merged.price_inr = cands[0]
      merged.confidence = { ...merged.confidence, price_inr: 0.45 }
    }
  }

  return finalizeMergedListing(merged, null, lang)
}
