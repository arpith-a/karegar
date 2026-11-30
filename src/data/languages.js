export const LANGUAGES = {
  'hi-IN': {
    code: 'hi-IN',
    label: 'हिन्दी / Hinglish',
    short: 'HI',
    sampleTts: 'नमस्ते, अपने प्रोडक्ट के बारे में बोलिए।',
  },
  'ta-IN': {
    code: 'ta-IN',
    label: 'தமிழ் / Tanglish',
    short: 'TA',
    sampleTts: 'வணக்கம், உங்கள் பொருளைப் பற்றி சொல்லுங்கள்.',
  },
  'kn-IN': {
    code: 'kn-IN',
    label: 'ಕನ್ನಡ / Kanglish',
    short: 'KN',
    sampleTts: 'ನಮಸ್ಕಾರ, ನಿಮ್ಮ ಉತ್ಪನ್ನದ ಬಗ್ಗೆ ಹೇಳಿ.',
  },
  'bn-IN': {
    code: 'bn-IN',
    label: 'বাংলা / Banglish',
    short: 'BN',
    sampleTts: 'নমস্কার, আপনার পণ্য সম্পর্কে বলুন।',
  },
  'en-IN': {
    code: 'en-IN',
    label: 'English (IN)',
    short: 'EN',
    sampleTts: 'Hello, please describe your product.',
  },
}

export const LANGUAGE_OPTIONS = Object.values(LANGUAGES)

export function getLanguageOption(code) {
  return LANGUAGES[code] || LANGUAGES['hi-IN']
}
