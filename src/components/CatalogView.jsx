import { useEffect, useRef, useState } from 'react'
import {
  Clock,
  Film,
  Image as ImageIcon,
  Mic,
  Package,
  Pencil,
  Share2,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react'
import { VIEWS, createEmptyListing, useAppState } from '../state'
import {
  FLOW_STATES,
  createInitialFollowUpAttempts,
  getNextConversationStep,
} from '../utils/conversationMachine'
import {
  DESKTOP_PHOTO_SHARE_NOTE,
  shareListingToWhatsApp,
} from '../utils/shareFormatter'
import ReelKitModal from './ReelKitModal'

/**
 * Saved artisan catalog view backed by localStorage state (Phase 5).
 */
export default function CatalogView() {
  const {
    catalog,
    setActiveView,
    setCurrentListing,
    setSelectedLanguage,
    setFlowState,
    setFollowUpField,
    setFollowUpAttempts,
    setIsConfirmed,
    removeListingFromCatalog,
    storageWarning,
    setStorageWarning,
  } = useAppState()

  const [shareNote, setShareNote] = useState('')
  const [reelListing, setReelListing] = useState(null)
  const shareNoteTimerRef = useRef(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (shareNoteTimerRef.current !== null) {
        clearTimeout(shareNoteTimerRef.current)
      }
    }
  }, [])

  const handleShareWhatsApp = async (item) => {
    setShareNote('')
    const result = await shareListingToWhatsApp(item)
    if (!mountedRef.current) return
    if (result?.method === 'wa_me_text' && item?.photo_url) {
      setShareNote(DESKTOP_PHOTO_SHARE_NOTE)
      if (shareNoteTimerRef.current !== null) {
        clearTimeout(shareNoteTimerRef.current)
      }
      shareNoteTimerRef.current = setTimeout(() => setShareNote(''), 5500)
    }
  }

  const handleViewOrEdit = (item) => {
    const loaded = createEmptyListing(item)
    const nextStep = getNextConversationStep(
      loaded,
      createInitialFollowUpAttempts()
    )
    setCurrentListing(loaded)
    setSelectedLanguage(loaded.detected_language || 'hi-IN')
    setFlowState(
      nextStep.flowState === FLOW_STATES.DISAMBIGUATE
        ? FLOW_STATES.DISAMBIGUATE
        : FLOW_STATES.READ_BACK
    )
    setFollowUpField(nextStep.followUpField)
    setFollowUpAttempts(createInitialFollowUpAttempts())
    setIsConfirmed(true)
    setActiveView(VIEWS.CONFIRM)
  }

  if (catalog.length === 0) {
    return (
      <section className="flex min-h-full flex-col items-center justify-center py-6">
        <div className="w-full rounded-2xl border border-[#E8DFD5] bg-white p-6 text-center shadow-xs dark:border-[#3A302B] dark:bg-[#231D1A]">
          <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#F5E6DF] text-[#C85A32] dark:bg-[#3B251D] dark:text-[#E06D44]">
            <ShoppingBag className="h-8 w-8" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-bold text-[#1F1A17] dark:text-[#F5EFEA]">
            No products listed yet
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-[#6E625A] dark:text-[#B8ABA2]">
            Your confirmed products will appear here for one-tap sharing on
            WhatsApp and ONDC.
          </p>

          <button
            type="button"
            onClick={() => setActiveView(VIEWS.RECORD)}
            className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#C85A32] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#A94622] cursor-pointer dark:bg-[#E06D44] dark:hover:bg-[#C85A32]"
          >
            <Mic className="h-4.5 w-4.5" aria-hidden="true" />
            <span>Record Your First Product</span>
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className="flex flex-col gap-3">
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

      {shareNote && (
        <div
          role="status"
          className="flex items-start justify-between gap-2 rounded-xl border border-[#E8DFD5] bg-white px-3 py-2.5 text-xs font-medium text-[#6E625A] dark:border-[#3A302B] dark:bg-[#231D1A] dark:text-[#B8ABA2]"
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

      <div className="flex items-center justify-between">
        <h1 className="text-base font-bold text-[#1F1A17] dark:text-[#F5EFEA]">
          Saved Catalog
        </h1>
        <span className="rounded-full bg-[#F5E6DF] px-2.5 py-0.5 text-xs font-semibold text-[#C85A32] dark:bg-[#3B251D] dark:text-[#E06D44]">
          {catalog.length} {catalog.length === 1 ? 'item' : 'items'}
        </span>
      </div>

      <ul className="space-y-3">
        {catalog.map((item, idx) => (
          <li
            key={item.id || `catalog-item-${idx}`}
            className="flex flex-col gap-3 rounded-2xl border border-[#E8DFD5] bg-white p-3.5 shadow-xs dark:border-[#3A302B] dark:bg-[#231D1A]"
          >
            <div className="flex items-start gap-3">
              {item.photo_url ? (
                <img
                  src={item.photo_url}
                  alt={item.product_name || 'Product thumbnail'}
                  className="h-14 w-14 shrink-0 rounded-xl border border-[#E8DFD5] object-cover dark:border-[#3A302B]"
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#FAF6F0] text-[#6E625A] dark:bg-[#171311] dark:text-[#B8ABA2]">
                  <ImageIcon className="h-5 w-5" aria-hidden="true" />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <h2 className="truncate text-sm font-bold text-[#1F1A17] dark:text-[#F5EFEA]">
                  {item.product_name || 'Untitled Craft Item'}
                </h2>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-bold text-[#C85A32] dark:text-[#E06D44]">
                    {item.price_inr != null
                      ? `₹${Number(item.price_inr).toLocaleString('en-IN')}`
                      : 'Price TBD'}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#D1FAE5] px-2 py-0.5 text-[11px] font-semibold text-[#065F46] dark:bg-[#059669]/20 dark:text-[#6EE7B7]">
                    <Package className="h-3 w-3" aria-hidden="true" />
                    <span>
                      {item.stock_qty != null
                        ? `${item.stock_qty} in stock`
                        : 'Stock TBD'}
                    </span>
                  </span>
                  {item.dispatch_days != null && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF6F0] px-2 py-0.5 text-[11px] font-medium text-[#6E625A] dark:bg-[#171311] dark:text-[#B8ABA2]">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      <span>
                        {item.dispatch_days === 0
                          ? 'Same day'
                          : `${item.dispatch_days}d dispatch`}
                      </span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 border-t border-[#E8DFD5] pt-2.5 dark:border-[#3A302B]">
              <button
                type="button"
                onClick={() => handleShareWhatsApp(item)}
                className="inline-flex min-h-[44px] min-w-0 flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl bg-[#C85A32] px-2 text-xs font-semibold text-white transition-colors hover:bg-[#A94622] cursor-pointer dark:bg-[#E06D44] dark:hover:bg-[#C85A32]"
              >
                <Share2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>WhatsApp</span>
              </button>

              <button
                type="button"
                onClick={() => setReelListing(item)}
                className="inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-[#C85A32]/30 bg-[#F5E6DF]/70 px-2.5 text-xs font-semibold text-[#C85A32] transition-colors hover:bg-[#F5E6DF] cursor-pointer dark:border-[#E06D44]/35 dark:bg-[#3B251D]/70 dark:text-[#E06D44] dark:hover:bg-[#3B251D]"
              >
                <Film className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Reel</span>
              </button>

              <button
                type="button"
                onClick={() => handleViewOrEdit(item)}
                className="inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-[#E8DFD5] bg-[#FAF6F0] px-2.5 text-xs font-semibold text-[#1F1A17] transition-colors hover:bg-[#F5E6DF]/60 cursor-pointer dark:border-[#3A302B] dark:bg-[#171311] dark:text-[#F5EFEA] dark:hover:bg-[#3B251D]/60"
              >
                <Pencil className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Edit</span>
              </button>

              <button
                type="button"
                onClick={() => removeListingFromCatalog(item.id)}
                aria-label={`Delete ${item.product_name || 'product'}`}
                title="Delete"
                className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-[#E8DFD5] bg-[#FAF6F0] text-[#6E625A] transition-colors hover:border-[#C85A32]/40 hover:bg-[#F5E6DF] hover:text-[#C85A32] cursor-pointer dark:border-[#3A302B] dark:bg-[#171311] dark:text-[#B8ABA2] dark:hover:bg-[#3B251D] dark:hover:text-[#E06D44]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </li>
        ))}
      </ul>

      <ReelKitModal
        listing={reelListing}
        isOpen={Boolean(reelListing)}
        onClose={() => setReelListing(null)}
      />
    </section>
  )
}
