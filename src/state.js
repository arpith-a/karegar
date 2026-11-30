import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import {
  FLOW_STATES,
  createInitialFollowUpAttempts,
} from './utils/conversationMachine.js'
import {
  buildSellerSummary,
  formatWhatsAppShareText,
} from './utils/shareFormatter.js'

/**
 * Locked data contract for a karegar product listing.
 * Every parser, confirmation card, catalog entry, and WhatsApp share formatter
 * must conform strictly to this schema.
 */
export const EMPTY_LISTING = Object.freeze({
  id: '',
  detected_language: 'hi-IN',
  raw_transcript: '',
  product_name: '',
  category: '',
  material: '',
  craft_technique: '',
  dimensions: '',
  care_instructions: '',
  price_inr: null,
  stock_qty: null,
  dispatch_days: null,
  price_candidates: Object.freeze([]),
  confidence: Object.freeze({
    price_inr: 1.0,
    stock_qty: 1.0,
    dimensions: 1.0,
  }),
  missing_fields: Object.freeze([]),
  seller_summary: '',
  whatsapp_tags: Object.freeze([]),
  whatsapp_share_text: '',
  photo_url: '',
})

/**
 * Returns a fresh, mutable clone of EMPTY_LISTING with optional field overrides.
 *
 * @param {Partial<typeof EMPTY_LISTING>} [overrides]
 * @returns {typeof EMPTY_LISTING}
 */
export function createEmptyListing(overrides = {}) {
  return {
    ...EMPTY_LISTING,
    ...overrides,
    price_candidates: [
      ...(overrides.price_candidates ?? EMPTY_LISTING.price_candidates),
    ],
    confidence: {
      ...EMPTY_LISTING.confidence,
      ...(overrides.confidence ?? {}),
    },
    missing_fields: [
      ...(overrides.missing_fields ?? EMPTY_LISTING.missing_fields),
    ],
    whatsapp_tags: [
      ...(overrides.whatsapp_tags ?? EMPTY_LISTING.whatsapp_tags),
    ],
  }
}

export const VIEWS = Object.freeze({
  RECORD: 'record',
  CONFIRM: 'confirm',
  CATALOG: 'catalog',
})

export const SUPPORTED_LANGUAGES = Object.freeze([
  'hi-IN',
  'ta-IN',
  'kn-IN',
  'bn-IN',
  'en-IN',
])

export const DEFAULT_APP_STATE = Object.freeze({
  activeView: VIEWS.RECORD,
  language: 'hi-IN',
  currentListing: EMPTY_LISTING,
  catalog: Object.freeze([]),
  demoScenarioId: null,
})

/**
 * Returns a fresh, mutable initial application state.
 *
 * @param {Array<typeof EMPTY_LISTING>} [savedCatalog]
 */
export function createInitialAppState(savedCatalog = []) {
  return {
    activeView: VIEWS.RECORD,
    language: 'hi-IN',
    currentListing: createEmptyListing(),
    catalog: Array.isArray(savedCatalog)
      ? savedCatalog.map((item) => createEmptyListing(item))
      : [],
    demoScenarioId: null,
  }
}

const CATALOG_STORAGE_KEY = 'karegar_catalog'
const DARK_MODE_STORAGE_KEY = 'karegar_dark_mode'

function loadSavedCatalog() {
  try {
    const raw = window.localStorage.getItem(CATALOG_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed)
      ? parsed.map((item) => createEmptyListing(item))
      : []
  } catch {
    return []
  }
}

function loadSavedDarkMode() {
  try {
    return window.localStorage.getItem(DARK_MODE_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

const AppStateContext = createContext(null)

/**
 * Provides shared application state for all karegar views and navigation.
 */
export function AppStateProvider({ children }) {
  const [activeView, setActiveView] = useState(VIEWS.RECORD)
  const [darkMode, setDarkMode] = useState(loadSavedDarkMode)
  const [demoMode, setDemoMode] = useState(true)
  const [selectedLanguage, setSelectedLanguage] = useState('hi-IN')
  const [isAutoDetected, setIsAutoDetected] = useState(false)
  const [spokenCaption, setSpokenCaption] = useState({
    text: '',
    lang: 'hi-IN',
  })
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [flowState, setFlowState] = useState(FLOW_STATES.IDLE)
  const [followUpField, setFollowUpField] = useState(null)
  const [followUpAttempts, setFollowUpAttempts] = useState(
    createInitialFollowUpAttempts
  )
  const [lastEditedField, setLastEditedField] = useState(null)
  const [isConfirmed, setIsConfirmed] = useState(false)
  const [noiseRetryCount, setNoiseRetryCount] = useState(0)
  const [showNoisyBadge, setShowNoisyBadge] = useState(false)
  const [readbackRepeatCount, setReadbackRepeatCount] = useState(0)
  const [hasConflict, setHasConflict] = useState(false)
  const [conflictField, setConflictField] = useState(null)
  const [conflictCandidates, setConflictCandidates] = useState([])
  const [conflictMessage, setConflictMessage] = useState('')
  const [demoScenarioId, setDemoScenarioId] = useState(null)
  const [demoStepIndex, setDemoStepIndex] = useState(-1)
  const [demoAutoPlay, setDemoAutoPlay] = useState(false)
  const [demoTypingPreview, setDemoTypingPreview] = useState('')
  const [storageWarning, setStorageWarning] = useState('')
  const [currentListing, setCurrentListing] = useState(() =>
    createEmptyListing()
  )
  const [catalog, setCatalog] = useState(loadSavedCatalog)

  useEffect(() => {
    if (!lastEditedField) return undefined
    const timer = setTimeout(() => {
      setLastEditedField(null)
    }, 2500)
    return () => clearTimeout(timer)
  }, [lastEditedField])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode)
    try {
      window.localStorage.setItem(DARK_MODE_STORAGE_KEY, String(darkMode))
    } catch {
      // Ignore storage write failures in restricted environments.
    }
  }, [darkMode])

  const trySaveCatalogToStorage = useCallback((nextCatalog) => {
    try {
      window.localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(nextCatalog))
      setStorageWarning('')
      return true
    } catch {
      setStorageWarning(
        'Device storage is nearly full. Your item is active now, but older items or photos may need to be removed to save permanently.'
      )
      return false
    }
  }, [])

  useEffect(() => {
    try {
      window.localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(catalog))
    } catch {
      // Handled with user-facing notice in saveListingToCatalog / removeListingFromCatalog.
    }
  }, [catalog])

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => !prev)
  }, [])

  const toggleDemoMode = useCallback(() => {
    setDemoMode((prev) => {
      if (prev) setDemoAutoPlay(false)
      return !prev
    })
  }, [])

  const updateCurrentListing = useCallback((patch) => {
    setCurrentListing((prev) =>
      createEmptyListing({
        ...prev,
        ...patch,
        confidence: {
          ...prev.confidence,
          ...(patch?.confidence ?? {}),
        },
      })
    )
  }, [])

  const resetCurrentListing = useCallback(() => {
    setCurrentListing(createEmptyListing({ detected_language: selectedLanguage }))
  }, [selectedLanguage])

  const resetFlow = useCallback(() => {
    setFlowState(FLOW_STATES.IDLE)
    setFollowUpField(null)
    setFollowUpAttempts(createInitialFollowUpAttempts())
    setLastEditedField(null)
    setIsConfirmed(false)
    setNoiseRetryCount(0)
    setShowNoisyBadge(false)
    setReadbackRepeatCount(0)
    setHasConflict(false)
    setConflictField(null)
    setConflictCandidates([])
    setConflictMessage('')
    setDemoTypingPreview('')
    setSpokenCaption({ text: '', lang: selectedLanguage })
  }, [selectedLanguage])

  const resetDemo = useCallback(() => {
    setDemoScenarioId(null)
    setDemoStepIndex(-1)
    setDemoAutoPlay(false)
    setDemoTypingPreview('')
  }, [])

  const saveListingToCatalog = useCallback((listingToSave) => {
    const base = createEmptyListing(listingToSave)
    const id =
      base.id ||
      `krg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const enriched = createEmptyListing({
      ...base,
      id,
      seller_summary: buildSellerSummary(base, base.detected_language),
      whatsapp_share_text: formatWhatsAppShareText(base),
    })

    setCurrentListing(enriched)
    const next = [
      enriched,
      ...catalog.filter((item) => item.id !== enriched.id),
    ]
    setCatalog(next)
    trySaveCatalogToStorage(next)
    return enriched
  }, [catalog, trySaveCatalogToStorage])

  const removeListingFromCatalog = useCallback((id) => {
    const next = catalog.filter((item) => item.id !== id)
    setCatalog(next)
    trySaveCatalogToStorage(next)
  }, [catalog, trySaveCatalogToStorage])

  const value = useMemo(
    () => ({
      activeView,
      setActiveView,
      darkMode,
      setDarkMode,
      toggleDarkMode,
      demoMode,
      setDemoMode,
      toggleDemoMode,
      selectedLanguage,
      setSelectedLanguage,
      isAutoDetected,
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
      lastEditedField,
      setLastEditedField,
      isConfirmed,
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
      conflictCandidates,
      setConflictCandidates,
      conflictMessage,
      setConflictMessage,
      demoScenarioId,
      setDemoScenarioId,
      demoStepIndex,
      setDemoStepIndex,
      demoAutoPlay,
      setDemoAutoPlay,
      demoTypingPreview,
      setDemoTypingPreview,
      storageWarning,
      setStorageWarning,
      resetDemo,
      resetFlow,
      currentListing,
      setCurrentListing,
      updateCurrentListing,
      resetCurrentListing,
      catalog,
      setCatalog,
      saveListingToCatalog,
      removeListingFromCatalog,
    }),
    [
      activeView,
      darkMode,
      toggleDarkMode,
      demoMode,
      toggleDemoMode,
      selectedLanguage,
      isAutoDetected,
      spokenCaption,
      isSpeaking,
      flowState,
      followUpField,
      followUpAttempts,
      lastEditedField,
      isConfirmed,
      noiseRetryCount,
      showNoisyBadge,
      readbackRepeatCount,
      hasConflict,
      conflictField,
      conflictCandidates,
      conflictMessage,
      demoScenarioId,
      demoStepIndex,
      demoAutoPlay,
      demoTypingPreview,
      storageWarning,
      resetDemo,
      resetFlow,
      currentListing,
      updateCurrentListing,
      resetCurrentListing,
      catalog,
      saveListingToCatalog,
      removeListingFromCatalog,
    ]
  )

  return createElement(AppStateContext.Provider, { value }, children)
}

/**
 * Access shared karegar app state inside AppStateProvider.
 */
export function useAppState() {
  const ctx = useContext(AppStateContext)
  if (!ctx) {
    throw new Error('useAppState must be used within an AppStateProvider')
  }
  return ctx
}
