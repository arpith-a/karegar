const SPELLING_RULES = [
  // Saree variants
  { pattern: /\b(?:saaree|sari)s\b/gi, replace: 'sarees' },
  { pattern: /\b(?:saaree|sari)\b/gi, replace: 'saree' },
  // Zari variants
  { pattern: /\bjari\b/gi, replace: 'zari' },
  // Weight units
  { pattern: /\b(?:kilo|kilos|kgs|kg)\.(?=\s|$|[,.!?])/gi, replace: 'kg' },
  { pattern: /\b(?:kilo|kilos|kgs)\b/gi, replace: 'kg' },
  { pattern: /(\d)\s*(?:kilo|kilos|kgs\.?|kg\.?)\b/gi, replace: '$1 kg' },
  // Length units
  { pattern: /\b(?:mtrs?|meters?|metres?)\b/gi, replace: 'm' },
  { pattern: /(\d)\s*(?:mtrs?|meters?|metres?)\b/gi, replace: '$1 m' },
  // Piece / quantity units
  { pattern: /\b(?:pieces|piece|pcs|pc|pice)\.?(?=\s|$|[,.!?])/gi, replace: 'piece' },
  { pattern: /(\d)\s*(?:pieces|piece|pcs\.?|pc\.?|pice)\b/gi, replace: '$1 piece' },
  // Currency variants -> ₹
  { pattern: /\b(?:rupaye|rupay|rupees|rupee|inr)\b/gi, replace: '₹' },
  { pattern: /\brs\.?\s*(?=\d)/gi, replace: '₹' },
  { pattern: /\brs\.?(?=\s|$|[,.!?])/gi, replace: '₹' },
]

/**
 * Normalizes common artisan spelling variants, transliterations, and units
 * while keeping the string clean and readable.
 *
 * @param {string} text
 * @returns {string}
 */
export function normalizeSpelling(text) {
  if (!text || typeof text !== 'string') return ''
  let normalized = text

  for (const { pattern, replace } of SPELLING_RULES) {
    normalized = normalized.replace(pattern, replace)
  }

  return normalized.replace(/\s+/g, ' ').trim()
}
