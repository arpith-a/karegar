import { getImplausibleFieldConfirmation } from './errorHandlers.js'

export const FLOW_STATES = Object.freeze({
  IDLE: 'IDLE',
  CAPTURING: 'CAPTURING',
  FOLLOW_UP: 'FOLLOW_UP',
  DISAMBIGUATE: 'DISAMBIGUATE',
  READ_BACK: 'READ_BACK',
  AWAITING_EDIT: 'AWAITING_EDIT',
  READY_TO_SHARE: 'READY_TO_SHARE',
})

export const MANDATORY_FIELDS = Object.freeze([
  'price_inr',
  'stock_qty',
  'dispatch_days',
])

export const MAX_FOLLOW_UP_ATTEMPTS = 2

export function createInitialFollowUpAttempts() {
  return {
    price_inr: 0,
    stock_qty: 0,
    dispatch_days: 0,
    dimensions: 0,
  }
}

const FOLLOW_UP_PROMPTS = {
  price_inr: {
    'hi-IN': 'Is product ka price kitna hai?',
    'ta-IN': 'இந்த பொருளின் விலை என்ன?',
    'kn-IN': 'ಈ ಉತ್ಪನ್ನದ ಬೆಲೆ ಎಷ್ಟು?',
    'bn-IN': 'এই পণ্যটির দাম কত?',
    'en-IN': 'What is the price in rupees?',
  },
  stock_qty: {
    'hi-IN': 'Abhi kitne piece ready hain?',
    'ta-IN': 'இப்போது எத்தனை பீஸ் தயாராக உள்ளன?',
    'kn-IN': 'ಈಗ ಎಷ್ಟು ಪೀಸ್ ಸಿದ್ಧವಾಗಿದೆ?',
    'bn-IN': 'এখন কয়টি পিস তৈরি আছে?',
    'en-IN': 'How many pieces are currently in stock?',
  },
  dispatch_days: {
    'hi-IN': 'Kitne din mein dispatch ho jayega?',
    'ta-IN': 'எத்தனை நாளில் அனுப்ப முடியும்?',
    'kn-IN': 'ಎಷ್ಟು ದಿನಗಳಲ್ಲಿ ಡಿಸ್ಪ್ಯಾಚ್ ಮಾಡಬಹುದು?',
    'bn-IN': 'কত দিনের মধ্যে ডিসপ্যাচ করা যাবে?',
    'en-IN': 'In how many days can you dispatch this?',
  },
}

const STATIC_PROMPTS = {
  AWAITING_EDIT: {
    'hi-IN': 'Theek hai, kya badalna hai? Price, stock, ya dispatch?',
    'ta-IN': 'சரி, எதை மாற்ற வேண்டும்? விலை, ஸ்டாக், அல்லது அனுப்பும் நாள்?',
    'kn-IN': 'ಸರಿ, ಏನನ್ನು ಬದಲಾಯಿಸಬೇಕು? ಬೆಲೆ, ಸ್ಟಾಕ್, ಅಥವಾ ಡಿಸ್ಪ್ಯಾಚ್?',
    'bn-IN': 'ঠিক আছে, কী পরিবর্তন করতে চান? দাম, স্টক, নাকি ডিসপ্যাচ?',
    'en-IN': 'Okay, what would you like to change? Price, stock, or dispatch?',
  },
  READY_TO_SHARE: {
    'hi-IN': 'Bahut badhiya! Aapka catalog card WhatsApp ke liye taiyaar hai.',
    'ta-IN': 'மிக நன்று! உங்கள் கார்டு WhatsApp பகிர்வுக்கு தயாராக உள்ளது.',
    'kn-IN': 'ತುಂಬಾ ಚೆನ್ನಾಗಿದೆ! ನಿಮ್ಮ ಕಾರ್ಡ್ WhatsApp ಶೇರ್‌ಗೆ ಸಿದ್ಧವಾಗಿದೆ.',
    'bn-IN': 'দারুণ! আপনার কার্ডটি WhatsApp-এ শেয়ারের জন্য তৈরি।',
    'en-IN': 'Great! Your product card is ready to share on WhatsApp.',
  },
  UNCLEAR: {
    'hi-IN': 'Samajh nahi aaya. Kripya phir se boliye.',
    'ta-IN': 'புரியவில்லை. தயவுசெய்து மீண்டும் சொல்லுங்கள்.',
    'kn-IN': 'ಅರ್ಥವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಹೇಳಿ.',
    'bn-IN': 'বুঝতে পারিনি। অনুগ্রহ করে আবার বলুন।',
    'en-IN': "I didn't catch that. Please say it again.",
  },
}

const READ_BACK_QUESTION = {
  'hi-IN': 'Kya main ise WhatsApp pe share karoon?',
  'ta-IN': 'இதை WhatsApp-இல் பகிரலாமா?',
  'kn-IN': 'ಇದನ್ನು WhatsApp ನಲ್ಲಿ ಶೇರ್ ಮಾಡಲೇ?',
  'bn-IN': 'এটি কি WhatsApp-এ শেয়ার করব?',
  'en-IN': 'Should I share this on WhatsApp?',
}

function formatInr(amount) {
  return `₹${Number(amount).toLocaleString('en-IN')}`
}

/**
 * Determines the next conversation state after extraction or slot updates.
 *
 * @param {import('../state').EMPTY_LISTING} listing
 * @param {Record<string, number>} [followUpAttempts]
 * @returns {{ flowState: string, followUpField: string | null }}
 */
export function getNextConversationStep(
  listing,
  followUpAttempts = createInitialFollowUpAttempts()
) {
  if (Array.isArray(listing?.price_candidates) && listing.price_candidates.length > 1) {
    return {
      flowState: FLOW_STATES.DISAMBIGUATE,
      followUpField: 'price_inr',
    }
  }

  for (const field of MANDATORY_FIELDS) {
    const value = listing?.[field]
    const attempts = followUpAttempts?.[field] ?? 0
    if ((value === null || value === undefined) && attempts < MAX_FOLLOW_UP_ATTEMPTS) {
      return {
        flowState: FLOW_STATES.FOLLOW_UP,
        followUpField: field,
      }
    }
  }

  const implausible = getImplausibleFieldConfirmation(listing)
  if (implausible && (followUpAttempts?.[implausible.field] ?? 0) < 1) {
    return {
      flowState: FLOW_STATES.DISAMBIGUATE,
      followUpField: implausible.field,
    }
  }

  return {
    flowState: FLOW_STATES.READ_BACK,
    followUpField: null,
  }
}

/**
 * Generates the localized spoken prompt for a given conversation state.
 *
 * @param {string} flowState
 * @param {import('../state').EMPTY_LISTING} listing
 * @param {string} [lang]
 * @param {string | null} [followUpField]
 * @returns {string}
 */
export function getFlowPrompt(
  flowState,
  listing,
  lang = 'hi-IN',
  followUpField = null
) {
  const safeLang = READ_BACK_QUESTION[lang] ? lang : 'hi-IN'

  if (flowState === FLOW_STATES.FOLLOW_UP && followUpField) {
    const fieldPrompts = FOLLOW_UP_PROMPTS[followUpField]
    if (fieldPrompts) {
      return fieldPrompts[safeLang] || fieldPrompts['hi-IN']
    }
  }

  if (flowState === FLOW_STATES.DISAMBIGUATE) {
    const cands = listing?.price_candidates || []
    if (cands.length > 1) {
      const p1 = cands[0] != null ? formatInr(cands[0]) : '₹0'
      const p2 = cands[1] != null ? formatInr(cands[1]) : '₹0'
      switch (safeLang) {
        case 'ta-IN':
          return `விலை ${p1} ஆ அல்லது ${p2} ஆ?`
        case 'kn-IN':
          return `ಬೆಲೆ ${p1} ಅಥವಾ ${p2}?`
        case 'bn-IN':
          return `দাম কি ${p1} নাকি ${p2}?`
        case 'en-IN':
          return `Is the price ${p1} or ${p2}?`
        case 'hi-IN':
        default:
          return `Kya price ${p1} hai ya ${p2}?`
      }
    }

    const implausible = getImplausibleFieldConfirmation(listing, safeLang)
    if (implausible) {
      return implausible.prompt
    }
  }

  if (flowState === FLOW_STATES.READ_BACK) {
    const summary =
      listing?.seller_summary || listing?.product_name || 'Product'
    return `${summary}. ${READ_BACK_QUESTION[safeLang]}`
  }

  if (Object.hasOwn(STATIC_PROMPTS, flowState)) {
    return STATIC_PROMPTS[flowState][safeLang] || STATIC_PROMPTS[flowState]['hi-IN']
  }

  return ''
}
