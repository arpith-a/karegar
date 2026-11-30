import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Download,
  Eye,
  Film,
  Layers,
  Mic,
  Package,
  Pencil,
  Send,
  Share2,
  Sparkles,
  Square,
  Tag,
  Volume2,
  X,
} from 'lucide-react'
import { VIEWS, createEmptyListing, useAppState } from '../state'
import {
  FLOW_STATES,
  getFlowPrompt,
  getNextConversationStep,
} from '../utils/conversationMachine'
import { aiEditListing } from '../utils/aiVoiceEngine'
import { getImplausibleFieldConfirmation } from '../utils/errorHandlers'
import { compressProductImage } from '../utils/imageHelper'
import {
  DESKTOP_PHOTO_SHARE_NOTE,
  buildSellerSummary,
  formatWhatsAppShareText,
  shareListingToWhatsApp,
} from '../utils/shareFormatter'
import {
  buildOndcCatalogPayload,
  downloadOndcJson,
} from '../utils/ondcFormatter'
import {
  createVoiceSession,
  isSpeechRecognitionSupported,
  speakWithCaption,
} from '../utils/speech'
import { applyVoiceEdit, resolveVoiceTurn } from '../utils/voiceCommands'
import DemoRunner from './DemoRunner'
import ReelKitModal from './ReelKitModal'

const SAMPLE_PREVIEW_LISTING = createEmptyListing({
  id: 'sample-preview',
  detected_language: 'hi-IN',
  product_name: 'Handwoven Chanderi Silk Cotton Saree',
  category: 'Handloom & Sarees',
  material: 'Pure Chanderi Silk & Combed Cotton',
  craft_technique: 'Traditional Pit-Loom Zari Border Weave',
  dimensions: '5.5m Saree + 0.8m Unstitched Blouse Piece',
  care_instructions: 'Dry clean first wash; gentle cold hand wash thereafter',
  price_inr: 2450,
  stock_qty: 6,
  dispatch_days: 2,
  seller_summary:
    'Handwoven Chanderi Silk Cotton Saree · ₹2,450 · 6 पीस तैयार · 2 दिन में डिस्पैच',
  whatsapp_tags: ['#Handloom', '#ChanderiSilk', '#VocalForLocal', '#HandmadeInIndia'],
})

const EMERALD_FLASH_CLASS =
  'bg-[#D1FAE5] text-[#065F46] ring-2 ring-[#059669]/60 transition-colors dark:bg-[#059669]/25 dark:text-[#6EE7B7] dark:ring-[#10B981]/60'

const AMBER_HIGHLIGHT_CLASS =
  'border border-[#D97706] bg-[#FEF3C7] text-[#92400E] dark:border-[#F59E0B] dark:bg-[#D97706]/15 dark:text-[#FCD34D]'

const NUMERIC_FIELDS = new Set(['price_inr', 'stock_qty', 'dispatch_days'])

/**
 * Buyer-ready confirmation card view with bilingual summary, inline tap-to-edit,
 * conflict/implausibility guard, voice edits, catalog saving & WhatsApp sharing (Phase 6).
 */
export default function ConfirmCardView() {
  const {
    currentListing,
    setCurrentListing,
    setActiveView,
    selectedLanguage,
    flowState,
    setFlowState,
    followUpField,
    setFollowUpField,
    followUpAttempts,
    setFollowUpAttempts,
    lastEditedField,
    setLastEditedField,
    isConfirmed,
    setIsConfirmed,
    hasConflict,
    setHasConflict,
    conflictField,
    setConflictField,
    conflictCandidates,
    setConflictCandidates,
    conflictMessage,
    setConflictMessage,
    spokenCaption,
    setSpokenCaption,
    setIsSpeaking,
    saveListingToCatalog,
    storageWarning,
    setStorageWarning,
  } = useAppState()

  const [showSamplePreview, setShowSamplePreview] = useState(false)
  const [isEditListening, setIsEditListening] = useState(false)
  const [editInterim, setEditInterim] = useState('')
  const [editDraft, setEditDraft] = useState('')
  const [showInlineVoiceFallback, setShowInlineVoiceFallback] = useState(false)
  const [isCompressingPhoto, setIsCompressingPhoto] = useState(false)
  const [photoError, setPhotoError] = useState('')

  const [editingField, setEditingField] = useState(null)
  const [inlineInputValue, setInlineInputValue] = useState('')
  const [copiedText, setCopiedText] = useState(false)
  const [showOndcPreview, setShowOndcPreview] = useState(false)
  const [copiedOndc, setCopiedOndc] = useState(false)
  const [showReelModal, setShowReelModal] = useState(false)
  const [savedNotice, setSavedNotice] = useState('')
  const [shareNote, setShareNote] = useState('')
  const [blockReason, setBlockReason] = useState('')

  const photoInputRef = useRef(null)
  const voiceSessionRef = useRef(null)
  const ttsCancelRef = useRef(null)
  const copyTimerRef = useRef(null)
  const ondcCopyTimerRef = useRef(null)
  const savedTimerRef = useRef(null)
  const shareNoteTimerRef = useRef(null)
  const mountedRef = useRef(true)
  const currentListingRef = useRef(currentListing)
  const followUpAttemptsRef = useRef(followUpAttempts)
  const selectedLangRef = useRef(selectedLanguage)

  useEffect(() => {
    currentListingRef.current = currentListing
  }, [currentListing])

  useEffect(() => {
    followUpAttemptsRef.current = followUpAttempts
  }, [followUpAttempts])

  useEffect(() => {
    selectedLangRef.current = selectedLanguage
  }, [selectedLanguage])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
      if (ondcCopyTimerRef.current !== null) clearTimeout(ondcCopyTimerRef.current)
      if (savedTimerRef.current !== null) clearTimeout(savedTimerRef.current)
      if (shareNoteTimerRef.current !== null) clearTimeout(shareNoteTimerRef.current)
      voiceSessionRef.current?.cleanup()
      voiceSessionRef.current = null
      ttsCancelRef.current?.()
      ttsCancelRef.current = null
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel()
        } catch {
          // Ignore synthesis cancel errors during unmount.
        }
      }
      setIsSpeaking(false)
    }
  }, [setIsSpeaking])

  const clearConflicts = useCallback(() => {
    setHasConflict(false)
    setConflictField(null)
    setConflictCandidates([])
    setConflictMessage('')
    setBlockReason('')
  }, [setConflictCandidates, setConflictField, setConflictMessage, setHasConflict])

  const speakPrompt = useCallback(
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

  const applyVoiceEditCommand = useCallback(
    async (commandText, activeFlow = FLOW_STATES.AWAITING_EDIT) => {
      const trimmed = commandText?.trim()
      if (!trimmed) return

      let result = null

      if (activeFlow === FLOW_STATES.AWAITING_EDIT) {
        const aiResult = await aiEditListing(
          currentListingRef.current,
          trimmed,
          selectedLangRef.current
        )
        if (!mountedRef.current) return

        if (aiResult && aiResult.intent !== 'unclear') {
          if (aiResult.intent === 'confirm') {
            result = {
              listing: currentListingRef.current,
              flowState: FLOW_STATES.READY_TO_SHARE,
              followUpField: null,
              followUpAttempts: followUpAttemptsRef.current,
              lastEditedField: null,
              prompt:
                aiResult.spoken_confirmation ||
                getFlowPrompt(
                  FLOW_STATES.READY_TO_SHARE,
                  currentListingRef.current,
                  selectedLangRef.current
                ),
              isConfirmed: true,
            }
          } else if (aiResult.intent === 'edit' && aiResult.edited_field) {
            const nextStep = getNextConversationStep(
              aiResult.listing,
              followUpAttemptsRef.current
            )
            result = {
              listing: aiResult.listing,
              flowState: nextStep.flowState,
              followUpField: nextStep.followUpField,
              followUpAttempts: followUpAttemptsRef.current,
              lastEditedField: aiResult.edited_field,
              prompt:
                aiResult.spoken_confirmation ||
                getFlowPrompt(
                  nextStep.flowState,
                  aiResult.listing,
                  selectedLangRef.current,
                  nextStep.followUpField
                ),
              isConfirmed: false,
            }
          }
        }

        if (!result) {
          result = applyVoiceEdit(
            currentListingRef.current,
            trimmed,
            selectedLangRef.current
          )
        }
      } else {
        result = resolveVoiceTurn({
          flowState: activeFlow,
          transcript: trimmed,
          currentListing: currentListingRef.current,
          followUpField,
          followUpAttempts: followUpAttemptsRef.current,
          lang: selectedLangRef.current,
        })
      }

      if (!mountedRef.current) return

      currentListingRef.current = result.listing
      setCurrentListing(result.listing)
      setFlowState(result.flowState)
      setFollowUpField(result.followUpField)
      if (result.followUpAttempts) {
        setFollowUpAttempts(result.followUpAttempts)
      }
      if (result.lastEditedField) {
        setLastEditedField(result.lastEditedField)
        if (!conflictField || result.lastEditedField === conflictField) {
          clearConflicts()
        }
      }
      setIsConfirmed(Boolean(result.isConfirmed))

      if (result.prompt) {
        speakPrompt(result.prompt, selectedLangRef.current)
      }
    },
    [
      clearConflicts,
      conflictField,
      followUpField,
      setCurrentListing,
      setFlowState,
      setFollowUpAttempts,
      setFollowUpField,
      setIsConfirmed,
      setLastEditedField,
      speakPrompt,
    ]
  )

  const handleSpeakToEdit = () => {
    if (isEditListening) {
      voiceSessionRef.current?.stop()
      return
    }

    setFlowState(FLOW_STATES.AWAITING_EDIT)
    const editPrompt = getFlowPrompt(
      FLOW_STATES.AWAITING_EDIT,
      currentListingRef.current,
      selectedLanguage
    )

    if (!isSpeechRecognitionSupported()) {
      setShowInlineVoiceFallback(true)
      speakPrompt(editPrompt, selectedLanguage)
      return
    }

    ttsCancelRef.current?.()
    ttsCancelRef.current = null
    setIsSpeaking(false)

    voiceSessionRef.current?.cleanup()
    let latestFinal = ''

    const session = createVoiceSession({
      lang: selectedLanguage,
      onInterim: (interim) => setEditInterim(interim),
      onFinal: (finalChunk) => {
        latestFinal = finalChunk
      },
      onStatusChange: (status) => {
        if (status === 'listening') {
          setIsEditListening(true)
        } else {
          setIsEditListening(false)
          setEditInterim('')
          if (latestFinal.trim()) {
            const text = latestFinal.trim()
            latestFinal = ''
            applyVoiceEditCommand(text, FLOW_STATES.AWAITING_EDIT)
          }
        }
      },
      onError: () => {
        setShowInlineVoiceFallback(true)
      },
    })

    setSpokenCaption({ text: editPrompt, lang: selectedLanguage })
    voiceSessionRef.current = session
    session.start()
  }

  const handleResolveCandidateTap = (field, value) => {
    if (field === 'price_inr') {
      applyVoiceEditCommand(String(value), FLOW_STATES.DISAMBIGUATE)
      return
    }
    applyVoiceEditCommand(
      field === 'stock_qty' ? `${value} piece` : `${value} din`,
      FLOW_STATES.AWAITING_EDIT
    )
  }

  const handleInlineVoiceFallbackSubmit = (event) => {
    event.preventDefault()
    if (!editDraft.trim()) return
    const cmd = editDraft.trim()
    setEditDraft('')
    applyVoiceEditCommand(
      cmd,
      flowState === FLOW_STATES.DISAMBIGUATE
        ? FLOW_STATES.DISAMBIGUATE
        : FLOW_STATES.AWAITING_EDIT
    )
  }

  const hasListing = Boolean(
    currentListing.product_name?.trim() ||
      currentListing.raw_transcript?.trim() ||
      currentListing.price_inr != null ||
      currentListing.stock_qty != null ||
      currentListing.dispatch_days != null
  )

  const displayListing = hasListing
    ? currentListing
    : showSamplePreview
      ? { ...SAMPLE_PREVIEW_LISTING, photo_url: currentListing.photo_url }
      : null

  const startInlineEdit = (field, rawValue) => {
    if (!hasListing) return
    setEditingField(field)
    setInlineInputValue(rawValue == null ? '' : String(rawValue))
  }

  const cancelInlineEdit = () => {
    setEditingField(null)
    setInlineInputValue('')
  }

  const saveInlineEdit = (field) => {
    if (!hasListing) return
    const trimmed = inlineInputValue.trim()
    let nextValue = trimmed

    if (NUMERIC_FIELDS.has(field)) {
      if (!trimmed) return
      const parsed = Number(trimmed.replace(/,/g, ''))
      if (!Number.isFinite(parsed)) return
      if (field === 'dispatch_days' && parsed < 0) return
      if ((field === 'price_inr' || field === 'stock_qty') && parsed <= 0) return
      nextValue = Math.round(parsed)
    } else if (!trimmed) {
      return
    }

    const updated = createEmptyListing({
      ...currentListing,
      [field]: nextValue,
      price_candidates:
        field === 'price_inr' ? [] : currentListing.price_candidates,
      confidence: {
        ...currentListing.confidence,
        ...(Object.hasOwn(currentListing.confidence, field)
          ? { [field]: 1.0 }
          : {}),
      },
    })

    const missing = []
    if (updated.price_inr == null) missing.push('price_inr')
    if (updated.stock_qty == null) missing.push('stock_qty')
    if (updated.dispatch_days == null) missing.push('dispatch_days')
    updated.missing_fields = missing

    const lang = updated.detected_language || selectedLanguage
    updated.seller_summary = buildSellerSummary(updated, lang)
    updated.whatsapp_share_text = formatWhatsAppShareText(updated)

    currentListingRef.current = updated
    setCurrentListing(updated)
    setLastEditedField(field)

    if (!conflictField || field === conflictField) {
      clearConflicts()
    }

    if (flowState === FLOW_STATES.DISAMBIGUATE) {
      const nextStep = getNextConversationStep(updated, followUpAttempts)
      setFlowState(nextStep.flowState)
      setFollowUpField(nextStep.followUpField)
    }

    cancelInlineEdit()
  }

  const handleInlineKeyDown = (event, field) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      saveInlineEdit(field)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      cancelInlineEdit()
    }
  }

  const isDisambiguating =
    hasListing &&
    (flowState === FLOW_STATES.DISAMBIGUATE ||
      displayListing?.price_candidates?.length > 1)

  const implausiblePrompt = hasListing
    ? getImplausibleFieldConfirmation(displayListing, selectedLanguage)
    : null

  const activeWarning =
    hasListing && (hasConflict || isDisambiguating || implausiblePrompt)
      ? {
          field: conflictField || implausiblePrompt?.field || 'price_inr',
          message:
            conflictMessage ||
            implausiblePrompt?.prompt ||
            getFlowPrompt(
              FLOW_STATES.DISAMBIGUATE,
              displayListing,
              selectedLanguage
            ),
          candidates:
            conflictCandidates.length > 0
              ? conflictCandidates
              : displayListing?.price_candidates || [],
        }
      : null

  const handleCardPhotoChange = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !hasListing) return

    setPhotoError('')
    setIsCompressingPhoto(true)
    try {
      const compressedDataUrl = await compressProductImage(file)
      if (!mountedRef.current) return
      const updated = createEmptyListing({
        ...currentListing,
        photo_url: compressedDataUrl,
      })
      currentListingRef.current = updated
      setCurrentListing(updated)
      setLastEditedField('photo_url')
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

  const handleConfirmAndShare = async () => {
    const source = hasListing ? currentListing : displayListing
    if (!source) return

    if (hasListing && (hasConflict || displayListing?.price_candidates?.length > 1)) {
      const msg =
        activeWarning?.message ||
        'Please resolve the highlighted amber conflict before saving or sharing.'
      setBlockReason(msg)
      speakPrompt(msg, selectedLanguage)
      return
    }

    setBlockReason('')
    setShareNote('')
    const saved = saveListingToCatalog(source)
    setIsConfirmed(true)
    setFlowState(FLOW_STATES.READY_TO_SHARE)

    const result = await shareListingToWhatsApp(saved)
    if (!mountedRef.current) return

    if (result?.method === 'cancelled' || result?.method === 'aborted') {
      setSavedNotice('Saved to Catalog.')
    } else if (result?.method === 'web_share_flyer') {
      setSavedNotice('Saved to Catalog & shared catalog flyer!')
    } else {
      setSavedNotice('Saved to Catalog & opening WhatsApp share…')
      if (saved.photo_url) {
        setShareNote(DESKTOP_PHOTO_SHARE_NOTE)
        if (shareNoteTimerRef.current !== null) clearTimeout(shareNoteTimerRef.current)
        shareNoteTimerRef.current = setTimeout(() => setShareNote(''), 5500)
      }
    }

    if (savedTimerRef.current !== null) clearTimeout(savedTimerRef.current)
    savedTimerRef.current = setTimeout(() => setSavedNotice(''), 2500)
  }

  const copyTextToClipboard = async (text) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
      } else {
        const ta = document.createElement('textarea')
        ta.value = text
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
      }
      return true
    } catch {
      return false
    }
  }

  const handleCopyShareText = async () => {
    if (!displayListing) return
    const ok = await copyTextToClipboard(formatWhatsAppShareText(displayListing))
    if (ok) {
      setCopiedText(true)
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => setCopiedText(false), 2000)
    }
  }

  const handleCopyOndcJson = async () => {
    if (!displayListing) return
    const json = JSON.stringify(buildOndcCatalogPayload(displayListing), null, 2)
    const ok = await copyTextToClipboard(json)
    if (ok) {
      setCopiedOndc(true)
      if (ondcCopyTimerRef.current !== null) clearTimeout(ondcCopyTimerRef.current)
      ondcCopyTimerRef.current = setTimeout(() => setCopiedOndc(false), 2000)
    }
  }

  if (!displayListing) {
    return (
      <section className="flex min-h-full flex-col items-center justify-center py-6">
        <div className="w-full rounded-2xl border border-[#E8DFD5] bg-white p-6 text-center shadow-xs dark:border-[#3A302B] dark:bg-[#231D1A]">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F5E6DF] text-[#C85A32] dark:bg-[#3B251D] dark:text-[#E06D44]">
            <Sparkles className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-bold text-[#1F1A17] dark:text-[#F5EFEA]">
            No product card yet
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#6E625A] dark:text-[#B8ABA2]">
            Record a short voice description of your craft item to generate a
            buyer-ready catalog card.
          </p>

          <div className="mt-5 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => setActiveView(VIEWS.RECORD)}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#C85A32] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#A94622] cursor-pointer dark:bg-[#E06D44] dark:hover:bg-[#C85A32]"
            >
              <Mic className="h-4.5 w-4.5" aria-hidden="true" />
              <span>Go to Record</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSamplePreview(true)}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#E8DFD5] bg-[#FAF6F0] px-4 py-2.5 text-sm font-medium text-[#1F1A17] transition-colors hover:bg-[#F5E6DF]/60 cursor-pointer dark:border-[#3A302B] dark:bg-[#171311] dark:text-[#F5EFEA] dark:hover:bg-[#3B251D]/50"
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
              <span>Preview Card Layout</span>
            </button>
          </div>
        </div>
      </section>
    )
  }

  const isAmberField = (field) => {
    if (!hasListing) return false
    if (hasConflict && conflictField === field) return true
    if (field === 'price_inr') {
      return (
        isDisambiguating ||
        (displayListing.confidence?.price_inr ?? 1) < 0.8 ||
        displayListing.missing_fields?.includes('price_inr') ||
        displayListing.price_inr == null
      )
    }
    if (field === 'stock_qty') {
      return (
        (displayListing.confidence?.stock_qty ?? 1) < 0.8 ||
        displayListing.missing_fields?.includes('stock_qty') ||
        displayListing.stock_qty == null
      )
    }
    if (field === 'dispatch_days') {
      return (
        displayListing.missing_fields?.includes('dispatch_days') ||
        displayListing.dispatch_days == null
      )
    }
    if (field === 'dimensions') {
      return (displayListing.confidence?.dimensions ?? 1) < 0.8
    }
    return false
  }

  const bilingualSummary =
    displayListing.seller_summary ||
    buildSellerSummary(
      displayListing,
      displayListing.detected_language || selectedLanguage
    )

  const detailBullets = [
    { key: 'material', label: 'Material', value: displayListing.material },
    {
      key: 'craft_technique',
      label: 'Craft Technique',
      value: displayListing.craft_technique,
    },
    { key: 'dimensions', label: 'Dimensions', value: displayListing.dimensions },
    {
      key: 'care_instructions',
      label: 'Care Instructions',
      value: displayListing.care_instructions,
    },
  ]

  const renderInlineEditor = (field, label) => (
    <div className="mt-1.5 flex items-center gap-1.5">
      <input
        type={NUMERIC_FIELDS.has(field) ? 'number' : 'text'}
        inputMode={NUMERIC_FIELDS.has(field) ? 'numeric' : 'text'}
        autoFocus
        aria-label={`Edit ${label}`}
        value={inlineInputValue}
        onChange={(e) => setInlineInputValue(e.target.value)}
        onKeyDown={(e) => handleInlineKeyDown(e, field)}
        className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[#C85A32] bg-white px-2.5 py-1.5 text-sm font-medium text-[#1F1A17] focus:outline-none dark:border-[#E06D44] dark:bg-[#171311] dark:text-[#F5EFEA]"
      />
      <button
        type="button"
        onClick={() => saveInlineEdit(field)}
        aria-label={`Save ${label}`}
        className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-[#059669] text-white hover:bg-[#047857] cursor-pointer"
      >
        <Check className="h-4 w-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={cancelInlineEdit}
        aria-label={`Cancel editing ${label}`}
        className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-[#E8DFD5] bg-[#FAF6F0] text-[#6E625A] cursor-pointer dark:border-[#3A302B] dark:bg-[#171311] dark:text-[#B8ABA2]"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  )

  const metricTileClass = (field) => {
    if (lastEditedField === field) return EMERALD_FLASH_CLASS
    if (isAmberField(field)) return AMBER_HIGHLIGHT_CLASS
    return ''
  }

  return (
    <section className="flex flex-col gap-4">
      <DemoRunner variant="compact" />
      {!hasListing && showSamplePreview && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#D97706] bg-[#FEF3C7] px-3 py-2 text-xs font-medium text-[#92400E] dark:border-[#F59E0B] dark:bg-[#D97706]/15 dark:text-[#FCD34D]">
          <span>Sample layout preview</span>
          <button
            type="button"
            onClick={() => setShowSamplePreview(false)}
            className="min-h-[44px] px-2 font-semibold underline cursor-pointer"
          >
            Hide
          </button>
        </div>
      )}

      {savedNotice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#059669] bg-[#D1FAE5] px-3.5 py-2 text-xs font-semibold text-[#065F46] dark:border-[#10B981] dark:bg-[#059669]/20 dark:text-[#6EE7B7]"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{savedNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setShowReelModal(true)}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-lg bg-[#059669] px-2.5 text-xs font-bold text-white cursor-pointer hover:bg-[#047857]"
          >
            <Film className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Create Reel</span>
          </button>
        </div>
      )}

      {shareNote && (
        <div
          role="status"
          className="flex items-start justify-between gap-2 rounded-xl border border-[#E8DFD5] bg-[#FAF6F0] px-3 py-2.5 text-xs font-medium text-[#6E625A] dark:border-[#3A302B] dark:bg-[#231D1A] dark:text-[#B8ABA2]"
        >
          <span>{shareNote}</span>
          <button
            type="button"
            onClick={() => setShareNote('')}
            aria-label="Dismiss share note"
            className="inline-flex min-h-[44px] min-w-[44px] -my-2 -mr-2 shrink-0 items-center justify-center rounded-xl cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {storageWarning && (
        <div
          role="alert"
          className="flex items-start justify-between gap-2 rounded-xl border border-[#D97706] bg-[#FEF3C7] px-3 py-2.5 text-xs font-medium text-[#92400E] dark:border-[#F59E0B] dark:bg-[#D97706]/15 dark:text-[#FCD34D]"
        >
          <span>{storageWarning}</span>
          <button
            type="button"
            onClick={() => setStorageWarning('')}
            aria-label="Dismiss storage warning"
            className="inline-flex min-h-[44px] min-w-[44px] -my-2 -mr-2 shrink-0 items-center justify-center rounded-xl cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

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

      {/* Spoken Caption / Edit Listener Status */}
      {(isEditListening || (isConfirmed && spokenCaption.text)) && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#C85A32]/30 bg-[#F5E6DF]/75 px-3.5 py-2.5 text-xs dark:border-[#E06D44]/35 dark:bg-[#3B251D]/70">
          <Volume2
            className="mt-0.5 h-4 w-4 shrink-0 text-[#C85A32] dark:text-[#E06D44]"
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-[#C85A32] dark:text-[#E06D44]">
              {isEditListening ? 'Listening for edit…' : 'karegar says:'}
            </p>
            <p className="mt-0.5 text-sm text-[#1F1A17] dark:text-[#F5EFEA]">
              {isEditListening
                ? editInterim || 'Say e.g. "Price 4,500 karo" or "Stock 5 karo"'
                : spokenCaption.text}
            </p>
          </div>
        </div>
      )}

      {/* Amber Conflict / Implausible / Disambiguate Warning Callout */}
      {activeWarning && (
        <div
          role="alert"
          className="rounded-2xl border border-[#D97706] bg-[#FEF3C7] p-3.5 text-[#92400E] dark:border-[#F59E0B] dark:bg-[#D97706]/15 dark:text-[#FCD34D]"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold uppercase tracking-wide">
                {hasConflict ? 'Conflicting Value — Please Confirm' : 'Needs Confirmation'}
              </p>
              <p className="mt-0.5 text-sm font-semibold">
                {activeWarning.message}
              </p>
              {activeWarning.candidates.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {activeWarning.candidates.map((cand) => (
                    <button
                      key={cand}
                      type="button"
                      onClick={() =>
                        handleResolveCandidateTap(activeWarning.field, cand)
                      }
                      className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[#D97706] bg-white px-3.5 text-xs font-bold text-[#92400E] transition-colors hover:bg-[#FEF3C7] cursor-pointer dark:border-[#F59E0B] dark:bg-[#231D1A] dark:text-[#FCD34D]"
                    >
                      {activeWarning.field === 'price_inr'
                        ? `₹${cand.toLocaleString('en-IN')}`
                        : activeWarning.field === 'stock_qty'
                          ? `${cand} pcs`
                          : `${cand} days`}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Buyer-Ready Product Card */}
      <article className="overflow-hidden rounded-2xl border border-[#E8DFD5] bg-white shadow-sm dark:border-[#3A302B] dark:bg-[#231D1A]">
        <div className="flex items-start gap-3.5 border-b border-[#E8DFD5] p-4 dark:border-[#3A302B]">
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleCardPhotoChange}
            className="hidden"
          />

          <button
            type="button"
            disabled={!hasListing || isCompressingPhoto}
            onClick={() => photoInputRef.current?.click()}
            aria-label={
              displayListing.photo_url
                ? 'Replace product photo'
                : 'Add product photo'
            }
            className={`group relative h-20 w-20 shrink-0 overflow-hidden rounded-xl transition-all cursor-pointer disabled:cursor-default ${
              lastEditedField === 'photo_url' ? EMERALD_FLASH_CLASS : ''
            }`}
          >
            {displayListing.photo_url ? (
              <>
                <img
                  src={displayListing.photo_url}
                  alt={displayListing.product_name || 'Product photo'}
                  className="h-full w-full rounded-xl border border-[#E8DFD5] object-cover dark:border-[#3A302B]"
                />
                {hasListing && (
                  <span className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-black/55 py-0.5 text-[10px] font-semibold text-white">
                    <Camera className="h-2.5 w-2.5" aria-hidden="true" />
                    <span>{isCompressingPhoto ? '...' : 'Edit'}</span>
                  </span>
                )}
              </>
            ) : (
              <span className="flex h-full w-full flex-col items-center justify-center rounded-xl border border-dashed border-[#E8DFD5] bg-[#FAF6F0] text-[#6E625A] transition-colors group-hover:border-[#C85A32] group-hover:text-[#C85A32] dark:border-[#3A302B] dark:bg-[#171311] dark:text-[#B8ABA2] dark:group-hover:border-[#E06D44] dark:group-hover:text-[#E06D44]">
                <Camera className="h-5 w-5" aria-hidden="true" />
                <span className="mt-1 text-[10px] font-semibold">
                  {isCompressingPhoto
                    ? 'Saving...'
                    : hasListing
                      ? 'Add photo'
                      : 'No photo'}
                </span>
              </span>
            )}
          </button>

          <div
            className={`min-w-0 flex-1 rounded-xl p-1 ${
              lastEditedField === 'product_name' ? EMERALD_FLASH_CLASS : ''
            }`}
          >
            {displayListing.category && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#F5E6DF] px-2.5 py-0.5 text-[11px] font-semibold text-[#C85A32] dark:bg-[#3B251D] dark:text-[#E06D44]">
                <Layers className="h-3 w-3" aria-hidden="true" />
                <span className="truncate">{displayListing.category}</span>
              </span>
            )}

            {editingField === 'product_name' ? (
              renderInlineEditor('product_name', 'Product Title')
            ) : (
              <button
                type="button"
                disabled={!hasListing}
                onClick={() =>
                  startInlineEdit('product_name', displayListing.product_name)
                }
                className="group mt-1.5 flex min-h-[44px] w-full items-center justify-between gap-2 text-left cursor-pointer disabled:cursor-default"
              >
                <h1 className="text-base font-bold leading-snug text-[#1F1A17] dark:text-[#F5EFEA]">
                  {displayListing.product_name || 'Untitled Artisan Product'}
                </h1>
                {hasListing && (
                  <Pencil
                    className="mt-1 h-3.5 w-3.5 shrink-0 text-[#6E625A] opacity-60 group-hover:opacity-100 dark:text-[#B8ABA2]"
                    aria-hidden="true"
                  />
                )}
              </button>
            )}
          </div>
        </div>

        {/* Price, Stock & Dispatch Strip */}
        <div className="grid grid-cols-3 divide-x divide-[#E8DFD5] border-b border-[#E8DFD5] bg-[#FAF6F0]/60 text-center dark:divide-[#3A302B] dark:border-[#3A302B] dark:bg-[#171311]/50">
          {[
            {
              key: 'price_inr',
              label: 'Price',
              icon: null,
              display:
                displayListing.price_inr != null
                  ? `₹${displayListing.price_inr.toLocaleString('en-IN')}`
                  : 'Tap to add',
            },
            {
              key: 'stock_qty',
              label: 'Stock',
              icon: Package,
              display:
                displayListing.stock_qty != null
                  ? `${displayListing.stock_qty} pcs`
                  : 'Tap to add',
            },
            {
              key: 'dispatch_days',
              label: 'Dispatch',
              icon: Clock,
              display:
                displayListing.dispatch_days != null
                  ? displayListing.dispatch_days === 0
                    ? 'Same day'
                    : `${displayListing.dispatch_days} days`
                  : 'Tap to add',
            },
          ].map((tile) => {
            const TileIcon = tile.icon
            const amber = isAmberField(tile.key)
            return (
              <div
                key={tile.key}
                className={`p-2 transition-colors ${metricTileClass(tile.key)}`}
              >
                <button
                  type="button"
                  disabled={!hasListing}
                  onClick={() =>
                    startInlineEdit(tile.key, displayListing[tile.key])
                  }
                  className="flex min-h-[48px] w-full flex-col items-center justify-center rounded-lg px-1 py-1 cursor-pointer disabled:cursor-default"
                >
                  <span className="flex items-center justify-center gap-1 text-[11px] font-medium opacity-80">
                    {TileIcon && (
                      <TileIcon className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>{tile.label}</span>
                  </span>
                  <span
                    className={`mt-0.5 block text-sm font-bold ${
                      tile.key === 'price_inr' &&
                      !amber &&
                      lastEditedField !== 'price_inr'
                        ? 'text-[#C85A32] dark:text-[#E06D44]'
                        : ''
                    }`}
                  >
                    {tile.display}
                  </span>
                  {amber && (
                    <span className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-semibold underline">
                      <Pencil className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>Tap to edit</span>
                    </span>
                  )}
                </button>
              </div>
            )
          })}
        </div>

        {/* Full-width inline editor for Price / Stock / Dispatch (prevents 360px squeeze) */}
        {NUMERIC_FIELDS.has(editingField) && (
          <div className="border-b border-[#E8DFD5] bg-[#FAF6F0] px-4 py-3 dark:border-[#3A302B] dark:bg-[#171311]">
            <span className="block text-xs font-semibold text-[#6E625A] dark:text-[#B8ABA2]">
              {editingField === 'price_inr'
                ? 'Edit Price (₹)'
                : editingField === 'stock_qty'
                  ? 'Edit Stock Quantity (pieces)'
                  : 'Edit Dispatch Time (days)'}
            </span>
            {renderInlineEditor(
              editingField,
              editingField === 'price_inr'
                ? 'Price'
                : editingField === 'stock_qty'
                  ? 'Stock'
                  : 'Dispatch'
            )}
          </div>
        )}

        {/* Craft Details Bullet List */}
        <div className="p-4">
          <h2 className="mb-2.5 text-xs font-semibold tracking-wide uppercase text-[#6E625A] dark:text-[#B8ABA2]">
            Product Specifications
          </h2>
          <ul className="space-y-2 text-sm">
            {detailBullets.map((item) => {
              const amber = isAmberField(item.key)
              const isFlashing = lastEditedField === item.key
              return (
                <li
                  key={item.key}
                  className={`rounded-xl px-2 py-1 transition-colors ${
                    isFlashing
                      ? EMERALD_FLASH_CLASS
                      : amber
                        ? AMBER_HIGHLIGHT_CLASS
                        : ''
                  }`}
                >
                  {editingField === item.key ? (
                    <div>
                      <span className="text-xs font-semibold">{item.label}</span>
                      {renderInlineEditor(item.key, item.label)}
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!hasListing}
                      onClick={() => startInlineEdit(item.key, item.value)}
                      className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left cursor-pointer disabled:cursor-default"
                    >
                      <span className="flex min-w-0 items-start gap-2">
                        <span
                          aria-hidden="true"
                          className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#C85A32] dark:bg-[#E06D44]"
                        />
                        <span className="min-w-0 break-words leading-snug">
                          <strong className="font-semibold">{item.label}:</strong>{' '}
                          <span className="opacity-85">
                            {item.value || 'Not specified'}
                          </span>
                        </span>
                      </span>

                      {hasListing && (
                        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold opacity-75">
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          {amber && <span>Tap to edit</span>}
                        </span>
                      )}
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </div>

        {/* WhatsApp / ONDC Tags Strip */}
        {displayListing.whatsapp_tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 border-t border-[#E8DFD5] px-4 py-3 dark:border-[#3A302B]">
            {displayListing.whatsapp_tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 rounded-full border border-[#E8DFD5] bg-[#FAF6F0] px-2.5 py-1 text-xs font-medium text-[#6E625A] dark:border-[#3A302B] dark:bg-[#171311] dark:text-[#B8ABA2]"
              >
                <Tag
                  className="h-3 w-3 text-[#C85A32] dark:text-[#E06D44]"
                  aria-hidden="true"
                />
                <span>{tag}</span>
              </span>
            ))}
          </div>
        )}

        {/* Distinct Bilingual Seller Summary Banner */}
        <div className="border-t border-[#059669]/30 bg-[#D1FAE5]/70 px-4 py-3 text-sm dark:border-[#10B981]/30 dark:bg-[#059669]/15">
          <div className="flex items-start gap-2">
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-[#059669] dark:text-[#6EE7B7]"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-[#065F46] dark:text-[#6EE7B7]">
                Bilingual Seller Summary (
                {displayListing.detected_language || selectedLanguage})
              </span>
              <p className="mt-0.5 text-sm font-medium leading-snug text-[#065F46] dark:text-[#F5EFEA]">
                {bilingualSummary}
              </p>
            </div>
          </div>
        </div>
      </article>

      {blockReason && (
        <p className="rounded-xl border border-[#D97706] bg-[#FEF3C7] px-3 py-2 text-xs font-semibold text-[#92400E] dark:border-[#F59E0B] dark:bg-[#D97706]/15 dark:text-[#FCD34D]">
          {blockReason}
        </p>
      )}

      {/* Inline typed voice-command fallback */}
      {showInlineVoiceFallback && (
        <form
          onSubmit={handleInlineVoiceFallbackSubmit}
          className="flex items-center gap-2 rounded-2xl border border-[#E8DFD5] bg-white p-2.5 dark:border-[#3A302B] dark:bg-[#231D1A]"
        >
          <input
            type="text"
            value={editDraft}
            onChange={(e) => setEditDraft(e.target.value)}
            placeholder='e.g. "Price 4500 karo" or "Stock 5 karo"'
            className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[#E8DFD5] bg-[#FAF6F0] px-3 py-2 text-sm text-[#1F1A17] focus:border-[#C85A32] focus:outline-none dark:border-[#3A302B] dark:bg-[#171311] dark:text-[#F5EFEA]"
          />
          <button
            type="submit"
            disabled={!editDraft.trim()}
            aria-label="Apply edit"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl bg-[#C85A32] text-white disabled:opacity-50 cursor-pointer dark:bg-[#E06D44]"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>
      )}

      {/* Footer Actions */}
      <div className="flex flex-col gap-2.5">
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleSpeakToEdit}
            className={`inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
              isEditListening
                ? 'border-[#C85A32] bg-[#F5E6DF] text-[#C85A32] dark:border-[#E06D44] dark:bg-[#3B251D] dark:text-[#E06D44]'
                : 'border-[#E8DFD5] bg-white text-[#1F1A17] hover:bg-[#F5E6DF]/50 dark:border-[#3A302B] dark:bg-[#231D1A] dark:text-[#F5EFEA] dark:hover:bg-[#3B251D]/50'
            }`}
          >
            {isEditListening ? (
              <>
                <Square className="h-4 w-4 shrink-0 fill-current" aria-hidden="true" />
                <span className="truncate">Stop</span>
              </>
            ) : (
              <>
                <Mic
                  className="h-4 w-4 shrink-0 text-[#C85A32] dark:text-[#E06D44]"
                  aria-hidden="true"
                />
                <span className="truncate">Speak to Edit</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowReelModal(true)}
            className="inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-xl border border-[#C85A32]/35 bg-[#F5E6DF]/70 px-3 py-2.5 text-sm font-semibold text-[#C85A32] transition-colors hover:bg-[#F5E6DF] cursor-pointer dark:border-[#E06D44]/40 dark:bg-[#3B251D]/70 dark:text-[#E06D44] dark:hover:bg-[#3B251D]"
          >
            <Film className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">Create Reel</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleCopyShareText}
            className="inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-xl border border-[#E8DFD5] bg-white px-3 py-2.5 text-sm font-semibold text-[#1F1A17] transition-colors hover:bg-[#FAF6F0] cursor-pointer dark:border-[#3A302B] dark:bg-[#231D1A] dark:text-[#F5EFEA] dark:hover:bg-[#171311]"
          >
            {copiedText ? (
              <>
                <Check
                  className="h-4 w-4 shrink-0 text-[#059669] dark:text-[#6EE7B7]"
                  aria-hidden="true"
                />
                <span className="truncate text-[#059669] dark:text-[#6EE7B7]">
                  Copied!
                </span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">Copy Text</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowOndcPreview((prev) => !prev)}
            aria-expanded={showOndcPreview}
            className={`inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
              showOndcPreview
                ? 'border-[#C85A32] bg-[#F5E6DF] text-[#C85A32] dark:border-[#E06D44] dark:bg-[#3B251D] dark:text-[#E06D44]'
                : 'border-[#E8DFD5] bg-white text-[#1F1A17] hover:bg-[#FAF6F0] dark:border-[#3A302B] dark:bg-[#231D1A] dark:text-[#F5EFEA] dark:hover:bg-[#171311]'
            }`}
          >
            <Code2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">ONDC JSON</span>
          </button>
        </div>

        {showOndcPreview && (
          <div className="overflow-hidden rounded-2xl border border-[#E8DFD5] bg-white dark:border-[#3A302B] dark:bg-[#231D1A]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8DFD5] px-3 py-2 dark:border-[#3A302B]">
              <span className="text-xs font-bold uppercase tracking-wide text-[#6E625A] dark:text-[#B8ABA2]">
                ONDC Retail Item Payload
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyOndcJson}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[#E8DFD5] bg-[#FAF6F0] px-2.5 text-xs font-semibold text-[#1F1A17] hover:bg-[#F5E6DF] cursor-pointer dark:border-[#3A302B] dark:bg-[#171311] dark:text-[#F5EFEA] dark:hover:bg-[#3B251D]"
                >
                  {copiedOndc ? (
                    <>
                      <Check
                        className="h-3.5 w-3.5 text-[#059669] dark:text-[#6EE7B7]"
                        aria-hidden="true"
                      />
                      <span className="text-[#059669] dark:text-[#6EE7B7]">
                        Copied!
                      </span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => downloadOndcJson(displayListing)}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-[#C85A32] px-2.5 text-xs font-semibold text-white hover:bg-[#A94622] cursor-pointer dark:bg-[#E06D44] dark:hover:bg-[#C85A32]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download</span>
                </button>
              </div>
            </div>
            <pre className="max-h-60 overflow-x-auto overflow-y-auto bg-[#FAF6F0] p-3 text-[11px] leading-relaxed text-[#1F1A17] dark:bg-[#171311] dark:text-[#F5EFEA]">
              {JSON.stringify(buildOndcCatalogPayload(displayListing), null, 2)}
            </pre>
          </div>
        )}

        <button
          type="button"
          onClick={handleConfirmAndShare}
          className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors cursor-pointer ${
            hasListing && (hasConflict || displayListing?.price_candidates?.length > 1)
              ? 'bg-[#D97706] hover:bg-[#B45309]'
              : 'bg-[#C85A32] hover:bg-[#A94622] dark:bg-[#E06D44] dark:hover:bg-[#C85A32]'
          }`}
        >
          <Share2 className="h-4 w-4" aria-hidden="true" />
          <span>Confirm &amp; Share to WhatsApp</span>
        </button>
      </div>

      <ReelKitModal
        listing={displayListing}
        isOpen={showReelModal}
        onClose={() => setShowReelModal(false)}
      />
    </section>
  )
}
