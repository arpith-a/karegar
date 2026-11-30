import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  ChevronDown,
  Code2,
  Keyboard,
  Mic,
  Radio,
  RotateCcw,
  Send,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react'
import { LANGUAGES, getLanguageOption } from '../data/languages'
import { VIEWS, createEmptyListing, useAppState } from '../state'
import {
  FLOW_STATES,
  createInitialFollowUpAttempts,
  getFlowPrompt,
} from '../utils/conversationMachine'
import {
  getMicFallbackInfo,
  handleNoiseOrNoSpeech,
  handleReadbackSilence,
  isNoiseOnlyTranscript,
} from '../utils/errorHandlers'
import { extractListingFromTranscript } from '../utils/fieldExtractor'
import { compressProductImage } from '../utils/imageHelper'
import {
  createVoiceSession,
  detectLanguageFromText,
  isSpeechRecognitionSupported,
  speakWithCaption,
} from '../utils/speech'
import { runHybridPipelineTurn } from '../utils/voiceCommands'
import DemoRunner from './DemoRunner'
import LanguagePill from './LanguagePill'
import Waveform from './Waveform'

const TEST_VOICE_CODES = ['hi-IN', 'ta-IN', 'kn-IN', 'bn-IN']

const FLOW_LABELS = {
  IDLE: 'Ready',
  CAPTURING: 'Listening',
  FOLLOW_UP: 'Follow-up Question',
  DISAMBIGUATE: 'Confirm Detail',
  READ_BACK: 'Confirm & Share?',
  AWAITING_EDIT: 'Listening for Edit',
  READY_TO_SHARE: 'Ready to Share',
}

/**
 * Primary voice recording, multi-turn conversation & error recovery view (Phase 6).
 */
export default function RecordView() {
  const {
    setActiveView,
    selectedLanguage,
    setSelectedLanguage,
    setIsAutoDetected,
    spokenCaption,
    setSpokenCaption,
    isSpeaking,
    setIsSpeaking,
    flowState,
    setFlowState,
    followUpField,
    setFollowUpField,
    followUpAttempts,
    setFollowUpAttempts,
    setLastEditedField,
    setIsConfirmed,
    noiseRetryCount,
    setNoiseRetryCount,
    showNoisyBadge,
    setShowNoisyBadge,
    readbackRepeatCount,
    setReadbackRepeatCount,
    hasConflict,
    setHasConflict,
    conflictField,
    setConflictField,
    setConflictCandidates,
    conflictMessage,
    setConflictMessage,
    demoScenarioId,
    demoTypingPreview,
    resetDemo,
    resetFlow,
    currentListing,
    setCurrentListing,
    updateCurrentListing,
  } = useAppState()

  const [isListening, setIsListening] = useState(false)
  const [interimTranscript, setInterimTranscript] = useState('')
  const [replyDraft, setReplyDraft] = useState('')
  const [showDebugJson, setShowDebugJson] = useState(false)
  const [isCompressingPhoto, setIsCompressingPhoto] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const [micFallback, setMicFallback] = useState(() =>
    isSpeechRecognitionSupported() ? null : getMicFallbackInfo('unsupported')
  )
  const [showTypedFallback, setShowTypedFallback] = useState(
    () => !isSpeechRecognitionSupported()
  )

  const fileInputRef = useRef(null)
  const voiceSessionRef = useRef(null)
  const ttsCancelRef = useRef(null)
  const autoNavTimerRef = useRef(null)
  const autoNavPendingRef = useRef(false)
  const startListeningRef = useRef(null)
  const mountedRef = useRef(true)
  const selectedLangRef = useRef(selectedLanguage)
  const currentListingRef = useRef(currentListing)
  const flowStateRef = useRef(flowState)
  const followUpFieldRef = useRef(followUpField)
  const followUpAttemptsRef = useRef(followUpAttempts)
  const noiseRetryCountRef = useRef(noiseRetryCount)
  const readbackRepeatCountRef = useRef(readbackRepeatCount)
  const conflictFieldRef = useRef(conflictField)
  const baseTranscriptRef = useRef('')

  useEffect(() => {
    selectedLangRef.current = selectedLanguage
  }, [selectedLanguage])

  useEffect(() => {
    currentListingRef.current = currentListing
  }, [currentListing])

  useEffect(() => {
    flowStateRef.current = flowState
  }, [flowState])

  useEffect(() => {
    followUpFieldRef.current = followUpField
  }, [followUpField])

  useEffect(() => {
    followUpAttemptsRef.current = followUpAttempts
  }, [followUpAttempts])

  useEffect(() => {
    noiseRetryCountRef.current = noiseRetryCount
  }, [noiseRetryCount])

  useEffect(() => {
    readbackRepeatCountRef.current = readbackRepeatCount
  }, [readbackRepeatCount])

  useEffect(() => {
    conflictFieldRef.current = conflictField
  }, [conflictField])

  // If a Demo Scenario starts while mic is active, clean up mic immediately.
  useEffect(() => {
    if (demoScenarioId) {
      voiceSessionRef.current?.cleanup()
      voiceSessionRef.current = null
    }
  }, [demoScenarioId])

  // Cleanup active voice session, timers, and speechSynthesis on unmount.
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (autoNavTimerRef.current !== null) {
        clearTimeout(autoNavTimerRef.current)
        autoNavTimerRef.current = null
      }
      voiceSessionRef.current?.cleanup()
      voiceSessionRef.current = null
      if (!autoNavPendingRef.current) {
        ttsCancelRef.current?.()
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          try {
            window.speechSynthesis.cancel()
          } catch {
            // Ignore synthesis cancel errors during unmount.
          }
        }
        setIsSpeaking(false)
      }
      ttsCancelRef.current = null
    }
  }, [setIsSpeaking])

  const applyDetectedLanguage = useCallback(
    (text) => {
      const current = selectedLangRef.current
      const detected = detectLanguageFromText(text, current)
      if (detected && detected !== current) {
        selectedLangRef.current = detected
        setSelectedLanguage(detected)
        setIsAutoDetected(true)
        updateCurrentListing({ detected_language: detected })
      }
      return detected || current
    },
    [setIsAutoDetected, setSelectedLanguage, updateCurrentListing]
  )

  const handlePlayVoice = useCallback(
    (text, lang, onComplete) => {
      if (!text) return
      if (isListening) {
        voiceSessionRef.current?.stop()
      }
      ttsCancelRef.current?.()
      ttsCancelRef.current = speakWithCaption(text, lang, {
        onCaption: (captionText, captionLang) => {
          setSpokenCaption({ text: captionText, lang: captionLang })
        },
        onStart: () => {
          setIsSpeaking(true)
        },
        onEnd: () => {
          setIsSpeaking(false)
          onComplete?.()
        },
      })
    },
    [isListening, setIsSpeaking, setSpokenCaption]
  )

  const clearConflictState = useCallback(() => {
    conflictFieldRef.current = null
    setHasConflict(false)
    setConflictField(null)
    setConflictCandidates([])
    setConflictMessage('')
  }, [setConflictCandidates, setConflictField, setConflictMessage, setHasConflict])

  const triggerNoiseRecovery = useCallback(() => {
    const res = handleNoiseOrNoSpeech(
      noiseRetryCountRef.current,
      selectedLangRef.current
    )
    noiseRetryCountRef.current = res.nextNoiseRetryCount
    setNoiseRetryCount(res.nextNoiseRetryCount)
    setShowNoisyBadge(res.showNoisyBadge)
    if (res.shouldShowTypedFallback) {
      setShowTypedFallback(true)
    }
    handlePlayVoice(res.prompt, selectedLangRef.current)
  }, [handlePlayVoice, setNoiseRetryCount, setShowNoisyBadge])

  const triggerReadbackSilenceRecovery = useCallback(() => {
    const lang = selectedLangRef.current
    const readbackPrompt = getFlowPrompt(
      FLOW_STATES.READ_BACK,
      currentListingRef.current,
      lang
    )
    const silenceRes = handleReadbackSilence(
      readbackRepeatCountRef.current,
      readbackPrompt,
      lang
    )
    readbackRepeatCountRef.current = silenceRes.nextReadbackRepeatCount
    setReadbackRepeatCount(silenceRes.nextReadbackRepeatCount)

    handlePlayVoice(silenceRes.prompt, lang, () => {
      if (silenceRes.shouldListenAgain) {
        startListeningRef.current?.()
      }
    })
  }, [handlePlayVoice, setReadbackRepeatCount])

  const processFinalTranscript = useCallback(
    async (spokenText, { isInitialCapture = false } = {}) => {
      const trimmed = typeof spokenText === 'string' ? spokenText.trim() : ''

      if (isNoiseOnlyTranscript(trimmed)) {
        if (
          flowStateRef.current === FLOW_STATES.READ_BACK ||
          flowStateRef.current === FLOW_STATES.AWAITING_EDIT
        ) {
          triggerReadbackSilenceRecovery()
        } else {
          triggerNoiseRecovery()
        }
        return
      }

      // Reset noise & silence counters on valid speech.
      noiseRetryCountRef.current = 0
      readbackRepeatCountRef.current = 0
      setNoiseRetryCount(0)
      setReadbackRepeatCount(0)
      setShowNoisyBadge(false)

      const activeFlow = flowStateRef.current
      const isCapture =
        isInitialCapture ||
        activeFlow === FLOW_STATES.IDLE ||
        activeFlow === FLOW_STATES.CAPTURING

      const inputText = isCapture
        ? [baseTranscriptRef.current, trimmed].filter(Boolean).join(' ').trim()
        : trimmed

      const result = await runHybridPipelineTurn({
        spokenText: inputText,
        isInitialCapture: isCapture,
        currentListing: currentListingRef.current,
        flowState: activeFlow,
        followUpField: followUpFieldRef.current,
        followUpAttempts: followUpAttemptsRef.current,
        selectedLanguage: selectedLangRef.current,
        conflictField: conflictFieldRef.current,
      })

      if (!mountedRef.current) return

      selectedLangRef.current = result.detectedLang
      currentListingRef.current = result.listing
      flowStateRef.current = result.flowState
      followUpFieldRef.current = result.followUpField
      followUpAttemptsRef.current = result.followUpAttempts

      setSelectedLanguage(result.detectedLang)
      setIsAutoDetected(Boolean(result.isAutoDetected))
      setCurrentListing(result.listing)
      setFlowState(result.flowState)
      setFollowUpField(result.followUpField)
      setFollowUpAttempts(result.followUpAttempts)
      if (result.lastEditedField) {
        setLastEditedField(result.lastEditedField)
      }
      setIsConfirmed(Boolean(result.isConfirmed))

      if (result.conflict) {
        if (result.conflict.hasConflict) {
          conflictFieldRef.current = result.conflict.conflictField
          setHasConflict(true)
          setConflictField(result.conflict.conflictField)
          setConflictCandidates(result.conflict.candidates)
          setConflictMessage(result.conflict.message)
        } else {
          clearConflictState()
        }
      }

      if (result.prompt) {
        handlePlayVoice(result.prompt, result.detectedLang)
      }

      if (result.shouldOpenConfirmCard) {
        autoNavPendingRef.current = true
        if (autoNavTimerRef.current !== null) {
          clearTimeout(autoNavTimerRef.current)
        }
        autoNavTimerRef.current = setTimeout(() => {
          setActiveView(VIEWS.CONFIRM)
        }, 650)
      }
    },
    [
      clearConflictState,
      handlePlayVoice,
      setActiveView,
      setConflictCandidates,
      setConflictField,
      setConflictMessage,
      setCurrentListing,
      setFlowState,
      setFollowUpAttempts,
      setFollowUpField,
      setHasConflict,
      setIsAutoDetected,
      setIsConfirmed,
      setLastEditedField,
      setNoiseRetryCount,
      setReadbackRepeatCount,
      setSelectedLanguage,
      setShowNoisyBadge,
      triggerNoiseRecovery,
      triggerReadbackSilenceRecovery,
    ]
  )

  const startListeningSession = useCallback(() => {
    if (!isSpeechRecognitionSupported()) {
      setMicFallback(getMicFallbackInfo('unsupported', selectedLangRef.current))
      setShowTypedFallback(true)
      return
    }

    ttsCancelRef.current?.()
    ttsCancelRef.current = null
    setIsSpeaking(false)
    setMicFallback(null)

    const startingFromIdle = flowStateRef.current === FLOW_STATES.IDLE
    if (startingFromIdle) {
      const freshAttempts = createInitialFollowUpAttempts()
      followUpAttemptsRef.current = freshAttempts
      noiseRetryCountRef.current = 0
      readbackRepeatCountRef.current = 0
      setFollowUpAttempts(freshAttempts)
      setNoiseRetryCount(0)
      setReadbackRepeatCount(0)
      setShowNoisyBadge(false)
      setIsConfirmed(false)
      clearConflictState()
      setFlowState(FLOW_STATES.CAPTURING)
      flowStateRef.current = FLOW_STATES.CAPTURING
      baseTranscriptRef.current = currentListingRef.current.raw_transcript?.trim() || ''
    } else {
      baseTranscriptRef.current = ''
    }

    voiceSessionRef.current?.cleanup()
    let latestFinal = ''
    let hadErrorInSession = false

    const session = createVoiceSession({
      lang: selectedLangRef.current,
      onInterim: (interim) => {
        setInterimTranscript(interim)
        if (interim) {
          const combined = [baseTranscriptRef.current, interim]
            .filter(Boolean)
            .join(' ')
          applyDetectedLanguage(combined)
        }
      },
      onFinal: (finalChunk) => {
        latestFinal = finalChunk
        if (
          flowStateRef.current === FLOW_STATES.IDLE ||
          flowStateRef.current === FLOW_STATES.CAPTURING
        ) {
          const combined = [baseTranscriptRef.current, finalChunk]
            .filter(Boolean)
            .join(' ')
            .trim()
          const detectedLang = applyDetectedLanguage(combined)
          const preview = extractListingFromTranscript(
            combined,
            currentListingRef.current,
            detectedLang
          )
          currentListingRef.current = preview
          setCurrentListing(preview)
        }
      },
      onStatusChange: (status) => {
        if (status === 'listening') {
          setIsListening(true)
        } else {
          setIsListening(false)
          setInterimTranscript('')
          if (latestFinal.trim()) {
            const finalText = latestFinal.trim()
            latestFinal = ''
            processFinalTranscript(finalText)
          } else if (!hadErrorInSession) {
            if (flowStateRef.current === FLOW_STATES.CAPTURING) {
              flowStateRef.current = FLOW_STATES.IDLE
              setFlowState(FLOW_STATES.IDLE)
            }
          }
        }
      },
      onError: (err) => {
        hadErrorInSession = true
        if (flowStateRef.current === FLOW_STATES.CAPTURING) {
          flowStateRef.current = FLOW_STATES.IDLE
          setFlowState(FLOW_STATES.IDLE)
        }

        if (err?.code === 'no-speech') {
          if (
            flowStateRef.current === FLOW_STATES.READ_BACK ||
            flowStateRef.current === FLOW_STATES.AWAITING_EDIT
          ) {
            triggerReadbackSilenceRecovery()
          } else {
            triggerNoiseRecovery()
          }
          return
        }

        if (
          err?.code === 'permission-denied' ||
          err?.code === 'no-microphone' ||
          err?.code === 'unsupported'
        ) {
          setMicFallback(getMicFallbackInfo(err.code, selectedLangRef.current))
          setShowTypedFallback(true)
        } else {
          setMicFallback({
            isMicBlocked: false,
            showTypedFallback: true,
            bannerTitle: 'Speech connection issue',
            bannerMessage: err?.message || 'Could not process voice input.',
          })
          setShowTypedFallback(true)
        }
      },
    })

    voiceSessionRef.current = session
    session.start()
  }, [
    applyDetectedLanguage,
    clearConflictState,
    processFinalTranscript,
    setCurrentListing,
    setFlowState,
    setFollowUpAttempts,
    setIsConfirmed,
    setIsSpeaking,
    setNoiseRetryCount,
    setReadbackRepeatCount,
    setShowNoisyBadge,
    triggerNoiseRecovery,
    triggerReadbackSilenceRecovery,
  ])

  useEffect(() => {
    startListeningRef.current = startListeningSession
  }, [startListeningSession])

  const handleToggleMic = () => {
    if (isListening) {
      voiceSessionRef.current?.stop()
      return
    }
    startListeningSession()
  }

  const handleResetAll = () => {
    voiceSessionRef.current?.cleanup()
    ttsCancelRef.current?.()
    setIsListening(false)
    setInterimTranscript('')
    setReplyDraft('')
    setShowNoisyBadge(false)
    baseTranscriptRef.current = ''
    const cleared = createEmptyListing({
      detected_language: selectedLanguage,
      photo_url: currentListing.photo_url,
    })
    currentListingRef.current = cleared
    setCurrentListing(cleared)
    resetFlow()
    resetDemo()
  }

  const handleTypedTranscriptChange = (event) => {
    const value = event.target.value
    const detectedLang = applyDetectedLanguage(value)
    if (!value.trim()) {
      const cleared = createEmptyListing({
        detected_language: detectedLang,
        photo_url: currentListing.photo_url,
      })
      currentListingRef.current = cleared
      setCurrentListing(cleared)
      clearConflictState()
      return
    }
    const freshBase = createEmptyListing({
      id: currentListing.id,
      photo_url: currentListing.photo_url,
      detected_language: detectedLang,
    })
    const extracted = extractListingFromTranscript(value, freshBase, detectedLang)
    extracted.raw_transcript = value
    currentListingRef.current = extracted
    setCurrentListing(extracted)
  }

  const handleTypedSubmit = (event) => {
    event.preventDefault()
    if (flowState === FLOW_STATES.IDLE || flowState === FLOW_STATES.CAPTURING) {
      if (!currentListing.raw_transcript?.trim()) return
      baseTranscriptRef.current = ''
      processFinalTranscript(currentListing.raw_transcript, {
        isInitialCapture: true,
      })
      return
    }

    if (!replyDraft.trim()) return
    const text = replyDraft.trim()
    setReplyDraft('')
    processFinalTranscript(text)
  }

  const handlePhotoChange = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setPhotoError('')
    setIsCompressingPhoto(true)
    try {
      const compressedDataUrl = await compressProductImage(file)
      if (!mountedRef.current) return
      updateCurrentListing({ photo_url: compressedDataUrl })
    } catch (err) {
      if (!mountedRef.current) return
      setPhotoError(
        err?.message || 'Could not process that image. Please try another photo.'
      )
    } finally {
      if (mountedRef.current) {
        setIsCompressingPhoto(false)
      }
    }
  }

  const handleClearPhoto = () => {
    setPhotoError('')
    updateCurrentListing({ photo_url: '' })
  }

  const currentLang = getLanguageOption(selectedLanguage)
  const activeInterim = interimTranscript || demoTypingPreview
  const hasTranscript = Boolean(
    currentListing.raw_transcript || activeInterim
  )
  const hasExtractedPreview = Boolean(
    currentListing.product_name ||
      currentListing.price_inr !== null ||
      currentListing.stock_qty !== null ||
      currentListing.dispatch_days !== null
  )
  const showReset = flowState !== FLOW_STATES.IDLE || hasTranscript

  return (
    <section className="flex min-h-full flex-col items-center justify-between gap-4 py-1">
      {/* Phase 7 Demo Scenarios Bar (visible when Demo Mode is ON) */}
      <DemoRunner variant="full" />

      {/* Top Language Pill + Flow Status + Noisy Badge */}
      <div className="flex w-full flex-col items-center gap-1.5">
        <LanguagePill disabled={isListening} />
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <span className="rounded-full bg-[#F5E6DF] px-2.5 py-0.5 text-[11px] font-semibold text-[#C85A32] dark:bg-[#3B251D] dark:text-[#E06D44]">
            {FLOW_LABELS[flowState] || flowState}
            {flowState === FLOW_STATES.FOLLOW_UP && followUpField
              ? ` (${(followUpAttempts[followUpField] ?? 0) + 1}/2)`
              : ''}
          </span>

          {(showNoisyBadge || noiseRetryCount > 0) && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#D97706] bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-semibold text-[#92400E] dark:border-[#F59E0B] dark:bg-[#D97706]/15 dark:text-[#FCD34D]">
              <Radio className="h-3 w-3" aria-hidden="true" />
              <span>Noisy environment ({noiseRetryCount}/2)</span>
            </span>
          )}

          {showReset && (
            <button
              type="button"
              onClick={handleResetAll}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold text-[#6E625A] transition-colors hover:bg-[#F5E6DF]/60 hover:text-[#C85A32] cursor-pointer dark:text-[#B8ABA2] dark:hover:bg-[#3B251D]/60 dark:hover:text-[#E06D44]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Reset Flow</span>
            </button>
          )}
        </div>
      </div>

      {/* Mic Denied / Unsupported Fallback Banner */}
      {micFallback && (
        <div
          role="alert"
          className="flex w-full items-start gap-2.5 rounded-2xl border border-[#D97706] bg-[#FEF3C7] p-3 text-xs leading-relaxed text-[#92400E] dark:border-[#F59E0B] dark:bg-[#D97706]/15 dark:text-[#FCD34D]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-bold">{micFallback.bannerTitle}</p>
            <p className="mt-0.5 font-medium">{micFallback.bannerMessage}</p>
          </div>
          <button
            type="button"
            onClick={() => setMicFallback(null)}
            aria-label="Dismiss microphone notice"
            className="inline-flex min-h-[44px] min-w-[44px] -my-2 -mr-2 shrink-0 items-center justify-center rounded-xl hover:bg-black/5 cursor-pointer dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Conflicting Numbers Warning */}
      {hasConflict && conflictMessage && (
        <div
          role="alert"
          className="flex w-full items-start gap-2.5 rounded-2xl border border-[#D97706] bg-[#FEF3C7] p-3 text-xs leading-relaxed text-[#92400E] dark:border-[#F59E0B] dark:bg-[#D97706]/15 dark:text-[#FCD34D]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-bold uppercase tracking-wide">
              Confirm Conflicting Number
            </p>
            <p className="mt-0.5 font-medium">{conflictMessage}</p>
          </div>
        </div>
      )}

      {/* Center Mic Button + Pulsing Halo + Waveform */}
      <div className="flex w-full flex-col items-center gap-3.5 py-1">
        <div className="relative flex items-center justify-center">
          {isListening ? (
            <>
              <span
                aria-hidden="true"
                className="absolute h-28 w-28 animate-ping rounded-full bg-[#C85A32]/25 dark:bg-[#E06D44]/30"
              />
              <span
                aria-hidden="true"
                className="absolute h-28 w-28 rounded-full border-2 border-[#C85A32]/50 bg-[#F5E6DF]/60 dark:border-[#E06D44]/60 dark:bg-[#3B251D]/50"
              />
            </>
          ) : (
            <span
              aria-hidden="true"
              className="absolute h-28 w-28 rounded-full border-2 border-[#C85A32]/20 bg-[#F5E6DF]/50 dark:border-[#E06D44]/25 dark:bg-[#3B251D]/40"
            />
          )}

          <button
            type="button"
            onClick={handleToggleMic}
            aria-pressed={isListening}
            aria-label={
              isListening
                ? 'Listening, tap to stop recording'
                : 'Tap to speak about your product'
            }
            className={`relative flex h-24 w-24 items-center justify-center rounded-full text-white shadow-lg transition-all active:scale-95 cursor-pointer ${
              isListening
                ? 'bg-[#A94622] ring-4 ring-[#C85A32]/30 dark:bg-[#C85A32] dark:ring-[#E06D44]/35'
                : 'bg-[#C85A32] hover:bg-[#A94622] dark:bg-[#E06D44] dark:hover:bg-[#C85A32]'
            }`}
          >
            {isListening ? (
              <Square className="h-8 w-8 fill-current" aria-hidden="true" />
            ) : (
              <Mic className="h-10 w-10" aria-hidden="true" />
            )}
          </button>
        </div>

        <p className="text-center text-base font-semibold text-[#1F1A17] dark:text-[#F5EFEA]">
          {isListening
            ? 'Listening… tap to stop'
            : flowState === FLOW_STATES.IDLE
              ? 'Tap to speak about your product'
              : 'Tap mic to reply'}
        </p>

        <Waveform active={isListening} pulseKey={interimTranscript.length} />
      </div>

      {/* Always-On Spoken Caption Card */}
      {spokenCaption.text && (
        <div
          aria-live="polite"
          className="flex w-full items-start gap-3 rounded-2xl border border-[#C85A32]/30 bg-[#F5E6DF]/75 p-3.5 shadow-xs dark:border-[#E06D44]/35 dark:bg-[#3B251D]/70"
        >
          <span
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#C85A32] text-white dark:bg-[#E06D44] ${
              isSpeaking ? 'animate-pulse' : ''
            }`}
          >
            <Volume2 className="h-4.5 w-4.5" aria-hidden="true" />
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-[#C85A32] dark:text-[#E06D44]">
                karegar says:
              </span>
              {isSpeaking && (
                <span className="text-[10px] font-medium text-[#6E625A] dark:text-[#B8ABA2]">
                  Speaking…
                </span>
              )}
            </div>
            <p className="mt-0.5 break-words text-sm font-medium leading-relaxed text-[#1F1A17] dark:text-[#F5EFEA]">
              {spokenCaption.text}
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              handlePlayVoice(spokenCaption.text, spokenCaption.lang)
            }
            aria-label="Replay spoken message"
            title="Replay"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-[#C85A32]/25 bg-white/80 text-[#C85A32] transition-colors hover:bg-white cursor-pointer dark:border-[#E06D44]/30 dark:bg-[#231D1A] dark:text-[#E06D44]"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Live Transcript + Typed Fallback Box */}
      <div className="w-full rounded-2xl border border-[#E8DFD5] bg-white p-4 shadow-xs dark:border-[#3A302B] dark:bg-[#231D1A]">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-semibold tracking-wide uppercase text-[#6E625A] dark:text-[#B8ABA2]">
              Live Transcript
            </h2>
            <span className="rounded-full bg-[#FAF6F0] px-2 py-0.5 text-[11px] font-medium text-[#6E625A] dark:bg-[#171311] dark:text-[#B8ABA2]">
              {currentLang.code}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowTypedFallback((prev) => !prev)}
              aria-pressed={showTypedFallback}
              title="Toggle typed input"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl px-2 text-xs font-medium text-[#6E625A] transition-colors hover:bg-[#FAF6F0] cursor-pointer dark:text-[#B8ABA2] dark:hover:bg-[#171311]"
            >
              <Keyboard className="h-4 w-4" aria-hidden="true" />
            </button>

            {hasTranscript && (
              <button
                type="button"
                onClick={handleResetAll}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-[#C85A32] transition-colors hover:bg-[#F5E6DF]/70 cursor-pointer dark:text-[#E06D44] dark:hover:bg-[#3B251D]/70"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        {hasTranscript ? (
          <p className="min-h-[48px] break-words text-sm leading-relaxed text-[#1F1A17] dark:text-[#F5EFEA]">
            {currentListing.raw_transcript}
            {currentListing.raw_transcript && activeInterim ? ' ' : ''}
            {activeInterim && (
              <span className="italic text-[#6E625A] dark:text-[#B8ABA2]">
                {activeInterim}
              </span>
            )}
          </p>
        ) : (
          <div className="space-y-2 text-sm leading-relaxed text-[#6E625A] dark:text-[#B8ABA2]">
            <p>
              Speak naturally in Hindi, Tamil, Kannada, Bengali, or English.
            </p>
            <p className="rounded-xl bg-[#FAF6F0] p-2.5 text-xs italic dark:bg-[#171311]">
              &ldquo;Ye handloom Banarasi silk saree hai, price 2400 rupaye, 5
              piece ready hai, 2 din mein dispatch hoga.&rdquo;
            </p>
          </div>
        )}

        {showTypedFallback && (
          <form
            onSubmit={handleTypedSubmit}
            className="mt-3 border-t border-[#E8DFD5] pt-3 dark:border-[#3A302B]"
          >
            {flowState === FLOW_STATES.IDLE ||
            flowState === FLOW_STATES.CAPTURING ? (
              <>
                <label
                  htmlFor="karegar-typed-transcript"
                  className="mb-1.5 block text-[11px] font-semibold text-[#6E625A] dark:text-[#B8ABA2]"
                >
                  Type product details instead
                </label>
                <div className="flex flex-col gap-2">
                  <textarea
                    id="karegar-typed-transcript"
                    rows={2}
                    value={currentListing.raw_transcript}
                    onChange={handleTypedTranscriptChange}
                    placeholder="Type your product details in any supported language..."
                    className="w-full rounded-xl border border-[#E8DFD5] bg-[#FAF6F0] px-3 py-2 text-sm text-[#1F1A17] placeholder:text-[#6E625A]/70 focus:border-[#C85A32] focus:outline-none dark:border-[#3A302B] dark:bg-[#171311] dark:text-[#F5EFEA] dark:placeholder:text-[#B8ABA2]/60 dark:focus:border-[#E06D44]"
                  />
                  <button
                    type="submit"
                    disabled={!currentListing.raw_transcript?.trim()}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#C85A32] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#A94622] disabled:opacity-50 cursor-pointer dark:bg-[#E06D44] dark:hover:bg-[#C85A32]"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Continue Conversation</span>
                  </button>
                </div>
              </>
            ) : (
              <>
                <label
                  htmlFor="karegar-typed-reply"
                  className="mb-1.5 block text-[11px] font-semibold text-[#6E625A] dark:text-[#B8ABA2]"
                >
                  Type reply instead ({FLOW_LABELS[flowState]})
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="karegar-typed-reply"
                    type="text"
                    value={replyDraft}
                    onChange={(e) => setReplyDraft(e.target.value)}
                    placeholder="e.g. 3 din / 4500 / Haan bhej do"
                    className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[#E8DFD5] bg-[#FAF6F0] px-3 py-2 text-sm text-[#1F1A17] placeholder:text-[#6E625A]/70 focus:border-[#C85A32] focus:outline-none dark:border-[#3A302B] dark:bg-[#171311] dark:text-[#F5EFEA] dark:placeholder:text-[#B8ABA2]/60 dark:focus:border-[#E06D44]"
                  />
                  <button
                    type="submit"
                    disabled={!replyDraft.trim()}
                    aria-label="Send reply"
                    className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-[#C85A32] px-3 text-white transition-colors hover:bg-[#A94622] disabled:opacity-50 cursor-pointer dark:bg-[#E06D44] dark:hover:bg-[#C85A32]"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </>
            )}
          </form>
        )}
      </div>

      {/* Live Extracted Fields Preview */}
      {hasExtractedPreview && (
        <div className="w-full rounded-2xl border border-[#E8DFD5] bg-white p-3.5 shadow-xs dark:border-[#3A302B] dark:bg-[#231D1A]">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wide text-[#059669] dark:text-[#6EE7B7]">
              Extracted Preview
            </span>
            {currentListing.category && (
              <span className="rounded-full bg-[#F5E6DF] px-2 py-0.5 text-[11px] font-semibold text-[#C85A32] dark:bg-[#3B251D] dark:text-[#E06D44]">
                {currentListing.category}
              </span>
            )}
          </div>

          <p className="text-sm font-semibold text-[#1F1A17] dark:text-[#F5EFEA]">
            {currentListing.product_name || 'Product details detected'}
          </p>

          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
            <span
              className={`rounded-lg px-2 py-1 font-medium ${
                currentListing.confidence.price_inr < 0.8 ||
                conflictField === 'price_inr'
                  ? 'border border-[#D97706] bg-[#FEF3C7] text-[#92400E] dark:border-[#F59E0B] dark:bg-[#D97706]/15 dark:text-[#FCD34D]'
                  : 'bg-[#FAF6F0] text-[#1F1A17] dark:bg-[#171311] dark:text-[#F5EFEA]'
              }`}
            >
              {currentListing.price_inr != null
                ? `₹${currentListing.price_inr.toLocaleString('en-IN')}`
                : 'Price missing'}
            </span>
            <span
              className={`rounded-lg px-2 py-1 font-medium ${
                currentListing.confidence.stock_qty < 0.8 ||
                conflictField === 'stock_qty'
                  ? 'border border-[#D97706] bg-[#FEF3C7] text-[#92400E] dark:border-[#F59E0B] dark:bg-[#D97706]/15 dark:text-[#FCD34D]'
                  : 'bg-[#FAF6F0] text-[#1F1A17] dark:bg-[#171311] dark:text-[#F5EFEA]'
              }`}
            >
              {currentListing.stock_qty != null
                ? `${currentListing.stock_qty} pcs`
                : 'Stock missing'}
            </span>
            <span
              className={`rounded-lg px-2 py-1 font-medium ${
                conflictField === 'dispatch_days'
                  ? 'border border-[#D97706] bg-[#FEF3C7] text-[#92400E] dark:border-[#F59E0B] dark:bg-[#D97706]/15 dark:text-[#FCD34D]'
                  : 'bg-[#FAF6F0] text-[#1F1A17] dark:bg-[#171311] dark:text-[#F5EFEA]'
              }`}
            >
              {currentListing.dispatch_days != null
                ? `${currentListing.dispatch_days}d dispatch`
                : 'Dispatch missing'}
            </span>
            {currentListing.dimensions && (
              <span
                className={`rounded-lg px-2 py-1 font-medium ${
                  currentListing.confidence.dimensions < 0.8
                    ? 'border border-[#D97706] bg-[#FEF3C7] text-[#92400E] dark:border-[#F59E0B] dark:bg-[#D97706]/15 dark:text-[#FCD34D]'
                    : 'bg-[#FAF6F0] text-[#1F1A17] dark:bg-[#171311] dark:text-[#F5EFEA]'
                }`}
              >
                {currentListing.dimensions}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Collapsible Debug JSON Drawer (collapsed by default) */}
      <div className="w-full rounded-2xl border border-[#E8DFD5] bg-white dark:border-[#3A302B] dark:bg-[#231D1A]">
        <button
          type="button"
          onClick={() => setShowDebugJson((prev) => !prev)}
          aria-expanded={showDebugJson}
          className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3.5 py-2 text-xs font-semibold text-[#6E625A] cursor-pointer dark:text-[#B8ABA2]"
        >
          <span className="inline-flex items-center gap-1.5">
            <Code2 className="h-4 w-4 text-[#C85A32] dark:text-[#E06D44]" aria-hidden="true" />
            <span>Debug JSON</span>
          </span>
          <ChevronDown
            className={`h-4 w-4 transition-transform ${
              showDebugJson ? 'rotate-180' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {showDebugJson && (
          <pre className="max-h-64 overflow-x-auto overflow-y-auto border-t border-[#E8DFD5] bg-[#FAF6F0] p-3 text-[11px] leading-relaxed text-[#1F1A17] dark:border-[#3A302B] dark:bg-[#171311] dark:text-[#F5EFEA]">
            {JSON.stringify(currentListing, null, 2)}
          </pre>
        )}
      </div>

      {/* Voice Output Check Bar + Attach Photo */}
      <div className="flex w-full flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E8DFD5] bg-white px-3 py-2 dark:border-[#3A302B] dark:bg-[#231D1A]">
          <span className="text-xs font-semibold text-[#6E625A] dark:text-[#B8ABA2]">
            Test Voice
          </span>
          <div className="flex items-center gap-1.5">
            {TEST_VOICE_CODES.map((code) => {
              const langMeta = LANGUAGES[code]
              const isCurrentCaption =
                isSpeaking && spokenCaption.lang === code
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => handlePlayVoice(langMeta.sampleTts, code)}
                  className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border px-2.5 text-xs font-bold transition-colors cursor-pointer ${
                    isCurrentCaption
                      ? 'border-[#C85A32] bg-[#C85A32] text-white dark:border-[#E06D44] dark:bg-[#E06D44]'
                      : 'border-[#E8DFD5] bg-[#FAF6F0] text-[#1F1A17] hover:bg-[#F5E6DF] hover:text-[#C85A32] dark:border-[#3A302B] dark:bg-[#171311] dark:text-[#F5EFEA] dark:hover:bg-[#3B251D] dark:hover:text-[#E06D44]'
                  }`}
                >
                  {langMeta.short}
                </button>
              )
            })}
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handlePhotoChange}
          className="hidden"
        />

        {photoError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-xl border border-[#D97706] bg-[#FEF3C7] px-3 py-2 text-xs font-medium text-[#92400E] dark:border-[#F59E0B] dark:bg-[#D97706]/15 dark:text-[#FCD34D]"
          >
            <span>{photoError}</span>
            <button
              type="button"
              onClick={() => setPhotoError('')}
              aria-label="Dismiss photo error"
              className="inline-flex min-h-[44px] min-w-[44px] -my-2 -mr-2 shrink-0 items-center justify-center rounded-xl cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {currentListing.photo_url && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#E8DFD5] bg-white p-2.5 dark:border-[#3A302B] dark:bg-[#231D1A]">
            <div className="flex min-w-0 items-center gap-3">
              <img
                src={currentListing.photo_url}
                alt="Attached product preview"
                className="h-12 w-12 shrink-0 rounded-xl border border-[#E8DFD5] object-cover dark:border-[#3A302B]"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-[#1F1A17] dark:text-[#F5EFEA]">
                  Product photo attached
                </p>
                <p className="text-xs text-[#6E625A] dark:text-[#B8ABA2]">
                  Compressed &amp; ready for card
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClearPhoto}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-[#C85A32] transition-colors hover:bg-[#F5E6DF] cursor-pointer dark:text-[#E06D44] dark:hover:bg-[#3B251D]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              <span>Remove</span>
            </button>
          </div>
        )}

        <button
          type="button"
          disabled={isCompressingPhoto}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#E8DFD5] bg-[#F5E6DF]/70 px-4 py-2.5 text-sm font-semibold text-[#C85A32] transition-colors hover:bg-[#F5E6DF] disabled:opacity-60 cursor-pointer dark:border-[#3A302B] dark:bg-[#3B251D]/70 dark:text-[#E06D44] dark:hover:bg-[#3B251D]"
        >
          <Camera className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
          <span>
            {isCompressingPhoto
              ? 'Compressing photo…'
              : currentListing.photo_url
                ? 'Change Photo'
                : 'Attach Photo'}
          </span>
        </button>
      </div>
    </section>
  )
}
