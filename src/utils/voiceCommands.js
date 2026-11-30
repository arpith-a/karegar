import { createEmptyListing } from '../state.js'
import { aiEditListing, aiExtractListing } from './aiVoiceEngine.js'
import {
  FLOW_STATES,
  createInitialFollowUpAttempts,
  getFlowPrompt,
  getNextConversationStep,
} from './conversationMachine.js'
import {
  detectConflictingNumbers,
  detectMajorityLanguage,
} from './errorHandlers.js'
import {
  buildSellerSummary,
  extractListingFromTranscript,
} from './fieldExtractor.js'
import {
  normalizeIndianDigits,
  parseSpokenNumbers,
} from './numberNormaliser.js'
import { normalizeSpelling } from './spellingNormaliser.js'

const CONFIRM_PATTERNS = [
  /\b(?:haan|han|ha|bhej\s*do|bhejo|share\s*karo|share\s*kardo|theek\s*hai|thik\s*hai|yes|yeah|yep|ok|okay|confirm|kar\s*do|kardo|aama|aamam|houdu|hyan)\b/i,
  /हाँ|हां|ठीक\s*है|भेज\s*दो|ஆமாம்|சரி|ಹೌದು|ಸರಿ|হ্যাঁ|ঠিক\s*আছে/,
]

const DECLINE_PATTERNS = [
  /\b(?:nahi|nahin|mat\s*bhejo|mat\s*karo|rukho|ruko|no|nope|venam|vendam|beda|change|edit|badal\w*)\b/i,
  /नहीं|मत\s*भेजो|வேண்டாம்|ಬೇಡ|না/,
]

const FIELD_CUES = [
  {
    field: 'price_inr',
    pattern: /\b(?:price|rate|daam|dam|keemat|cost|₹|rupaye|rupay|vilai|bele)\b|₹/i,
  },
  {
    field: 'stock_qty',
    pattern: /\b(?:stock|piece|pieces|qty|quantity|ready|available|units?|packets?|jars?|sets?)\b/i,
  },
  {
    field: 'dispatch_days',
    pattern: /\b(?:dispatch|din|days?|naal|dina|hafta|hafte|weeks?)\b/i,
  },
  {
    field: 'dimensions',
    pattern:
      /\b(?:size|length|lambai|width|height|weight|wajan|dimensions?|cm|mm|inch|inches|ft|feet|kg|gm|grams?|ml)\b|\d+\s*(?:m|g|l)\b/i,
  },
  {
    field: 'category',
    pattern: /\b(?:category|shreni|section|type)\b/i,
  },
  {
    field: 'craft_technique',
    pattern: /\b(?:craft\s*technique|craft|technique|kala|karigari)\b/i,
  },
  {
    field: 'care_instructions',
    pattern:
      /\b(?:care\s*instructions?|care|wash|dhona|clean|cleaning|store|maintenance)\b/i,
  },
  {
    field: 'material',
    pattern: /\b(?:material|fabric|kapda|cloth)\b/i,
  },
  {
    field: 'product_name',
    pattern: /\b(?:product\s*name|name|naam|title)\b/i,
  },
]

function refreshListingMeta(listing, lang) {
  const missing = []
  if (listing.price_inr === null || listing.price_inr === undefined) {
    missing.push('price_inr')
  }
  if (listing.stock_qty === null || listing.stock_qty === undefined) {
    missing.push('stock_qty')
  }
  if (listing.dispatch_days === null || listing.dispatch_days === undefined) {
    missing.push('dispatch_days')
  }

  const updated = createEmptyListing({
    ...listing,
    missing_fields: missing,
  })
  updated.seller_summary = buildSellerSummary(updated, lang)
  return updated
}

function getAsciiNormalized(transcript) {
  return normalizeIndianDigits(normalizeSpelling(transcript || '')).replace(
    /(\d),(?=\d)/g,
    '$1'
  )
}

function resolveFollowUpTurn({
  transcript,
  currentListing,
  followUpField,
  followUpAttempts,
  lang,
}) {
  const ascii = getAsciiNormalized(transcript)
  const parsedNumbers = parseSpokenNumbers(ascii)
  const extracted = extractListingFromTranscript(transcript, null, lang)

  const nextAttempts = {
    ...createInitialFollowUpAttempts(),
    ...followUpAttempts,
    [followUpField]: (followUpAttempts?.[followUpField] ?? 0) + 1,
  }

  const patch = {}
  let updatedField = null

  if (followUpField === 'price_inr') {
    const val =
      extracted.price_inr !== null
        ? extracted.price_inr
        : parsedNumbers[0]?.value != null
          ? Math.round(parsedNumbers[0].value)
          : null

    if (val !== null) {
      patch.price_inr = val
      patch.price_candidates = []
      patch.confidence = {
        ...currentListing.confidence,
        price_inr: val < 20 || val > 500000 ? 0.4 : 0.95,
      }
      updatedField = 'price_inr'
    }
  } else if (followUpField === 'stock_qty') {
    const val =
      extracted.stock_qty !== null
        ? extracted.stock_qty
        : parsedNumbers[0]?.value != null
          ? Math.round(parsedNumbers[0].value)
          : null

    if (val !== null) {
      patch.stock_qty = val
      patch.confidence = {
        ...currentListing.confidence,
        stock_qty: val <= 0 || val > 1000 ? 0.4 : 0.95,
      }
      updatedField = 'stock_qty'
    }
  } else if (followUpField === 'dispatch_days') {
    const val =
      extracted.dispatch_days !== null
        ? extracted.dispatch_days
        : parsedNumbers[0]?.value != null
          ? Math.round(parsedNumbers[0].value)
          : null

    if (val !== null) {
      patch.dispatch_days = val
      updatedField = 'dispatch_days'
    }
  }

  const updatedListing = refreshListingMeta(
    { ...currentListing, ...patch },
    lang
  )
  const nextStep = getNextConversationStep(updatedListing, nextAttempts)

  return {
    listing: updatedListing,
    flowState: nextStep.flowState,
    followUpField: nextStep.followUpField,
    followUpAttempts: nextAttempts,
    lastEditedField: updatedField,
    prompt: getFlowPrompt(
      nextStep.flowState,
      updatedListing,
      lang,
      nextStep.followUpField
    ),
    isConfirmed: false,
    shouldOpenConfirmCard: false,
  }
}

function resolveDisambiguateTurn({
  transcript,
  currentListing,
  followUpField,
  followUpAttempts,
  lang,
}) {
  const candidates = currentListing.price_candidates || []
  const ascii = getAsciiNormalized(transcript)
  const parsed = parseSpokenNumbers(ascii)
  const targetField = followUpField || 'price_inr'

  // Single-question implausible value confirmation (when no multiple price_candidates exist)
  if (candidates.length <= 1) {
    const nextAttempts = {
      ...createInitialFollowUpAttempts(),
      ...followUpAttempts,
      [targetField]: (followUpAttempts?.[targetField] ?? 0) + 1,
    }

    const isConfirm = CONFIRM_PATTERNS.some((p) => p.test(transcript))
    const isDecline = DECLINE_PATTERNS.some((p) => p.test(transcript))
    const extracted = extractListingFromTranscript(transcript, null, lang)

    if (isConfirm && parsed.length === 0) {
      const updatedListing = refreshListingMeta(
        {
          ...currentListing,
          confidence: {
            ...currentListing.confidence,
            ...(Object.hasOwn(currentListing.confidence, targetField)
              ? { [targetField]: 1.0 }
              : {}),
          },
        },
        lang
      )
      const nextStep = getNextConversationStep(updatedListing, nextAttempts)
      return {
        listing: updatedListing,
        flowState: nextStep.flowState,
        followUpField: nextStep.followUpField,
        followUpAttempts: nextAttempts,
        lastEditedField: targetField,
        prompt: getFlowPrompt(
          nextStep.flowState,
          updatedListing,
          lang,
          nextStep.followUpField
        ),
        isConfirmed: false,
        shouldOpenConfirmCard: false,
      }
    }

    if (targetField === 'dimensions' && extracted.dimensions) {
      const updatedListing = refreshListingMeta(
        {
          ...currentListing,
          dimensions: extracted.dimensions,
          confidence: {
            ...currentListing.confidence,
            dimensions: extracted.confidence.dimensions,
          },
        },
        lang
      )
      const nextStep = getNextConversationStep(updatedListing, nextAttempts)
      return {
        listing: updatedListing,
        flowState: nextStep.flowState,
        followUpField: nextStep.followUpField,
        followUpAttempts: nextAttempts,
        lastEditedField: 'dimensions',
        prompt: getFlowPrompt(
          nextStep.flowState,
          updatedListing,
          lang,
          nextStep.followUpField
        ),
        isConfirmed: false,
        shouldOpenConfirmCard: false,
      }
    }

    if (parsed.length > 0 && (targetField === 'price_inr' || targetField === 'stock_qty')) {
      const val = Math.round(parsed[0].value)
      const updatedListing = refreshListingMeta(
        {
          ...currentListing,
          [targetField]: val,
          price_candidates:
            targetField === 'price_inr' ? [] : currentListing.price_candidates,
          confidence: {
            ...currentListing.confidence,
            [targetField]: 0.95,
          },
        },
        lang
      )
      const nextStep = getNextConversationStep(updatedListing, nextAttempts)
      return {
        listing: updatedListing,
        flowState: nextStep.flowState,
        followUpField: nextStep.followUpField,
        followUpAttempts: nextAttempts,
        lastEditedField: targetField,
        prompt: getFlowPrompt(
          nextStep.flowState,
          updatedListing,
          lang,
          nextStep.followUpField
        ),
        isConfirmed: false,
        shouldOpenConfirmCard: false,
      }
    }

    if (isDecline && (targetField === 'price_inr' || targetField === 'stock_qty')) {
      return {
        listing: currentListing,
        flowState: FLOW_STATES.FOLLOW_UP,
        followUpField: targetField,
        followUpAttempts: nextAttempts,
        lastEditedField: null,
        prompt: getFlowPrompt(
          FLOW_STATES.FOLLOW_UP,
          currentListing,
          lang,
          targetField
        ),
        isConfirmed: false,
        shouldOpenConfirmCard: false,
      }
    }
  }

  let chosenPrice = null

  if (/\b(?:first|pehla|pehle|1st)\b/i.test(ascii) && candidates[0] != null) {
    chosenPrice = candidates[0]
  } else if (
    /\b(?:second|doosra|dusra|2nd)\b/i.test(ascii) &&
    candidates[1] != null
  ) {
    chosenPrice = candidates[1]
  } else if (parsed.length > 0) {
    const exact = parsed.find((n) => candidates.includes(Math.round(n.value)))
    if (exact) {
      chosenPrice = Math.round(exact.value)
    } else {
      const plausible = parsed.find((n) => n.value >= 20)
      if (plausible) chosenPrice = Math.round(plausible.value)
    }
  }

  if (chosenPrice === null) {
    return {
      listing: currentListing,
      flowState: FLOW_STATES.DISAMBIGUATE,
      followUpField: targetField,
      followUpAttempts,
      lastEditedField: null,
      prompt: `${getFlowPrompt('UNCLEAR', currentListing, lang)} ${getFlowPrompt(
        FLOW_STATES.DISAMBIGUATE,
        currentListing,
        lang
      )}`,
      isConfirmed: false,
      shouldOpenConfirmCard: false,
    }
  }

  const updatedListing = refreshListingMeta(
    {
      ...currentListing,
      price_inr: chosenPrice,
      price_candidates: [],
      confidence: {
        ...currentListing.confidence,
        price_inr: chosenPrice < 20 || chosenPrice > 500000 ? 0.4 : 0.95,
      },
    },
    lang
  )

  const nextStep = getNextConversationStep(updatedListing, followUpAttempts)

  return {
    listing: updatedListing,
    flowState: nextStep.flowState,
    followUpField: nextStep.followUpField,
    followUpAttempts,
    lastEditedField: 'price_inr',
    prompt: getFlowPrompt(
      nextStep.flowState,
      updatedListing,
      lang,
      nextStep.followUpField
    ),
    isConfirmed: false,
    shouldOpenConfirmCard: false,
  }
}

function buildEditAck(field, listing, lang) {
  const isHi = !lang || lang === 'hi-IN'
  switch (field) {
    case 'product_name':
      return isHi
        ? `Product naam ${listing.product_name} update ho gaya.`
        : `Product name updated to ${listing.product_name}.`
    case 'category':
      return isHi
        ? `Category ${listing.category} update ho gayi.`
        : `Category updated to ${listing.category}.`
    case 'craft_technique':
      return isHi
        ? `Craft technique ${listing.craft_technique} update ho gaya.`
        : `Craft technique updated to ${listing.craft_technique}.`
    case 'price_inr':
      return isHi
        ? `Price ₹${listing.price_inr?.toLocaleString('en-IN')} update ho gaya.`
        : `Price updated to ₹${listing.price_inr?.toLocaleString('en-IN')}.`
    case 'stock_qty':
      return isHi
        ? `Stock ${listing.stock_qty} piece update ho gaya.`
        : `Stock updated to ${listing.stock_qty} pieces.`
    case 'dispatch_days':
      return isHi
        ? `Dispatch ${listing.dispatch_days} din update ho gaya.`
        : `Dispatch updated to ${listing.dispatch_days} days.`
    case 'dimensions':
      return isHi
        ? `Size ${listing.dimensions} update ho gaya.`
        : `Dimensions updated to ${listing.dimensions}.`
    case 'material':
      return isHi
        ? `Material ${listing.material} update ho gaya.`
        : `Material updated to ${listing.material}.`
    case 'care_instructions':
      return isHi
        ? `Care instructions update ho gaya.`
        : `Care instructions updated.`
    default:
      return isHi ? `Details update ho gaye.` : `Details updated.`
  }
}

function extractCueValue(transcript, cuePattern) {
  const stripped = String(transcript || '')
    .replace(cuePattern, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  const cleaned = stripped
    .replace(/^[:=\-\s]+/, '')
    .replace(
      /^(?:is|are|hai|ho|to|ko|ka|ki|ke|as|set|update|change|make|karo|kardo|rakho|badal\w*)\b[\s:=-]*/i,
      ''
    )
    .replace(
      /\b(?:hai|karo|kardo|kar\s*do|rakho|rakh\s*do|bana\s*do|banao|set\s*karo|update\s*karo|change\s*karo|please|pls|batao)\s*$/gi,
      ''
    )
    .trim()

  return cleaned.replace(/^['"]|['"]$/g, '').trim()
}

function tryTargetedEdit(transcript, currentListing, lang) {
  const ascii = getAsciiNormalized(transcript)
  const parsed = parseSpokenNumbers(ascii)
  const extracted = extractListingFromTranscript(transcript, null, lang)

  const matchedCue = FIELD_CUES.find(({ pattern }) => pattern.test(ascii))

  if (matchedCue?.field === 'price_inr') {
    const val =
      extracted.price_inr !== null
        ? extracted.price_inr
        : parsed[0]?.value != null
          ? Math.round(parsed[0].value)
          : null
    if (val !== null) {
      return {
        field: 'price_inr',
        patch: {
          price_inr: val,
          price_candidates: [],
          confidence: {
            ...currentListing.confidence,
            price_inr: val < 20 || val > 500000 ? 0.4 : 0.95,
          },
        },
      }
    }
  }

  if (matchedCue?.field === 'stock_qty') {
    const val =
      extracted.stock_qty !== null
        ? extracted.stock_qty
        : parsed[0]?.value != null
          ? Math.round(parsed[0].value)
          : null
    if (val !== null) {
      return {
        field: 'stock_qty',
        patch: {
          stock_qty: val,
          confidence: {
            ...currentListing.confidence,
            stock_qty: val <= 0 || val > 1000 ? 0.4 : 0.95,
          },
        },
      }
    }
  }

  if (matchedCue?.field === 'dispatch_days') {
    const val =
      extracted.dispatch_days !== null
        ? extracted.dispatch_days
        : parsed[0]?.value != null
          ? Math.round(parsed[0].value)
          : null
    if (val !== null) {
      return {
        field: 'dispatch_days',
        patch: { dispatch_days: val },
      }
    }
  }

  if (matchedCue?.field === 'dimensions') {
    const dimVal =
      extracted.dimensions || extractCueValue(ascii, matchedCue.pattern)
    if (dimVal) {
      const dimConf = extracted.dimensions
        ? extracted.confidence.dimensions
        : /\d/.test(dimVal)
          ? 0.95
          : 0.7
      return {
        field: 'dimensions',
        patch: {
          dimensions: dimVal,
          confidence: {
            ...currentListing.confidence,
            dimensions: dimConf,
          },
        },
      }
    }
  }

  if (matchedCue?.field === 'category') {
    const catVal =
      (extracted.category && extracted.category !== 'General'
        ? extracted.category
        : '') || extractCueValue(transcript, matchedCue.pattern)
    if (catVal) {
      return { field: 'category', patch: { category: catVal } }
    }
  }

  if (matchedCue?.field === 'craft_technique') {
    const craftVal =
      extracted.craft_technique || extractCueValue(transcript, matchedCue.pattern)
    if (craftVal) {
      return { field: 'craft_technique', patch: { craft_technique: craftVal } }
    }
  }

  if (matchedCue?.field === 'material') {
    const matVal =
      extracted.material || extractCueValue(transcript, matchedCue.pattern)
    if (matVal) {
      return { field: 'material', patch: { material: matVal } }
    }
  }

  if (matchedCue?.field === 'care_instructions') {
    const careVal =
      extracted.care_instructions ||
      extractCueValue(transcript, matchedCue.pattern)
    if (careVal) {
      return { field: 'care_instructions', patch: { care_instructions: careVal } }
    }
  }

  if (matchedCue?.field === 'product_name') {
    const nameVal =
      extractCueValue(transcript, matchedCue.pattern) || extracted.product_name
    if (nameVal) {
      return { field: 'product_name', patch: { product_name: nameVal } }
    }
  }

  // Fallback field-specific edits without explicit cue word
  if (extracted.price_inr !== null) {
    return {
      field: 'price_inr',
      patch: {
        price_inr: extracted.price_inr,
        price_candidates: extracted.price_candidates,
        confidence: {
          ...currentListing.confidence,
          price_inr: extracted.confidence.price_inr,
        },
      },
    }
  }
  if (extracted.stock_qty !== null) {
    return {
      field: 'stock_qty',
      patch: {
        stock_qty: extracted.stock_qty,
        confidence: {
          ...currentListing.confidence,
          stock_qty: extracted.confidence.stock_qty,
        },
      },
    }
  }
  if (extracted.dispatch_days !== null) {
    return {
      field: 'dispatch_days',
      patch: { dispatch_days: extracted.dispatch_days },
    }
  }
  if (extracted.dimensions) {
    return {
      field: 'dimensions',
      patch: {
        dimensions: extracted.dimensions,
        confidence: {
          ...currentListing.confidence,
          dimensions: extracted.confidence.dimensions,
        },
      },
    }
  }
  if (extracted.craft_technique) {
    return {
      field: 'craft_technique',
      patch: { craft_technique: extracted.craft_technique },
    }
  }
  if (extracted.material) {
    return { field: 'material', patch: { material: extracted.material } }
  }
  if (extracted.care_instructions) {
    return {
      field: 'care_instructions',
      patch: { care_instructions: extracted.care_instructions },
    }
  }
  if (extracted.product_name) {
    return {
      field: 'product_name',
      patch: { product_name: extracted.product_name },
    }
  }
  if (extracted.category && extracted.category !== 'General') {
    return {
      field: 'category',
      patch: { category: extracted.category },
    }
  }

  return null
}

function resolveReviewOrEditTurn({
  flowState,
  transcript,
  currentListing,
  followUpAttempts,
  lang,
}) {
  const hasExplicitFieldCue = FIELD_CUES.some(({ pattern }) =>
    pattern.test(transcript)
  )
  const isConfirm = CONFIRM_PATTERNS.some((p) => p.test(transcript))
  const isDecline = DECLINE_PATTERNS.some((p) => p.test(transcript))

  if (isConfirm && !hasExplicitFieldCue && !isDecline) {
    return {
      listing: currentListing,
      flowState: FLOW_STATES.READY_TO_SHARE,
      followUpField: null,
      followUpAttempts,
      lastEditedField: null,
      prompt: getFlowPrompt(FLOW_STATES.READY_TO_SHARE, currentListing, lang),
      isConfirmed: true,
      shouldOpenConfirmCard: true,
    }
  }

  const editResult = tryTargetedEdit(transcript, currentListing, lang)
  if (editResult) {
    const updatedListing = refreshListingMeta(
      { ...currentListing, ...editResult.patch },
      lang
    )
    const nextStep = getNextConversationStep(updatedListing, followUpAttempts)
    const ack = buildEditAck(editResult.field, updatedListing, lang)
    const nextPrompt = getFlowPrompt(
      nextStep.flowState,
      updatedListing,
      lang,
      nextStep.followUpField
    )
    return {
      listing: updatedListing,
      flowState: nextStep.flowState,
      followUpField: nextStep.followUpField,
      followUpAttempts,
      lastEditedField: editResult.field,
      prompt: `${ack} ${nextPrompt}`.trim(),
      isConfirmed: false,
      shouldOpenConfirmCard: false,
    }
  }

  if (isDecline) {
    return {
      listing: currentListing,
      flowState: FLOW_STATES.AWAITING_EDIT,
      followUpField: null,
      followUpAttempts,
      lastEditedField: null,
      prompt: getFlowPrompt(FLOW_STATES.AWAITING_EDIT, currentListing, lang),
      isConfirmed: false,
      shouldOpenConfirmCard: false,
    }
  }

  return {
    listing: currentListing,
    flowState,
    followUpField: null,
    followUpAttempts,
    lastEditedField: null,
    prompt: getFlowPrompt('UNCLEAR', currentListing, lang),
    isConfirmed: false,
    shouldOpenConfirmCard: false,
  }
}

/**
 * Resolves a spoken reply during FOLLOW_UP, DISAMBIGUATE, READ_BACK, or AWAITING_EDIT.
 */
export function resolveVoiceTurn({
  flowState,
  transcript,
  currentListing,
  followUpField = null,
  followUpAttempts = createInitialFollowUpAttempts(),
  lang = 'hi-IN',
}) {
  const safeTranscript = typeof transcript === 'string' ? transcript.trim() : ''

  if (!safeTranscript) {
    return {
      listing: currentListing,
      flowState,
      followUpField,
      followUpAttempts,
      lastEditedField: null,
      prompt: getFlowPrompt('UNCLEAR', currentListing, lang),
      isConfirmed: false,
      shouldOpenConfirmCard: false,
    }
  }

  if (flowState === FLOW_STATES.FOLLOW_UP && followUpField) {
    return resolveFollowUpTurn({
      transcript: safeTranscript,
      currentListing,
      followUpField,
      followUpAttempts,
      lang,
    })
  }

  if (flowState === FLOW_STATES.DISAMBIGUATE) {
    return resolveDisambiguateTurn({
      transcript: safeTranscript,
      currentListing,
      followUpField,
      followUpAttempts,
      lang,
    })
  }

  if (
    flowState === FLOW_STATES.READ_BACK ||
    flowState === FLOW_STATES.AWAITING_EDIT
  ) {
    return resolveReviewOrEditTurn({
      flowState,
      transcript: safeTranscript,
      currentListing,
      followUpAttempts,
      lang,
    })
  }

  return {
    listing: currentListing,
    flowState,
    followUpField,
    followUpAttempts,
    lastEditedField: null,
    prompt: '',
    isConfirmed: false,
    shouldOpenConfirmCard: false,
  }
}

/**
 * Shared real pipeline entry point used by both live RecordView and DemoRunner.
 * Routes initial captures through detectMajorityLanguage, extractListingFromTranscript,
 * detectConflictingNumbers, and getNextConversationStep; routes subsequent turns through
 * resolveVoiceTurn.
 */
export function runRealPipelineTurn({
  spokenText,
  isInitialCapture = false,
  currentListing,
  flowState = FLOW_STATES.IDLE,
  followUpField = null,
  followUpAttempts = createInitialFollowUpAttempts(),
  selectedLanguage = 'hi-IN',
  conflictField = null,
}) {
  const trimmed = typeof spokenText === 'string' ? spokenText.trim() : ''
  const detectedLang = detectMajorityLanguage(trimmed, selectedLanguage)

  if (
    isInitialCapture ||
    flowState === FLOW_STATES.IDLE ||
    flowState === FLOW_STATES.CAPTURING
  ) {
    const extracted = extractListingFromTranscript(
      trimmed,
      currentListing,
      detectedLang
    )
    const freshAttempts = createInitialFollowUpAttempts()
    const conflict = detectConflictingNumbers(trimmed, detectedLang)

    let nextStep = getNextConversationStep(extracted, freshAttempts)
    let prompt = getFlowPrompt(
      nextStep.flowState,
      extracted,
      detectedLang,
      nextStep.followUpField
    )

    if (conflict.hasConflict && conflict.conflictField !== 'price_inr') {
      nextStep = {
        flowState: FLOW_STATES.AWAITING_EDIT,
        followUpField: conflict.conflictField,
      }
      prompt = conflict.message
    }

    return {
      listing: extracted,
      detectedLang,
      isAutoDetected: detectedLang !== selectedLanguage,
      flowState: nextStep.flowState,
      followUpField: nextStep.followUpField,
      followUpAttempts: freshAttempts,
      lastEditedField: null,
      isConfirmed: false,
      shouldOpenConfirmCard: false,
      prompt,
      conflict,
    }
  }

  const turnConflict = detectConflictingNumbers(trimmed, detectedLang)
  if (turnConflict.hasConflict) {
    return {
      listing: currentListing,
      detectedLang,
      isAutoDetected: detectedLang !== selectedLanguage,
      flowState,
      followUpField,
      followUpAttempts,
      lastEditedField: null,
      isConfirmed: false,
      shouldOpenConfirmCard: false,
      prompt: turnConflict.message,
      conflict: turnConflict,
    }
  }

  const result = resolveVoiceTurn({
    flowState,
    transcript: trimmed,
    currentListing,
    followUpField,
    followUpAttempts,
    lang: detectedLang,
  })

  const resolvedConflict =
    result.lastEditedField &&
    (!conflictField || result.lastEditedField === conflictField)

  return {
    ...result,
    detectedLang,
    isAutoDetected: detectedLang !== selectedLanguage,
    conflict: resolvedConflict
      ? { hasConflict: false, conflictField: null, candidates: [], message: '' }
      : null,
  }
}

/**
 * Rule-based voice edit fallback matching the aiEditListing return contract.
 *
 * @param {import('../state').EMPTY_LISTING} currentListing
 * @param {string} transcript
 * @param {string} [lang]
 */
export function applyVoiceEdit(currentListing, transcript, lang = 'hi-IN') {
  const effectiveLang = lang || currentListing?.detected_language || 'hi-IN'
  const result = resolveVoiceTurn({
    flowState: FLOW_STATES.AWAITING_EDIT,
    transcript,
    currentListing,
    lang: effectiveLang,
  })

  return {
    ...result,
    edited_field: result.lastEditedField,
    spoken_confirmation: result.prompt,
  }
}

/**
 * Async hybrid pipeline that tries Gemini (when VITE_GEMINI_API_KEY is configured)
 * for extraction or voice edits, and silently falls back to the deterministic
 * rule-based pipeline whenever unconfigured or on API failure/rate limit.
 */
export async function runHybridPipelineTurn({
  spokenText,
  isInitialCapture = false,
  currentListing,
  flowState = FLOW_STATES.IDLE,
  followUpField = null,
  followUpAttempts = createInitialFollowUpAttempts(),
  selectedLanguage = 'hi-IN',
  conflictField = null,
}) {
  const trimmed = typeof spokenText === 'string' ? spokenText.trim() : ''
  const detectedLang = detectMajorityLanguage(trimmed, selectedLanguage)

  const isCapture =
    isInitialCapture ||
    flowState === FLOW_STATES.IDLE ||
    flowState === FLOW_STATES.CAPTURING

  if (trimmed && isCapture) {
    const aiListing = await aiExtractListing(trimmed, currentListing, detectedLang)
    if (aiListing && aiListing.product_name) {
      const freshAttempts = createInitialFollowUpAttempts()
      const conflict = detectConflictingNumbers(trimmed, detectedLang)
      let nextStep = getNextConversationStep(aiListing, freshAttempts)
      let prompt = getFlowPrompt(
        nextStep.flowState,
        aiListing,
        detectedLang,
        nextStep.followUpField
      )

      if (conflict.hasConflict && conflict.conflictField !== 'price_inr') {
        nextStep = {
          flowState: FLOW_STATES.AWAITING_EDIT,
          followUpField: conflict.conflictField,
        }
        prompt = conflict.message
      }

      return {
        listing: aiListing,
        detectedLang,
        isAutoDetected: detectedLang !== selectedLanguage,
        flowState: nextStep.flowState,
        followUpField: nextStep.followUpField,
        followUpAttempts: freshAttempts,
        lastEditedField: null,
        isConfirmed: false,
        shouldOpenConfirmCard: false,
        prompt,
        conflict,
      }
    }
  }

  if (
    trimmed &&
    (flowState === FLOW_STATES.AWAITING_EDIT ||
      flowState === FLOW_STATES.READ_BACK)
  ) {
    const aiResult = await aiEditListing(currentListing, trimmed, detectedLang)
    if (aiResult && aiResult.intent !== 'unclear') {
      if (aiResult.intent === 'confirm') {
        return {
          listing: currentListing,
          detectedLang,
          isAutoDetected: detectedLang !== selectedLanguage,
          flowState: FLOW_STATES.READY_TO_SHARE,
          followUpField: null,
          followUpAttempts,
          lastEditedField: null,
          isConfirmed: true,
          shouldOpenConfirmCard: true,
          prompt:
            aiResult.spoken_confirmation ||
            getFlowPrompt(FLOW_STATES.READY_TO_SHARE, currentListing, detectedLang),
          conflict: null,
        }
      }

      if (aiResult.intent === 'decline') {
        return {
          listing: currentListing,
          detectedLang,
          isAutoDetected: detectedLang !== selectedLanguage,
          flowState: FLOW_STATES.AWAITING_EDIT,
          followUpField: null,
          followUpAttempts,
          lastEditedField: null,
          isConfirmed: false,
          shouldOpenConfirmCard: false,
          prompt:
            aiResult.spoken_confirmation ||
            getFlowPrompt(FLOW_STATES.AWAITING_EDIT, currentListing, detectedLang),
          conflict: null,
        }
      }

      if (aiResult.intent === 'edit' && aiResult.edited_field) {
        const nextStep = getNextConversationStep(
          aiResult.listing,
          followUpAttempts
        )
        const nextPrompt = getFlowPrompt(
          nextStep.flowState,
          aiResult.listing,
          detectedLang,
          nextStep.followUpField
        )
        const ack = aiResult.spoken_confirmation || ''
        const resolvedConflict =
          !conflictField || aiResult.edited_field === conflictField

        return {
          listing: aiResult.listing,
          detectedLang,
          isAutoDetected: detectedLang !== selectedLanguage,
          flowState: nextStep.flowState,
          followUpField: nextStep.followUpField,
          followUpAttempts,
          lastEditedField: aiResult.edited_field,
          isConfirmed: false,
          shouldOpenConfirmCard: false,
          prompt: `${ack} ${nextPrompt}`.trim(),
          conflict: resolvedConflict
            ? { hasConflict: false, conflictField: null, candidates: [], message: '' }
            : null,
        }
      }
    }
  }

  return runRealPipelineTurn({
    spokenText: trimmed,
    isInitialCapture,
    currentListing,
    flowState,
    followUpField,
    followUpAttempts,
    selectedLanguage,
    conflictField,
  })
}
