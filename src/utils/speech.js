import { detectMajorityLanguage } from './errorHandlers.js'

const ERROR_MESSAGES = {
  'not-allowed': {
    code: 'permission-denied',
    message:
      'Microphone permission was denied. Allow mic access in browser settings, or use typed input / Demo Mode.',
  },
  'service-not-allowed': {
    code: 'permission-denied',
    message:
      'Microphone access is blocked by this browser. You can use typed input or Demo Mode instead.',
  },
  'no-speech': {
    code: 'no-speech',
    message:
      'No speech was heard. Tap the microphone and speak clearly close to your device.',
  },
  'audio-capture': {
    code: 'no-microphone',
    message:
      'No working microphone was detected. You can type your product details or use Demo Mode.',
  },
  network: {
    code: 'network',
    message:
      'Voice recognition needs a network connection in this browser. You can type your description or use Demo Mode.',
  },
  unsupported: {
    code: 'unsupported',
    message:
      'Live voice recognition is not supported in this browser. Use Chrome/Edge or switch to typed input / Demo Mode.',
  },
}

function getSpeechRecognitionConstructor() {
  if (typeof window === 'undefined') return null
  return window.SpeechRecognition || window.webkitSpeechRecognition || null
}

/**
 * Checks whether browser SpeechRecognition is available.
 */
export function isSpeechRecognitionSupported() {
  return Boolean(getSpeechRecognitionConstructor())
}

/**
 * Detects the majority language from Indic script or Romanized commerce cues.
 *
 * @param {string} text
 * @param {string} [currentLang]
 * @returns {string}
 */
export function detectLanguageFromText(text, currentLang = 'hi-IN') {
  return detectMajorityLanguage(text, currentLang)
}

/**
 * Creates a resilient SpeechRecognition session with 6s initial timeout and 3s silence auto-stop.
 */
export function createVoiceSession({
  lang = 'hi-IN',
  onInterim,
  onFinal,
  onStatusChange,
  onError,
} = {}) {
  const SILENCE_TIMEOUT_MS = 3000
  const INITIAL_TIMEOUT_MS = 6000

  let recognition = null
  let initialTimer = null
  let silenceTimer = null
  let sessionState = 'idle' // 'idle' | 'starting' | 'active' | 'stopping'
  let manualStop = false
  let disposed = false
  let hasSpeech = false
  let lastFinal = ''
  let lastInterim = ''

  const clearTimers = () => {
    if (initialTimer !== null) {
      clearTimeout(initialTimer)
      initialTimer = null
    }
    if (silenceTimer !== null) {
      clearTimeout(silenceTimer)
      silenceTimer = null
    }
  }

  const detachRecognition = () => {
    if (!recognition) return
    try {
      recognition.onstart = null
      recognition.onresult = null
      recognition.onerror = null
      recognition.onend = null
    } catch {
      // Ignore cleanup errors on already-released instances.
    }
  }

  const resetSilenceTimer = () => {
    if (silenceTimer !== null) {
      clearTimeout(silenceTimer)
    }
    silenceTimer = setTimeout(() => {
      if (!disposed && sessionState === 'active') {
        stop()
      }
    }, SILENCE_TIMEOUT_MS)
  }

  const start = () => {
    if (disposed || sessionState !== 'idle') return false

    const RecognitionCtor = getSpeechRecognitionConstructor()
    if (!RecognitionCtor) {
      onStatusChange?.('error')
      onError?.(ERROR_MESSAGES.unsupported)
      return false
    }

    try {
      sessionState = 'starting'
      manualStop = false
      hasSpeech = false
      lastFinal = ''
      lastInterim = ''

      recognition = new RecognitionCtor()
      recognition.lang = lang
      recognition.interimResults = true
      recognition.continuous = true
      recognition.maxAlternatives = 1

      recognition.onstart = () => {
        if (disposed) return
        sessionState = 'active'
        onStatusChange?.('listening')

        clearTimers()
        initialTimer = setTimeout(() => {
          if (!disposed && sessionState === 'active' && !hasSpeech) {
            manualStop = true
            stop()
            onError?.(ERROR_MESSAGES['no-speech'])
          }
        }, INITIAL_TIMEOUT_MS)
      }

      recognition.onresult = (event) => {
        if (disposed) return

        const finalParts = []
        const interimParts = []

        for (let i = 0; i < event.results.length; i += 1) {
          const result = event.results[i]
          const transcript = (result?.[0]?.transcript || '').trim()
          if (!transcript) continue
          if (result.isFinal) {
            if (finalParts[finalParts.length - 1] !== transcript) {
              finalParts.push(transcript)
            }
          } else if (interimParts[interimParts.length - 1] !== transcript) {
            interimParts.push(transcript)
          }
        }

        const finalText = finalParts.join(' ').replace(/\s+/g, ' ').trim()
        let interimText = interimParts.join(' ').replace(/\s+/g, ' ').trim()

        if (finalText && interimText.toLowerCase().startsWith(finalText.toLowerCase())) {
          interimText = interimText.slice(finalText.length).trim()
        }

        if (finalText || interimText) {
          hasSpeech = true
          if (initialTimer !== null) {
            clearTimeout(initialTimer)
            initialTimer = null
          }
          resetSilenceTimer()
        }

        if (finalText !== lastFinal) {
          lastFinal = finalText
          onFinal?.(finalText)
        }
        lastInterim = interimText
        onInterim?.(interimText)
      }

      recognition.onerror = (event) => {
        if (disposed) return
        const errorKey = event?.error || 'unknown'

        if (errorKey === 'aborted' && manualStop) {
          return
        }

        clearTimers()
        sessionState = 'idle'
        detachRecognition()
        recognition = null
        lastInterim = ''
        onInterim?.('')

        const mapped = ERROR_MESSAGES[errorKey] || {
          code: errorKey,
          message:
            'Voice recognition encountered an issue. Please try again or type your details.',
        }
        onStatusChange?.('error')
        onError?.(mapped)
      }

      recognition.onend = () => {
        if (disposed) return
        clearTimers()
        if (!lastFinal && lastInterim && manualStop) {
          lastFinal = lastInterim
          onFinal?.(lastFinal)
        }
        lastInterim = ''
        sessionState = 'idle'
        onInterim?.('')
        onStatusChange?.('idle')
        detachRecognition()
        recognition = null
      }

      recognition.start()
      return true
    } catch {
      clearTimers()
      sessionState = 'idle'
      detachRecognition()
      recognition = null
      onStatusChange?.('error')
      onError?.({
        code: 'start-failed',
        message:
          'Could not start the microphone. Please check permissions or use Demo Mode.',
      })
      return false
    }
  }

  const stop = () => {
    if (disposed || sessionState === 'idle' || sessionState === 'stopping') {
      return
    }
    manualStop = true
    sessionState = 'stopping'
    clearTimers()
    if (recognition) {
      try {
        recognition.stop()
      } catch {
        sessionState = 'idle'
        detachRecognition()
        recognition = null
        onInterim?.('')
        onStatusChange?.('idle')
      }
    } else {
      sessionState = 'idle'
      onInterim?.('')
      onStatusChange?.('idle')
    }
  }

  const cleanup = () => {
    disposed = true
    manualStop = true
    sessionState = 'idle'
    lastInterim = ''
    clearTimers()
    if (recognition) {
      const instance = recognition
      detachRecognition()
      recognition = null
      try {
        instance.abort()
      } catch {
        // Ignore abort errors during teardown.
      }
    }
  }

  return { start, stop, cleanup }
}

function selectVoiceForLang(voices, targetLang) {
  if (!Array.isArray(voices) || voices.length === 0) return null
  const normalizedTarget = (targetLang || 'hi-IN').toLowerCase()
  const prefix = normalizedTarget.split('-')[0]

  return (
    voices.find((v) => v.lang?.toLowerCase() === normalizedTarget) ||
    voices.find((v) => v.lang?.toLowerCase().startsWith(`${prefix}-`)) ||
    voices.find((v) => v.lang?.toLowerCase().startsWith(prefix)) ||
    voices.find((v) => v.default) ||
    voices[0] ||
    null
  )
}

/**
 * Speaks text via browser speechSynthesis while always emitting an on-screen caption.
 * Returns a cleanup/cancel function so callers can cancel safely on unmount.
 */
export function speakWithCaption(
  text,
  lang = 'hi-IN',
  { onCaption, onStart, onEnd } = {}
) {
  const safeText = typeof text === 'string' ? text.trim() : ''
  onCaption?.(safeText, lang)

  if (!safeText) {
    onEnd?.()
    return () => {}
  }

  let finished = false
  let fallbackTimer = null
  let voicesTimer = null
  let voicesListener = null
  let cancelled = false

  const finish = () => {
    if (finished) return
    finished = true
    if (fallbackTimer !== null) {
      clearTimeout(fallbackTimer)
      fallbackTimer = null
    }
    if (voicesTimer !== null) {
      clearTimeout(voicesTimer)
      voicesTimer = null
    }
    if (
      voicesListener &&
      typeof window !== 'undefined' &&
      window.speechSynthesis
    ) {
      try {
        window.speechSynthesis.removeEventListener(
          'voiceschanged',
          voicesListener
        )
      } catch {
        // Ignore listener removal failures.
      }
      voicesListener = null
    }
    onEnd?.()
  }

  const synth =
    typeof window !== 'undefined' && 'speechSynthesis' in window
      ? window.speechSynthesis
      : null

  if (!synth || typeof window.SpeechSynthesisUtterance === 'undefined') {
    onStart?.()
    fallbackTimer = setTimeout(finish, 1800)
    return () => {
      cancelled = true
      finish()
    }
  }

  try {
    synth.cancel()
  } catch {
    // Ignore cancel failures.
  }

  const speakNow = () => {
    if (cancelled || finished) return
    try {
      const utterance = new window.SpeechSynthesisUtterance(safeText)
      utterance.lang = lang
      utterance.rate = 0.98

      const voices = synth.getVoices()
      const matchedVoice = selectVoiceForLang(voices, lang)
      if (matchedVoice) {
        utterance.voice = matchedVoice
      }

      utterance.onstart = () => {
        if (!cancelled) onStart?.()
      }
      utterance.onend = () => finish()
      utterance.onerror = () => finish()

      onStart?.()
      const estimatedMs = Math.max(2500, Math.min(8500, safeText.length * 100))
      fallbackTimer = setTimeout(finish, estimatedMs)

      synth.speak(utterance)
    } catch {
      onStart?.()
      fallbackTimer = setTimeout(finish, 1800)
    }
  }

  let initialVoices = []
  try {
    initialVoices = synth.getVoices()
  } catch {
    initialVoices = []
  }

  if (initialVoices.length > 0) {
    speakNow()
  } else {
    let spoken = false
    const triggerOnce = () => {
      if (spoken || cancelled) return
      spoken = true
      if (voicesTimer !== null) {
        clearTimeout(voicesTimer)
        voicesTimer = null
      }
      if (voicesListener) {
        try {
          synth.removeEventListener('voiceschanged', voicesListener)
        } catch {
          // Ignore listener removal failures.
        }
        voicesListener = null
      }
      speakNow()
    }

    voicesListener = triggerOnce
    try {
      synth.addEventListener('voiceschanged', voicesListener)
    } catch {
      // Some older implementations only support onvoiceschanged or immediate speak.
    }
    voicesTimer = setTimeout(triggerOnce, 250)
  }

  return () => {
    cancelled = true
    try {
      synth.cancel()
    } catch {
      // Ignore cancel errors during cleanup.
    }
    finish()
  }
}
