import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Sparkles,
  X,
} from 'lucide-react'
import { DEMO_SCENARIOS, getDemoScenario } from '../data/demoScenarios'
import { VIEWS, createEmptyListing, useAppState } from '../state'
import {
  FLOW_STATES,
  createInitialFollowUpAttempts,
} from '../utils/conversationMachine'
import { handleNoiseOrNoSpeech } from '../utils/errorHandlers'
import { speakWithCaption } from '../utils/speech'
import { runRealPipelineTurn } from '../utils/voiceCommands'

/**
 * Interactive Demo Mode runner that feeds scripted multi-turn scenarios
 * through the exact real Phase 3/4/6 pipeline.
 */
export default function DemoRunner({ variant = 'full' }) {
  const {
    demoMode,
    setActiveView,
    selectedLanguage,
    setSelectedLanguage,
    setIsAutoDetected,
    setSpokenCaption,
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
    setShowNoisyBadge,
    setReadbackRepeatCount,
    setHasConflict,
    conflictField,
    setConflictField,
    setConflictCandidates,
    setConflictMessage,
    currentListing,
    setCurrentListing,
    demoScenarioId,
    setDemoScenarioId,
    demoStepIndex,
    setDemoStepIndex,
    demoAutoPlay,
    setDemoAutoPlay,
    setDemoTypingPreview,
    resetDemo,
    resetFlow,
  } = useAppState()

  const [isTypingStep, setIsTypingStep] = useState(false)

  const typingIntervalRef = useRef(null)
  const autoPlayTimerRef = useRef(null)
  const navTimerRef = useRef(null)
  const ttsCancelRef = useRef(null)
  const autoNavPendingRef = useRef(false)

  const selectedLangRef = useRef(selectedLanguage)
  const currentListingRef = useRef(currentListing)
  const flowStateRef = useRef(flowState)
  const followUpFieldRef = useRef(followUpField)
  const followUpAttemptsRef = useRef(followUpAttempts)
  const noiseRetryCountRef = useRef(noiseRetryCount)
  const conflictFieldRef = useRef(conflictField)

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
    conflictFieldRef.current = conflictField
  }, [conflictField])

  const clearRunnerTimers = useCallback(() => {
    if (typingIntervalRef.current !== null) {
      clearInterval(typingIntervalRef.current)
      typingIntervalRef.current = null
    }
    if (autoPlayTimerRef.current !== null) {
      clearTimeout(autoPlayTimerRef.current)
      autoPlayTimerRef.current = null
    }
    if (navTimerRef.current !== null) {
      clearTimeout(navTimerRef.current)
      navTimerRef.current = null
    }
    setIsTypingStep(false)
    setDemoTypingPreview('')
  }, [setDemoTypingPreview])

  useEffect(() => {
    return () => {
      clearRunnerTimers()
      if (!autoNavPendingRef.current) {
        ttsCancelRef.current?.()
      }
      ttsCancelRef.current = null
    }
  }, [clearRunnerTimers])

  useEffect(() => {
    if (!demoMode) {
      if (typingIntervalRef.current !== null) {
        clearInterval(typingIntervalRef.current)
        typingIntervalRef.current = null
      }
      if (autoPlayTimerRef.current !== null) {
        clearTimeout(autoPlayTimerRef.current)
        autoPlayTimerRef.current = null
      }
      if (navTimerRef.current !== null) {
        clearTimeout(navTimerRef.current)
        navTimerRef.current = null
      }
    }
  }, [demoMode])

  const speakDemoPrompt = useCallback(
    (text, lang) => {
      if (!text) return
      ttsCancelRef.current?.()
      ttsCancelRef.current = speakWithCaption(text, lang, {
        onCaption: (captionText, captionLang) => {
          setSpokenCaption({ text: captionText, lang: captionLang })
        },
        onStart: () => setIsSpeaking(true),
        onEnd: () => setIsSpeaking(false),
      })
    },
    [setIsSpeaking, setSpokenCaption]
  )

  const commitStepThroughRealPipeline = useCallback(
    (scenario, step) => {
      if (step.type === 'noise') {
        const res = handleNoiseOrNoSpeech(
          noiseRetryCountRef.current,
          scenario.language
        )
        noiseRetryCountRef.current = res.nextNoiseRetryCount
        setNoiseRetryCount(res.nextNoiseRetryCount)
        setShowNoisyBadge(res.showNoisyBadge)
        speakDemoPrompt(res.prompt, scenario.language)
        return
      }

      const result = runRealPipelineTurn({
        spokenText: step.transcript,
        isInitialCapture: step.type === 'capture',
        currentListing: currentListingRef.current,
        flowState: flowStateRef.current,
        followUpField: followUpFieldRef.current,
        followUpAttempts: followUpAttemptsRef.current,
        selectedLanguage: selectedLangRef.current,
        conflictField: conflictFieldRef.current,
      })

      noiseRetryCountRef.current = 0
      setNoiseRetryCount(0)
      setShowNoisyBadge(false)
      setReadbackRepeatCount(0)

      currentListingRef.current = result.listing
      flowStateRef.current = result.flowState
      followUpFieldRef.current = result.followUpField
      followUpAttemptsRef.current = result.followUpAttempts
      selectedLangRef.current = result.detectedLang

      setCurrentListing(result.listing)
      setFlowState(result.flowState)
      setFollowUpField(result.followUpField)
      setFollowUpAttempts(result.followUpAttempts)
      setSelectedLanguage(result.detectedLang)
      setIsAutoDetected(Boolean(result.isAutoDetected))
      setIsConfirmed(Boolean(result.isConfirmed))

      if (result.lastEditedField) {
        setLastEditedField(result.lastEditedField)
      }

      if (result.conflict) {
        if (result.conflict.hasConflict) {
          conflictFieldRef.current = result.conflict.conflictField
          setHasConflict(true)
          setConflictField(result.conflict.conflictField)
          setConflictCandidates(result.conflict.candidates)
          setConflictMessage(result.conflict.message)
        } else {
          conflictFieldRef.current = null
          setHasConflict(false)
          setConflictField(null)
          setConflictCandidates([])
          setConflictMessage('')
        }
      }

      if (result.prompt) {
        speakDemoPrompt(result.prompt, result.detectedLang)
      }

      if (result.shouldOpenConfirmCard) {
        autoNavPendingRef.current = true
        if (navTimerRef.current !== null) clearTimeout(navTimerRef.current)
        navTimerRef.current = setTimeout(() => {
          setActiveView(VIEWS.CONFIRM)
        }, 550)
      }
    },
    [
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
      speakDemoPrompt,
    ]
  )

  const runDemoStep = useCallback(
    (scenario, index) => {
      const step = scenario?.steps?.[index]
      if (!step) return

      if (typingIntervalRef.current !== null) {
        clearInterval(typingIntervalRef.current)
        typingIntervalRef.current = null
      }

      if (step.type === 'noise' || !step.transcript) {
        setIsTypingStep(false)
        setDemoTypingPreview('')
        commitStepThroughRealPipeline(scenario, step)
        return
      }

      const words = step.transcript.split(/\s+/)
      let wordIdx = 0
      setIsTypingStep(true)

      typingIntervalRef.current = setInterval(() => {
        wordIdx = Math.min(words.length, wordIdx + 3)
        setDemoTypingPreview(words.slice(0, wordIdx).join(' '))
        if (wordIdx >= words.length) {
          clearInterval(typingIntervalRef.current)
          typingIntervalRef.current = null
          setIsTypingStep(false)
          setDemoTypingPreview('')
          commitStepThroughRealPipeline(scenario, step)
        }
      }, 30)
    },
    [commitStepThroughRealPipeline, setDemoTypingPreview]
  )

  const cancelAllSpeech = useCallback(() => {
    ttsCancelRef.current?.()
    ttsCancelRef.current = null
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel()
      } catch {
        // Ignore synthesis cancel errors during scenario reset/switch.
      }
    }
    setIsSpeaking(false)
  }, [setIsSpeaking])

  const handleSelectScenario = (scenario) => {
    clearRunnerTimers()
    cancelAllSpeech()
    autoNavPendingRef.current = false

    const freshAttempts = createInitialFollowUpAttempts()
    const freshListing = createEmptyListing({
      detected_language: scenario.language,
      photo_url: currentListingRef.current.photo_url,
    })

    selectedLangRef.current = scenario.language
    currentListingRef.current = freshListing
    flowStateRef.current = FLOW_STATES.IDLE
    followUpFieldRef.current = null
    followUpAttemptsRef.current = freshAttempts
    noiseRetryCountRef.current = 0
    conflictFieldRef.current = null

    resetFlow()
    setSelectedLanguage(scenario.language)
    setIsAutoDetected(false)
    setCurrentListing(freshListing)
    setDemoScenarioId(scenario.id)
    setDemoStepIndex(0)

    if (variant === 'compact') {
      setActiveView(VIEWS.RECORD)
    }

    runDemoStep(scenario, 0)
  }

  const activeScenario = getDemoScenario(demoScenarioId)
  const hasMoreSteps =
    activeScenario != null &&
    demoStepIndex >= 0 &&
    demoStepIndex < activeScenario.steps.length - 1

  const handleNextStep = () => {
    if (!activeScenario) return
    if (autoPlayTimerRef.current !== null) {
      clearTimeout(autoPlayTimerRef.current)
      autoPlayTimerRef.current = null
    }
    if (demoStepIndex < activeScenario.steps.length - 1) {
      const nextIdx = demoStepIndex + 1
      setDemoStepIndex(nextIdx)
      runDemoStep(activeScenario, nextIdx)
    } else {
      handleSelectScenario(activeScenario)
    }
  }

  // Auto-play progression with clean timeout cleanup
  useEffect(() => {
    if (!demoMode || !demoAutoPlay || !activeScenario || isTypingStep) {
      return undefined
    }
    if (demoStepIndex < 0 || demoStepIndex >= activeScenario.steps.length - 1) {
      return undefined
    }

    autoPlayTimerRef.current = setTimeout(() => {
      const nextIdx = demoStepIndex + 1
      setDemoStepIndex(nextIdx)
      runDemoStep(activeScenario, nextIdx)
    }, 2500)

    return () => {
      if (autoPlayTimerRef.current !== null) {
        clearTimeout(autoPlayTimerRef.current)
        autoPlayTimerRef.current = null
      }
    }
  }, [
    activeScenario,
    demoAutoPlay,
    demoMode,
    demoStepIndex,
    isTypingStep,
    runDemoStep,
    setDemoStepIndex,
  ])

  const handleResetScenario = () => {
    clearRunnerTimers()
    cancelAllSpeech()
    autoNavPendingRef.current = false
    const freshListing = createEmptyListing({
      detected_language: selectedLanguage,
      photo_url: currentListingRef.current.photo_url,
    })
    currentListingRef.current = freshListing
    flowStateRef.current = FLOW_STATES.IDLE
    followUpFieldRef.current = null
    followUpAttemptsRef.current = createInitialFollowUpAttempts()
    noiseRetryCountRef.current = 0
    conflictFieldRef.current = null
    setCurrentListing(freshListing)
    resetFlow()
    resetDemo()
  }

  if (!demoMode) {
    return null
  }

  if (variant === 'compact') {
    if (!activeScenario) return null
    const currentStep = activeScenario.steps[demoStepIndex]

    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#C85A32]/30 bg-[#F5E6DF]/70 px-3 py-2 text-xs dark:border-[#E06D44]/35 dark:bg-[#3B251D]/65">
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold text-[#C85A32] dark:text-[#E06D44]">
            {activeScenario.title}
          </p>
          <p className="truncate text-[11px] text-[#6E625A] dark:text-[#B8ABA2]">
            Step {demoStepIndex + 1}/{activeScenario.steps.length}:{' '}
            {currentStep?.label}
          </p>
        </div>

        <button
          type="button"
          onClick={handleNextStep}
          disabled={isTypingStep}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[#C85A32] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#A94622] disabled:opacity-60 cursor-pointer dark:bg-[#E06D44] dark:hover:bg-[#C85A32]"
        >
          {hasMoreSteps ? (
            <>
              <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Next Demo Step</span>
            </>
          ) : (
            <>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Replay</span>
            </>
          )}
        </button>
      </div>
    )
  }

  const currentStep = activeScenario?.steps?.[demoStepIndex]

  return (
    <div className="w-full rounded-2xl border border-[#E8DFD5] bg-white p-3 shadow-xs dark:border-[#3A302B] dark:bg-[#231D1A]">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <Sparkles
            className="h-4 w-4 shrink-0 text-[#C85A32] dark:text-[#E06D44]"
            aria-hidden="true"
          />
          <h2 className="truncate text-xs font-bold uppercase tracking-wide text-[#1F1A17] dark:text-[#F5EFEA]">
            Demo Scenarios
          </h2>
        </div>

        <button
          type="button"
          onClick={() => setDemoAutoPlay((prev) => !prev)}
          aria-pressed={demoAutoPlay}
          className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold transition-colors cursor-pointer ${
            demoAutoPlay
              ? 'border-[#C85A32] bg-[#C85A32] text-white dark:border-[#E06D44] dark:bg-[#E06D44]'
              : 'border-[#E8DFD5] bg-[#FAF6F0] text-[#6E625A] hover:bg-[#F5E6DF] dark:border-[#3A302B] dark:bg-[#171311] dark:text-[#B8ABA2] dark:hover:bg-[#3B251D]'
          }`}
        >
          {demoAutoPlay ? (
            <Pause className="h-3 w-3" aria-hidden="true" />
          ) : (
            <Play className="h-3 w-3" aria-hidden="true" />
          )}
          <span>Auto-Play</span>
        </button>
      </div>

      {/* 2 x 2 Scenario Grid */}
      <div className="grid grid-cols-2 gap-2">
        {DEMO_SCENARIOS.map((scenario) => {
          const isSelected = demoScenarioId === scenario.id
          return (
            <button
              key={scenario.id}
              type="button"
              onClick={() => handleSelectScenario(scenario)}
              className={`flex min-h-[56px] min-w-0 flex-col items-start justify-center rounded-xl border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                isSelected
                  ? 'border-[#C85A32] bg-[#F5E6DF] text-[#1F1A17] dark:border-[#E06D44] dark:bg-[#3B251D] dark:text-[#F5EFEA]'
                  : 'border-[#E8DFD5] bg-[#FAF6F0]/80 text-[#1F1A17] hover:bg-[#F5E6DF]/50 dark:border-[#3A302B] dark:bg-[#171311]/80 dark:text-[#F5EFEA] dark:hover:bg-[#3B251D]/40'
              }`}
            >
              <span className="line-clamp-1 w-full text-[11px] font-bold leading-tight">
                {scenario.title}
              </span>
              <span className="mt-0.5 line-clamp-1 w-full text-[10px] text-[#6E625A] dark:text-[#B8ABA2]">
                {scenario.subtitle}
              </span>
            </button>
          )
        })}
      </div>

      {/* Active Scenario Step Controls */}
      {activeScenario && currentStep && (
        <div className="mt-2.5 flex flex-col gap-2 border-t border-[#E8DFD5] pt-2.5 dark:border-[#3A302B]">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="min-w-0 truncate font-semibold text-[#C85A32] dark:text-[#E06D44]">
              Step {demoStepIndex + 1}/{activeScenario.steps.length}:{' '}
              {currentStep.label}
            </span>
            <button
              type="button"
              onClick={handleResetScenario}
              aria-label="Clear demo scenario"
              className="inline-flex min-h-[44px] min-w-[44px] -my-2 -mr-2 shrink-0 items-center justify-center rounded-xl text-[#6E625A] hover:bg-[#FAF6F0] cursor-pointer dark:text-[#B8ABA2] dark:hover:bg-[#171311]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleNextStep}
            disabled={isTypingStep}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#C85A32] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#A94622] disabled:opacity-60 cursor-pointer dark:bg-[#E06D44] dark:hover:bg-[#C85A32]"
          >
            {hasMoreSteps ? (
              <>
                <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Next Demo Step</span>
              </>
            ) : (
              <>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Scenario Complete · Replay</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  )
}
