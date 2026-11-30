import {
  extractPriceCandidates,
  normalizeIndianDigits,
  parseSpokenNumbers,
} from './numberNormaliser.js'
import { normalizeSpelling } from './spellingNormaliser.js'

const SCRIPT_PATTERNS = [
  { lang: 'hi-IN', regex: /[\u0900-\u097F]/g },
  { lang: 'ta-IN', regex: /[\u0B80-\u0BFF]/g },
  { lang: 'kn-IN', regex: /[\u0C80-\u0CFF]/g },
  { lang: 'bn-IN', regex: /[\u0980-\u09FF]/g },
]

const TOKEN_CUES = {
  'hi-IN': new Set([
    'hai', 'hain', 'mein', 'me', 'ye', 'yeh', 'ka', 'ki', 'ke', 'se', 'ko',
    'rupaye', 'rupay', 'hazaar', 'hajar', 'sau', 'din', 'haath', 'buna',
    'karo', 'kardo', 'bhej', 'bhejo', 'nahi', 'nahin', 'haan', 'han', 'saath',
    'wala', 'kitna', 'kitne', 'lagbhag', 'taiyaar', 'saade', 'paune', 'sawa',
    'dedh', 'dhai', 'ek', 'do', 'teen', 'chaar', 'paanch',
  ]),
  'ta-IN': new Set([
    'idhu', 'ithu', 'idu', 'enna', 'irukku', 'naal', 'la', 'pattu', 'vilai',
    'aama', 'aamam', 'venam', 'vendam', 'romba', 'nalla', 'poduvom',
    'anuppuvom', 'onnu', 'rendu', 'moonu', 'naalu', 'anchu', 'kanchipuram',
  ]),
  'kn-IN': new Set([
    'ide', 'dina', 'beaku', 'beku', 'estu', 'bele', 'madi', 'houdu', 'beda',
    'tumba', 'chennagi', 'ondu', 'eradu', 'mooru', 'nalku', 'aidu',
  ]),
  'bn-IN': new Set([
    'ache', 'taka', 'amar', 'eta', 'koto', 'hobe', 'pathabo', 'hyan',
    'bhalo', 'dam', 'dui', 'tin', 'chhoy', 'dosh',
  ]),
  'en-IN': new Set([
    'this', 'is', 'the', 'and', 'with', 'for', 'in', 'only', 'handwoven',
    'handmade', 'handcrafted', 'price', 'rupees', 'stock', 'pieces',
    'available', 'dispatch', 'days', 'day', 'within', 'cotton', 'silk',
    'wash', 'dry', 'clean', 'size', 'weight', 'yes', 'no', 'change', 'edit',
  ]),
}

const NOISE_RETRY_PROMPTS = {
  'hi-IN': {
    first: 'Peeche thoda shor hai, kripya thoda paas se ya saaf aawaz mein boliye.',
    second:
      'Abhi bhi aawaz saaf nahi aa rahi. Aap neeche product details type bhi kar sakte hain.',
  },
  'ta-IN': {
    first: 'பின்னணியில் சத்தம் உள்ளது, தயவுசெய்து அருகில் தெளிவாகப் பேசுங்கள்.',
    second:
      'குரல் தெளிவாகக் கேட்கவில்லை. கீழே தயாரிப்பு விவரங்களை டைப் செய்யலாம்.',
  },
  'kn-IN': {
    first: 'ಹಿಂದೆ ಸ್ವಲ್ಪ ಶಬ್ದವಿದೆ, ದಯವಿಟ್ಟು ಹತ್ತಿರದಿಂದ ಸ್ಪಷ್ಟವಾಗಿ ಮಾತನಾಡಿ.',
    second:
      'ಧ್ವನಿ ಸ್ಪಷ್ಟವಾಗಿಲ್ಲ. ನೀವು ಕೆಳಗೆ ಉತ್ಪನ್ನದ ವಿವರಗಳನ್ನು ಟೈಪ್ ಮಾಡಬಹುದು.',
  },
  'bn-IN': {
    first: 'পিছনে একটু শব্দ আছে, অনুগ্রহ করে কাছ থেকে স্পষ্টভাবে বলুন।',
    second:
      'আওয়াজ স্পষ্ট শোনা যাচ্ছে না। আপনি নিচে পণ্যের বিবরণ টাইপ করতে পারেন।',
  },
  'en-IN': {
    first: 'Background noise is high. Please speak closer and more clearly.',
    second:
      'Still hard to hear clearly. You can type your product details below instead.',
  },
}

const READBACK_REPEAT_PREFIX = {
  'hi-IN': 'Main dobara bol raha hoon.',
  'ta-IN': 'நான் மீண்டும் சொல்கிறேன்.',
  'kn-IN': 'ನಾನು ಮತ್ತೊಮ್ಮೆ ಹೇಳುತ್ತಿದ್ದೇನೆ.',
  'bn-IN': 'আমি আবার বলছি।',
  'en-IN': 'Let me repeat that.',
}

const READBACK_PAUSE_PROMPTS = {
  'hi-IN':
    'Theek hai, jab aap taiyaar hon tab mic ya Confirm button dabayein.',
  'ta-IN':
    'சரி, நீங்கள் தயாரானதும் மைக் அல்லது Confirm பொத்தானை அழுத்தவும்.',
  'kn-IN':
    'ಸರಿ, ನೀವು ಸಿದ್ಧವಾದಾಗ ಮೈಕ್ ಅಥವಾ Confirm ಬಟನ್ ಒತ್ತಿರಿ.',
  'bn-IN':
    'ঠিক আছে, আপনি প্রস্তুত হলে মাইক বা Confirm বোতামে চাপ দিন।',
  'en-IN':
    'No problem. Tap the mic or Confirm button whenever you are ready.',
}

const NOISE_FILLER_REGEX = /^(?:uh+|um+|ah+|er+|hmm+|mm+|shh+|noise|\.+|-+)$/i

/**
 * Checks whether a transcript is empty or purely filler/background noise.
 */
export function isNoiseOnlyTranscript(text) {
  if (!text || typeof text !== 'string') return true
  const trimmed = text.trim()
  if (!trimmed) return true
  const normalized = trimmed.replace(/[.,!?…\-—[\]()]+/g, ' ').trim()
  if (!normalized) return true
  const tokens = normalized.split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return true
  if (tokens.every((t) => NOISE_FILLER_REGEX.test(t))) return true
  if (normalized.length < 2 && !/\d/.test(normalized)) return true
  return false
}

/**
 * Case 1: Handles noisy environment or no-speech failures.
 * Reveals typed fallback after 2 failures (noiseRetryCount >= 2).
 */
export function handleNoiseOrNoSpeech(noiseRetryCount = 0, lang = 'hi-IN') {
  const nextNoiseRetryCount = noiseRetryCount + 1
  const safeLang = NOISE_RETRY_PROMPTS[lang] ? lang : 'hi-IN'
  const prompts = NOISE_RETRY_PROMPTS[safeLang]
  const shouldShowTypedFallback = nextNoiseRetryCount >= 2

  return {
    nextNoiseRetryCount,
    showNoisyBadge: true,
    shouldShowTypedFallback,
    prompt: shouldShowTypedFallback ? prompts.second : prompts.first,
  }
}

/**
 * Case 2: Builds calm, non-blocking fallback info when mic is denied or unsupported.
 */
export function getMicFallbackInfo(errorCode, lang = 'hi-IN') {
  const isHi = lang === 'hi-IN'
  if (errorCode === 'permission-denied' || errorCode === 'not-allowed' || errorCode === 'service-not-allowed') {
    return {
      isMicBlocked: true,
      showTypedFallback: true,
      bannerTitle: isHi ? 'Microphone access blocked' : 'Microphone access blocked',
      bannerMessage:
        'Microphone permission was denied. Allow mic access in browser settings, or type your product details below—the same smart card flow works seamlessly.',
    }
  }

  if (errorCode === 'no-microphone' || errorCode === 'audio-capture') {
    return {
      isMicBlocked: true,
      showTypedFallback: true,
      bannerTitle: 'No microphone detected',
      bannerMessage:
        'No working microphone was found on this device. Type your product description below or try Demo Mode.',
    }
  }

  return {
    isMicBlocked: true,
    showTypedFallback: true,
    bannerTitle: 'Voice input unavailable',
    bannerMessage:
      'Live browser speech recognition is unavailable here. Type your product description below or try Demo Mode.',
  }
}

/**
 * Case 3: Majority Language Rule for mixed-language / code-switched transcripts.
 * Counts native script weight + Romanized token cues across all 5 languages.
 */
export function detectMajorityLanguage(transcript, fallbackLang = 'hi-IN') {
  if (!transcript || typeof transcript !== 'string' || !transcript.trim()) {
    return fallbackLang
  }

  const scores = {
    'hi-IN': 0,
    'ta-IN': 0,
    'kn-IN': 0,
    'bn-IN': 0,
    'en-IN': 0,
  }

  // 1. Native Unicode script characters carry strong weight.
  for (const { lang, regex } of SCRIPT_PATTERNS) {
    const matches = transcript.match(regex)
    if (matches?.length) {
      scores[lang] += matches.length * 2
    }
  }

  // 2. Latin-script token weighting.
  const words = transcript
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)

  for (const word of words) {
    for (const [lang, cueSet] of Object.entries(TOKEN_CUES)) {
      if (cueSet.has(word)) {
        // Regional Romanized cues get slightly higher weight in mixed Hinglish/Tanglish phrases
        // so "Handloom silk saree price 2400 rupaye hai" stays hi-IN rather than flipping to en-IN.
        scores[lang] += lang === 'en-IN' ? 1 : 1.5
      }
    }
  }

  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1])
  const [topLang, topScore] = ranked[0]

  if (topScore <= 0) {
    return fallbackLang
  }

  // If tied for top score, prefer fallbackLang when it's among the leaders.
  const leaders = ranked.filter(([, score]) => score === topScore).map(([l]) => l)
  if (leaders.includes(fallbackLang)) {
    return fallbackLang
  }

  return topLang
}

/**
 * Case 4: Builds one-question confirmation prompt for implausible or ambiguous values.
 */
export function getImplausibleFieldConfirmation(listing, lang = 'hi-IN') {
  if (!listing) return null
  const safeLang = NOISE_RETRY_PROMPTS[lang] ? lang : 'hi-IN'

  if (Array.isArray(listing.price_candidates) && listing.price_candidates.length > 1) {
    const [p1, p2] = listing.price_candidates
    const f1 = `₹${Number(p1).toLocaleString('en-IN')}`
    const f2 = `₹${Number(p2).toLocaleString('en-IN')}`
    return {
      field: 'price_inr',
      prompt:
        safeLang === 'en-IN'
          ? `Is the price ${f1} or ${f2}?`
          : `Kya price ${f1} hai ya ${f2}?`,
    }
  }

  if (
    listing.price_inr != null &&
    (listing.confidence?.price_inr ?? 1) < 0.8
  ) {
    const formatted = `₹${Number(listing.price_inr).toLocaleString('en-IN')}`
    const prompts = {
      'hi-IN': `Kya price sach mein ${formatted} hai?`,
      'ta-IN': `விலை உண்மையிலேயே ${formatted} தானா?`,
      'kn-IN': `ಬೆಲೆ ನಿಜವಾಗಿಯೂ ${formatted} ಆಗಿದೆಯೇ?`,
      'bn-IN': `দাম কি সত্যিই ${formatted}?`,
      'en-IN': `Is the price really ${formatted}?`,
    }
    return { field: 'price_inr', prompt: prompts[safeLang] }
  }

  if (
    listing.stock_qty != null &&
    (listing.confidence?.stock_qty ?? 1) < 0.8
  ) {
    const prompts = {
      'hi-IN': `Kya stock sach mein ${listing.stock_qty} piece hai?`,
      'ta-IN': `ஸ்டாக் உண்மையிலேயே ${listing.stock_qty} பீஸ் உள்ளதா?`,
      'kn-IN': `ಸ್ಟಾಕ್ ನಿಜವಾಗಿಯೂ ${listing.stock_qty} ಪೀಸ್ ಇದೆಯೇ?`,
      'bn-IN': `স্টক কি সত্যিই ${listing.stock_qty} পিস?`,
      'en-IN': `Do you really have ${listing.stock_qty} pieces in stock?`,
    }
    return { field: 'stock_qty', prompt: prompts[safeLang] }
  }

  if (listing.dimensions && (listing.confidence?.dimensions ?? 1) < 0.8) {
    const prompts = {
      'hi-IN': `Size "${listing.dimensions}" ka unit kya hai — meter, inch, ya kg?`,
      'ta-IN': `அளவு "${listing.dimensions}" — மீட்டர், இன்ச் அல்லது கிலோவா?`,
      'kn-IN': `ಅಳತೆ "${listing.dimensions}" — ಮೀಟರ್, ಇಂಚ್ ಅಥವಾ ಕೆಜಿಯೇ?`,
      'bn-IN': `মাপ "${listing.dimensions}" — মিটার, ইঞ্চি নাকি কেজি?`,
      'en-IN': `What unit is "${listing.dimensions}" — meters, inches, or kg?`,
    }
    return { field: 'dimensions', prompt: prompts[safeLang] }
  }

  return null
}

/**
 * Case 5: Handles silence after READ_BACK / AWAITING_EDIT without endless loops.
 */
export function handleReadbackSilence(
  readbackRepeatCount = 0,
  readbackPrompt = '',
  lang = 'hi-IN'
) {
  const safeLang = READBACK_REPEAT_PREFIX[lang] ? lang : 'hi-IN'

  if (readbackRepeatCount === 0) {
    return {
      nextReadbackRepeatCount: 1,
      shouldListenAgain: true,
      shouldPauseFlow: false,
      prompt: `${READBACK_REPEAT_PREFIX[safeLang]} ${readbackPrompt}`.trim(),
    }
  }

  return {
    nextReadbackRepeatCount: readbackRepeatCount + 1,
    shouldListenAgain: false,
    shouldPauseFlow: true,
    prompt: READBACK_PAUSE_PROMPTS[safeLang],
  }
}

const DISJUNCTION_REGEX = /^\s*(?:ya|or|\/|-|to)\s*$/i

function findUnitPairConflict(asciiText, unitPattern) {
  const parsed = parseSpokenNumbers(asciiText)
  for (let i = 0; i < parsed.length - 1; i += 1) {
    const first = parsed[i]
    const second = parsed[i + 1]
    const between = asciiText.slice(first.end, second.start)
    const afterFirst = asciiText.slice(first.end, first.end + 20)
    const afterSecond = asciiText.slice(second.end, second.end + 20)

    const secondHasUnit = unitPattern.test(afterSecond)
    const firstHasUnit = unitPattern.test(afterFirst)
    const hasDisjunction =
      DISJUNCTION_REGEX.test(between) ||
      (firstHasUnit && /\b(?:ya|or)\b/i.test(between))

    if (
      hasDisjunction &&
      (secondHasUnit || firstHasUnit) &&
      Math.round(first.value) !== Math.round(second.value)
    ) {
      return [Math.round(first.value), Math.round(second.value)]
    }
  }
  return null
}

/**
 * Case 6: Detects conflicting numbers for price, stock, or dispatch days.
 */
export function detectConflictingNumbers(transcript, lang = 'hi-IN') {
  if (!transcript || typeof transcript !== 'string') {
    return {
      hasConflict: false,
      conflictField: null,
      candidates: [],
      message: '',
    }
  }

  const safeLang = NOISE_RETRY_PROMPTS[lang] ? lang : 'hi-IN'
  const ascii = normalizeIndianDigits(normalizeSpelling(transcript)).replace(
    /(\d),(?=\d)/g,
    '$1'
  )

  // 1. Price conflict
  const priceCheck = extractPriceCandidates(ascii)
  if (priceCheck.ambiguous && priceCheck.candidates.length > 1) {
    const [p1, p2] = priceCheck.candidates
    const f1 = `₹${p1.toLocaleString('en-IN')}`
    const f2 = `₹${p2.toLocaleString('en-IN')}`
    return {
      hasConflict: true,
      conflictField: 'price_inr',
      candidates: priceCheck.candidates,
      message:
        safeLang === 'en-IN'
          ? `Conflicting prices detected: is it ${f1} or ${f2}?`
          : `Kya price ${f1} hai ya ${f2}? Confirm karne ke baad hi save karein.`,
    }
  }

  // 2. Stock conflict (e.g., "2 piece ya 5 piece", "5 pcs or 10 pcs")
  const stockConflict = findUnitPairConflict(
    ascii,
    /^\s*(?:piece|stock|qty|units?|packets?|jars?|sets?|boxes?|pairs?)\b/i
  )
  if (stockConflict) {
    const [s1, s2] = stockConflict
    return {
      hasConflict: true,
      conflictField: 'stock_qty',
      candidates: stockConflict,
      message:
        safeLang === 'en-IN'
          ? `Conflicting stock counts: is it ${s1} or ${s2} pieces?`
          : `Stock mein ${s1} piece hain ya ${s2} piece? Pehle confirm karein.`,
    }
  }

  // 3. Dispatch conflict (e.g., "do din ya chaar din dispatch", "2 days or 5 days")
  const dispatchConflict = findUnitPairConflict(
    ascii,
    /^\s*(?:din|dinon|day|days|naal|dina)\b/i
  )
  if (dispatchConflict) {
    const [d1, d2] = dispatchConflict
    return {
      hasConflict: true,
      conflictField: 'dispatch_days',
      candidates: dispatchConflict,
      message:
        safeLang === 'en-IN'
          ? `Conflicting dispatch times: is it ${d1} or ${d2} days?`
          : `Dispatch ${d1} din mein hoga ya ${d2} din mein? Pehle confirm karein.`,
    }
  }

  return {
    hasConflict: false,
    conflictField: null,
    candidates: [],
    message: '',
  }
}
