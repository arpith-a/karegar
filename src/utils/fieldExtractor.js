import { createEmptyListing } from '../state.js'
import { detectConflictingNumbers } from './errorHandlers.js'
import {
  extractPriceCandidates,
  normalizeIndianDigits,
  parseSpokenNumbers,
} from './numberNormaliser.js'
import { detectLanguageFromText } from './speech.js'
import { buildSellerSummary } from './shareFormatter.js'
import { normalizeSpelling } from './spellingNormaliser.js'

export { buildSellerSummary }

const CATEGORY_RULES = [
  {
    category: 'Handloom & Sarees',
    keywords: [
      'saree',
      'sarees',
      'saadi',
      'साड़ी',
      'புடவை',
      'சேலை',
      'ಸೀರೆ',
      'শাড়ি',
      'banarasi',
      'chanderi',
      'kanchipuram',
      'kanjeevaram',
      'jamdani',
      'paithani',
      'patola',
      'tussar',
      'tant',
      'taant',
      'dupatta',
      'stole',
      'shawl',
      'handloom',
    ],
  },
  {
    category: 'Pottery & Clay',
    keywords: [
      'pottery',
      'terracotta',
      'clay',
      'mitti',
      'matti',
      'मिट्टी',
      'matka',
      'मटका',
      'kulhad',
      'diya',
      'diyas',
      'दीया',
      'ceramic',
      'surahi',
      'planter',
      'vase',
    ],
  },
  {
    category: 'Block Prints & Textiles',
    keywords: [
      'block print',
      'ajrakh',
      'bagru',
      'sanganeri',
      'kalamkari',
      'ikat',
      'bandhani',
      'bedsheet',
      'chadar',
      'cushion',
      'tablecloth',
      'kurti',
      'kurta',
      'chikankari',
      'kantha',
      'phulkari',
      'fabric',
    ],
  },
  {
    category: 'Home Foods',
    keywords: [
      'pickle',
      'achaar',
      'achar',
      'अचार',
      'papad',
      'masala',
      'मसाला',
      'spice',
      'spices',
      'honey',
      'shahad',
      'शहद',
      'ghee',
      'laddu',
      'ladoo',
      'jaggery',
      'gur',
      'chutney',
      'namkeen',
      'tea',
      'coffee',
    ],
  },
  {
    category: 'Handmade Crafts',
    keywords: [
      'bamboo',
      'बांस',
      'cane',
      'jute',
      'जूट',
      'basket',
      'tokri',
      'brass',
      'पीतल',
      'pital',
      'copper',
      'wood',
      'wooden',
      'lakdi',
      'dhokra',
      'madhubani',
      'warli',
      'pattachitra',
      'bangle',
      'bangles',
      'earring',
      'earrings',
      'necklace',
      'jewellery',
      'jewelry',
      'lamp',
      'vilakku',
      'deepam',
      'idol',
      'handmade',
      'handcrafted',
    ],
  },
]

const MATERIAL_RULES = [
  { label: 'Pure Chanderi Silk', pattern: /\bchanderi\b.*\bsilk\b|\bsilk\b.*\bchanderi\b/i },
  { label: 'Pure Banarasi Silk', pattern: /\bbanarasi\b.*\bsilk\b|\bsilk\b.*\bbanarasi\b/i },
  { label: 'Kanchipuram Silk', pattern: /\b(?:kanchipuram|kanjeevaram)\b.*\b(?:silk|pattu)\b|\b(?:silk|pattu)\b.*\b(?:kanchipuram|kanjeevaram)\b/i },
  { label: 'Tussar Silk', pattern: /\btussar\b/i },
  { label: 'Pure Silk', pattern: /\bsilk\b|\bresham\b|\bpattu\b|சில்க்|பட்டு|ರೇಷ್ಮೆ|রেশম|সিল্ক/i },
  { label: 'Organic Cotton', pattern: /\borganic\s+cotton\b/i },
  { label: 'Handloom Cotton', pattern: /\bcotton\b|\bsooti\b|\bkhadi\b|\btant\b|\btaant\b|कॉटन|सूती|பருத்தி|ಹತ್ತಿ|সুতি/i },
  { label: 'Kanchipuram Silk', pattern: /\b(?:kanchipuram|kanjeevaram)\b/i },
  { label: 'Terracotta Clay', pattern: /\bterracotta\b|\bclay\b|\bmitti\b|\bmatti\b|मिट्टी/i },
  { label: 'Bamboo & Cane', pattern: /\bbamboo\b|\bcane\b|बांस/i },
  { label: 'Natural Jute', pattern: /\bjute\b|जूट/i },
  { label: 'Pure Brass', pattern: /\bbrass\b|\bpital\b|पीतल/i },
  { label: 'Pure Copper', pattern: /\bcopper\b|\btamba\b/i },
  { label: 'Solid Wood', pattern: /\bwooden\b|\bwood\b|\blakdi\b|\bsheesham\b|\bteak\b/i },
]

const CRAFT_RULES = [
  { label: 'Handwoven with Zari Border', pattern: /\bzari\b/i },
  {
    label: 'Handloom Woven',
    pattern: /\bhandloom\b|\bhandwoven\b|\bhand\s*woven\b|\bhaath\s*(?:se|ka)?\s*buna\b|\bweav|\blook\b|\bloom\b|கைத்தறி|ಕೈಮಗ್ಗ|তাঁত/i,
  },
  {
    label: 'Hand-block Printed',
    pattern: /\bblock\s*print|\bajrakh\b|\bbagru\b|\bsanganeri\b|\bkalamkari\b/i,
  },
  {
    label: 'Hand-embroidered',
    pattern: /\bembroid|\bchikankari\b|\bkantha\b|\bphulkari\b|\bzardozi\b|\baari\b/i,
  },
  {
    label: "Hand-thrown on Potter's Wheel",
    pattern: /\bpottery\b|\bterracotta\b|\bmatka\b|\bkulhad\b|\bdiya\b|\bpotter\b/i,
  },
  {
    label: 'Hand-painted',
    pattern: /\bmadhubani\b|\bwarli\b|\bpattachitra\b|\bhand\s*paint/i,
  },
  {
    label: 'Homemade Small-Batch',
    pattern: /\bhomemade\b|\bghar\s*ka\s*bana\b|\bachaar\b|\bachar\b|\bpapad\b|\bmasala\b|\bhoney\b/i,
  },
  {
    label: 'Handmade',
    pattern: /\bhandmade\b|\bhandcrafted\b|\bhaath\s*se\b|\bartisan\b/i,
  },
]

const ORIGIN_MODIFIERS = [
  { label: 'Banarasi', pattern: /\bbanarasi\b/i },
  { label: 'Chanderi', pattern: /\bchanderi\b/i },
  { label: 'Kanchipuram', pattern: /\b(?:kanchipuram|kanjeevaram)\b/i },
  { label: 'Jamdani', pattern: /\bjamdani\b/i },
  { label: 'Paithani', pattern: /\bpaithani\b/i },
  { label: 'Tussar', pattern: /\btussar\b/i },
  { label: 'Ajrakh', pattern: /\bajrakh\b/i },
  { label: 'Bagru', pattern: /\bbagru\b/i },
  { label: 'Kalamkari', pattern: /\bkalamkari\b/i },
  { label: 'Madhubani', pattern: /\bmadhubani\b/i },
  { label: 'Warli', pattern: /\bwarli\b/i },
  { label: 'Bandhani', pattern: /\bbandhani\b/i },
  { label: 'Jaipuri', pattern: /\bjaipuri\b/i },
]

const PRODUCT_NOUNS = [
  { label: 'Saree', pattern: /\bsarees?\b|\bsaadi\b|साड़ी|புடவை|சேலை|ಸೀರೆ|শাড়ি/i },
  { label: 'Dupatta', pattern: /\bdupatta\b|दुपट्टा/i },
  { label: 'Stole', pattern: /\bstole\b/i },
  { label: 'Shawl', pattern: /\bshawl\b|शॉल/i },
  { label: 'Kurti', pattern: /\bkurti\b|\bkurta\b/i },
  { label: 'Bedsheet', pattern: /\bbedsheet\b|\bchadar\b/i },
  { label: 'Cushion Cover', pattern: /\bcushion\b/i },
  { label: 'Diya Set', pattern: /\bdiyas?\b|दीया/i },
  { label: 'Clay Matka', pattern: /\bmatka\b|मटका/i },
  { label: 'Kulhad Set', pattern: /\bkulhad\b/i },
  { label: 'Terracotta Pot', pattern: /\bterracotta\b.*\bpot\b|\bplanter\b|\bvase\b|\bsurahi\b/i },
  { label: 'Woven Basket', pattern: /\bbasket\b|\btokri\b/i },
  { label: 'Brass Lamp', pattern: /\b(?:brass|pital)\b.*\b(?:lamp|diya|vilakku|deepam)\b|\bvilakku\b|\bdeepam\b/i },
  { label: 'Brass Decor', pattern: /\bbrass\b|\bpital\b|पीतल/i },
  { label: 'Bangles', pattern: /\bbangles?\b/i },
  { label: 'Necklace', pattern: /\bnecklace\b/i },
  { label: 'Earrings', pattern: /\bearrings?\b/i },
  { label: 'Painting', pattern: /\bpainting\b|\bmadhubani\b|\bwarli\b|\bpattachitra\b/i },
  { label: 'Homemade Pickle', pattern: /\bpickle\b|\bachaar\b|\bachar\b|अचार/i },
  { label: 'Spice Blend', pattern: /\bmasala\b|\bspices?\b|मसाला/i },
  { label: 'Raw Forest Honey', pattern: /\bhoney\b|\bshahad\b|शहद/i },
  { label: 'Papad', pattern: /\bpapad\b/i },
]

const CARE_RULES = [
  { label: 'Dry clean only', pattern: /\bdry\s*clean\b/i },
  { label: 'Gentle hand wash in cold water; dry in shade', pattern: /\bhand\s*wash\b|\bcold\s*wash\b|\bgentle\s*wash\b/i },
  { label: 'Wipe with a soft dry cloth', pattern: /\bdry\s*cloth\b|\bwipe\b/i },
  { label: 'Store in a cool, dry airtight container', pattern: /\bairtight\b|\bcool\s*dry\b/i },
]

function detectCategory(lowerText, fallback) {
  for (const rule of CATEGORY_RULES) {
    if (rule.keywords.some((kw) => lowerText.includes(kw))) {
      return rule.category
    }
  }
  return fallback || 'General'
}

function detectMaterial(text, category, fallback) {
  for (const rule of MATERIAL_RULES) {
    if (rule.pattern.test(text)) {
      return rule.label
    }
  }
  if (fallback) return fallback
  if (category === 'Home Foods') return 'Natural Homegrown Ingredients'
  if (category === 'Pottery & Clay') return 'Natural Terracotta Clay'
  return ''
}

function detectCraftTechnique(text, fallback) {
  for (const rule of CRAFT_RULES) {
    if (rule.pattern.test(text)) {
      return rule.label
    }
  }
  return fallback || ''
}

function detectCareInstructions(text, category, material, fallback) {
  for (const rule of CARE_RULES) {
    if (rule.pattern.test(text)) {
      return rule.label
    }
  }
  if (fallback) return fallback
  if (/silk|zari/i.test(material)) return 'Dry clean only'
  if (category === 'Handloom & Sarees' || category === 'Block Prints & Textiles') {
    return 'Gentle hand wash in cold water; dry in shade'
  }
  if (category === 'Pottery & Clay' || category === 'Handmade Crafts') {
    return 'Wipe gently with a soft dry cloth'
  }
  if (category === 'Home Foods') {
    return 'Store in a cool, dry airtight container'
  }
  return ''
}

function buildProductName(text, material, craftTechnique, fallback) {
  const matchedNoun = PRODUCT_NOUNS.find((n) => n.pattern.test(text))
  const matchedOrigin = ORIGIN_MODIFIERS.find((o) => o.pattern.test(text))

  if (!matchedNoun && !matchedOrigin) {
    return fallback || ''
  }

  const parts = []

  if (craftTechnique) {
    if (craftTechnique.startsWith('Handwoven')) parts.push('Handwoven')
    else if (craftTechnique === 'Handloom Woven') parts.push('Handloom')
    else if (craftTechnique === 'Hand-block Printed') parts.push('Hand-block Printed')
    else if (craftTechnique === 'Hand-embroidered') parts.push('Hand-embroidered')
    else if (craftTechnique === 'Hand-painted') parts.push('Hand-painted')
    else if (craftTechnique === 'Handmade') parts.push('Handcrafted')
  }

  if (matchedOrigin) {
    parts.push(matchedOrigin.label)
  }

  if (material) {
    let simpleMaterial = material
      .replace(/^Pure\s+/i, '')
      .replace(/^Handloom\s+/i, '')
      .replace(/^Natural\s+/i, '')
      .trim()

    if (matchedOrigin) {
      simpleMaterial = simpleMaterial
        .replace(new RegExp(`\\b${matchedOrigin.label}\\b`, 'i'), '')
        .trim()
    }

    const alreadyInTitle = parts.some((p) =>
      simpleMaterial.toLowerCase().includes(p.toLowerCase())
    )
    const nounText = matchedNoun ? matchedNoun.label : ''
    if (
      simpleMaterial &&
      !alreadyInTitle &&
      !nounText.toLowerCase().includes(simpleMaterial.toLowerCase()) &&
      !/ingredients/i.test(simpleMaterial)
    ) {
      parts.push(simpleMaterial)
    }
  }

  if (matchedNoun) {
    const nounAlreadyPresent = parts.some((p) =>
      p.toLowerCase().includes(matchedNoun.label.toLowerCase())
    )
    if (!nounAlreadyPresent) {
      parts.push(matchedNoun.label)
    }
  }

  if (/\bzari\b/i.test(text)) {
    parts.push('with Zari Border')
  }

  return parts.join(' ').trim()
}

function extractDimensions(asciiText, parsedNumbers) {
  // 1. Check "X x Y unit" or "X by Y unit"
  const pairMatch = asciiText.match(
    /(\d+(?:\.\d+)?)\s*(?:x|by|\*)\s*(\d+(?:\.\d+)?)\s*(cm|mm|inch|inches|ft|feet|m)\b/i
  )
  if (pairMatch) {
    const unit = pairMatch[3].toLowerCase()
    const cleanUnit = unit === 'inches' ? 'inch' : unit === 'feet' ? 'ft' : unit
    return {
      dimensions: `${pairMatch[1]} x ${pairMatch[2]} ${cleanUnit}`,
      confidence: 0.95,
      consumedRanges: [
        { start: pairMatch.index, end: pairMatch.index + pairMatch[0].length },
      ],
    }
  }

  // 2. Check parsed number (including spoken numbers like "saade chhe") followed by a valid unit
  const unitRegex =
    /^\s*(m|cm|mm|inch|inches|ft|feet|kg|g|gm|grams?|ml|l|litres?|liters?)\b/i

  for (const num of parsedNumbers) {
    const after = asciiText.slice(num.end, Math.min(asciiText.length, num.end + 18))
    const unitMatch = after.match(unitRegex)
    if (unitMatch) {
      let unit = unitMatch[1].toLowerCase()
      if (unit === 'inches') unit = 'inch'
      else if (unit === 'feet') unit = 'ft'
      else if (unit === 'gm' || unit === 'gram' || unit === 'grams') unit = 'g'
      else if (unit === 'litre' || unit === 'litres' || unit === 'liter' || unit === 'liters') {
        unit = 'L'
      }
      return {
        dimensions: `${num.value} ${unit}`,
        confidence: 0.95,
        consumedRanges: [
          { start: num.start, end: num.end + unitMatch[0].length },
        ],
      }
    }
  }

  // 3. Check unclear / unitless measurement cues (e.g., "length 6 hai", "size 12", "weight 500")
  const unclearRegex =
    /\b(?:size|length|lambai|width|chaudai|height|weight|wajan|naap)\b(?:\s+(?:is|hai))?\s+(\d+(?:\.\d+)?)(?!\s*(?:m|cm|mm|inch|inches|ft|feet|kg|g|gm|grams?|ml|l|litres?|liters?|₹|rupaye|piece|din|days?)\b)/i
  const unclearMatch = asciiText.match(unclearRegex)
  if (unclearMatch) {
    return {
      dimensions: `${unclearMatch[1]} (unit unclear)`,
      confidence: 0.5,
      consumedRanges: [
        {
          start: unclearMatch.index,
          end: unclearMatch.index + unclearMatch[0].length,
        },
      ],
    }
  }

  const vagueSizeMatch = asciiText.match(
    /\bsize\s+(?:is\s+)?(small|medium|large|xl|free\s*size)\b/i
  )
  if (vagueSizeMatch) {
    return {
      dimensions: `${vagueSizeMatch[1]} (approx.)`,
      confidence: 0.7,
      consumedRanges: [],
    }
  }

  return { dimensions: '', confidence: 1.0, consumedRanges: [] }
}

function isInsideRanges(num, ranges) {
  return ranges.some(
    (r) => num.start >= r.start && num.end <= r.end
  )
}

function extractStockQty(asciiText, parsedNumbers, consumedRanges) {
  const afterUnitRegex =
    /^\s*(piece|stock|qty|quantity|available|ready|units?|packets?|jars?|sets?|boxes?|pairs?|pair|dozen)\b/i
  const beforeCueRegex =
    /(?:stock|qty|quantity|available|ready)\s*(?:is|hai|:|-)?\s*$/i

  for (const num of parsedNumbers) {
    if (isInsideRanges(num, consumedRanges)) continue

    const after = asciiText.slice(num.end, Math.min(asciiText.length, num.end + 22))
    const before = asciiText.slice(Math.max(0, num.start - 20), num.start)

    const afterMatch = after.match(afterUnitRegex)
    const beforeMatch = before.match(beforeCueRegex)

    if (afterMatch || beforeMatch) {
      let qty = Math.round(num.value)
      if (afterMatch && afterMatch[1].toLowerCase() === 'dozen') {
        qty *= 12
      }
      const implausible = qty <= 0 || qty > 1000
      return {
        stock_qty: qty,
        confidence: implausible ? 0.4 : 0.95,
        consumedRange: {
          start: num.start,
          end: afterMatch ? num.end + afterMatch[0].length : num.end,
        },
      }
    }
  }

  return { stock_qty: null, confidence: 1.0, consumedRange: null }
}

function extractDispatchDays(asciiText, parsedNumbers, consumedRanges) {
  const afterDayRegex =
    /^\s*(din|dinon|day|days|naal|நாள்|dina|ದಿನ|দিন|hafta|hafte|week|weeks)\b/i
  const beforeDispatchRegex =
    /(?:dispatch|shipping|delivery)\s*(?:in|within|mein|me|:|-)?\s*$/i

  for (const num of parsedNumbers) {
    if (isInsideRanges(num, consumedRanges)) continue

    const after = asciiText.slice(num.end, Math.min(asciiText.length, num.end + 20))
    const before = asciiText.slice(Math.max(0, num.start - 24), num.start)

    const afterMatch = after.match(afterDayRegex)
    if (afterMatch) {
      let days = Math.round(num.value)
      const unit = afterMatch[1].toLowerCase()
      if (unit === 'hafta' || unit === 'hafte' || unit === 'week' || unit === 'weeks') {
        days *= 7
      }
      return {
        dispatch_days: days,
        consumedRange: { start: num.start, end: num.end + afterMatch[0].length },
      }
    }

    if (beforeDispatchRegex.test(before)) {
      return {
        dispatch_days: Math.round(num.value),
        consumedRange: { start: num.start, end: num.end },
      }
    }
  }

  if (/\b(?:same\s*day|today|aaj)\b/i.test(asciiText) && /\b(?:dispatch|bhej|ship)\b/i.test(asciiText)) {
    return { dispatch_days: 0, consumedRange: null }
  }
  if (/\b(?:tomorrow|kal)\b/i.test(asciiText) && /\b(?:dispatch|bhej|ship)\b/i.test(asciiText)) {
    return { dispatch_days: 1, consumedRange: null }
  }

  return { dispatch_days: null, consumedRange: null }
}

function extractPrice(asciiText, parsedNumbers, consumedRanges) {
  const { candidates, ambiguous, primaryPrice } = extractPriceCandidates(asciiText)

  if (candidates.length > 0) {
    const invalidRange = candidates.some((p) => p < 20 || p > 500000)
    let confidence = 0.95
    if (ambiguous) confidence = 0.45
    else if (invalidRange) confidence = 0.4

    return {
      price_inr: primaryPrice,
      price_candidates: ambiguous ? candidates : [],
      confidence,
    }
  }

  // Fallback: unlabelled standalone numbers not consumed by stock, dispatch, or dimensions
  const unused = parsedNumbers.filter(
    (n) => !isInsideRanges(n, consumedRanges) && n.value >= 20
  )

  if (unused.length === 1) {
    const val = Math.round(unused[0].value)
    const implausible = val < 20 || val > 500000
    return {
      price_inr: val,
      price_candidates: [],
      confidence: implausible ? 0.4 : 0.85,
    }
  }

  if (unused.length > 1) {
    const candidateVals = [...new Set(unused.map((n) => Math.round(n.value)))]
    return {
      price_inr: candidateVals[0],
      price_candidates: candidateVals,
      confidence: 0.5,
    }
  }

  return {
    price_inr: null,
    price_candidates: [],
    confidence: 1.0,
  }
}

function buildWhatsappTags(productName, category, material) {
  const tags = new Set()

  const toTag = (raw) =>
    '#' +
    raw
      .replace(/[^a-zA-Z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join('')

  if (material && !/ingredients/i.test(material)) {
    tags.add(toTag(material.replace(/^Pure\s+/i, '')))
  }

  if (category && category !== 'General') {
    const catFirst = category.split('&')[0].trim()
    tags.add(toTag(catFirst))
  }

  if (productName) {
    const words = productName.split(/\s+/).slice(-2).join(' ')
    const prodTag = toTag(words)
    if (prodTag.length > 2) tags.add(prodTag)
  }

  tags.add('#VocalForLocal')
  tags.add('#HandmadeInIndia')

  return [...tags].filter((t) => t.length > 2).slice(0, 5)
}

// Seller summary helper lives in shareFormatter.js and is re-exported above.

/**
 * Extracts a structured buyer-ready listing and confidence scores from raw speech text.
 * Cleanly merges with existingListing when provided.
 *
 * @param {string} transcript
 * @param {Partial<import('../state').EMPTY_LISTING> | null} [existingListing]
 * @param {string} [lang]
 */
export function extractListingFromTranscript(
  transcript,
  existingListing = null,
  lang = 'hi-IN'
) {
  const base = existingListing ? createEmptyListing(existingListing) : createEmptyListing()
  const rawText = typeof transcript === 'string' ? transcript.trim() : ''

  if (!rawText) {
    return base
  }

  const detectedLang = detectLanguageFromText(
    rawText,
    lang || base.detected_language || 'hi-IN'
  )
  const spelled = normalizeSpelling(rawText)
  const asciiText = normalizeIndianDigits(spelled).replace(/(\d),(?=\d)/g, '$1')
  const lowerText = asciiText.toLowerCase()
  const parsedNumbers = parseSpokenNumbers(asciiText)

  const category = detectCategory(
    lowerText,
    base.category && base.category !== 'General' ? base.category : ''
  )
  const material = detectMaterial(asciiText, category, base.material)
  const craftTechnique = detectCraftTechnique(asciiText, base.craft_technique)
  const productName = buildProductName(
    asciiText,
    material,
    craftTechnique,
    base.product_name
  )
  const careInstructions = detectCareInstructions(
    asciiText,
    category,
    material,
    base.care_instructions
  )

  const consumedRanges = []
  const dimResult = extractDimensions(asciiText, parsedNumbers)
  consumedRanges.push(...dimResult.consumedRanges)

  const stockResult = extractStockQty(asciiText, parsedNumbers, consumedRanges)
  if (stockResult.consumedRange) consumedRanges.push(stockResult.consumedRange)

  const dispatchResult = extractDispatchDays(
    asciiText,
    parsedNumbers,
    consumedRanges
  )
  if (dispatchResult.consumedRange) {
    consumedRanges.push(dispatchResult.consumedRange)
  }

  const priceResult = extractPrice(asciiText, parsedNumbers, consumedRanges)

  const finalPrice =
    priceResult.price_inr !== null ? priceResult.price_inr : base.price_inr
  const finalPriceCandidates =
    priceResult.price_inr !== null
      ? priceResult.price_candidates
      : base.price_candidates
  const finalPriceConf =
    priceResult.price_inr !== null
      ? priceResult.confidence
      : base.confidence.price_inr

  const finalStock =
    stockResult.stock_qty !== null ? stockResult.stock_qty : base.stock_qty
  const finalStockConf =
    stockResult.stock_qty !== null
      ? stockResult.confidence
      : base.confidence.stock_qty

  const finalDispatch =
    dispatchResult.dispatch_days !== null
      ? dispatchResult.dispatch_days
      : base.dispatch_days

  const finalDimensions = dimResult.dimensions || base.dimensions
  const finalDimConf = dimResult.dimensions
    ? dimResult.confidence
    : base.confidence.dimensions

  const missingFields = []
  if (finalPrice === null) missingFields.push('price_inr')
  if (finalStock === null) missingFields.push('stock_qty')
  if (finalDispatch === null) missingFields.push('dispatch_days')

  const conflict = detectConflictingNumbers(rawText, detectedLang)
  const stockLowConfidence =
    conflict.hasConflict && conflict.conflictField === 'stock_qty'
      ? 0.45
      : finalStockConf

  const merged = createEmptyListing({
    ...base,
    detected_language: detectedLang,
    raw_transcript: rawText,
    product_name: productName,
    category,
    material,
    craft_technique: craftTechnique,
    dimensions: finalDimensions,
    care_instructions: careInstructions,
    price_inr: finalPrice,
    stock_qty: finalStock,
    dispatch_days: finalDispatch,
    price_candidates: finalPriceCandidates,
    confidence: {
      price_inr: finalPriceConf,
      stock_qty: stockLowConfidence,
      dimensions: finalDimConf,
    },
    missing_fields: missingFields,
    whatsapp_tags: buildWhatsappTags(productName, category, material),
  })

  merged.seller_summary = buildSellerSummary(merged, detectedLang)
  return merged
}
