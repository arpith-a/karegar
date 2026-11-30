import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Film,
  RotateCcw,
  Share2,
  X,
} from 'lucide-react'
import {
  buildReelCaption,
  cleanField,
  downloadReelFile,
  generateProductReel,
  shareReelVideo,
} from '../utils/reelGenerator'

/**
 * StrictMode-safe 9:16 Marketing Video & Caption modal (Auto Reel Kit).
 */
export default function ReelKitModal({ listing, isOpen, onClose }) {
  const [reel, setReel] = useState(null)
  const [progress, setProgress] = useState(0)
  const [errorType, setErrorType] = useState('')
  const [runId, setRunId] = useState(0)
  const [copiedCaption, setCopiedCaption] = useState(false)
  const [shareNote, setShareNote] = useState('')

  const reelUrlRef = useRef(null)
  const copyTimerRef = useRef(null)
  const shareNoteTimerRef = useRef(null)

  const caption = useMemo(() => buildReelCaption(listing), [listing])
  const titleText = String(cleanField(listing?.product_name) || 'Product Reel')

  const revokeCurrentUrl = () => {
    if (reelUrlRef.current) {
      URL.revokeObjectURL(reelUrlRef.current)
      reelUrlRef.current = null
    }
  }

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
      if (shareNoteTimerRef.current !== null) clearTimeout(shareNoteTimerRef.current)
      revokeCurrentUrl()
    }
  }, [])

  useEffect(() => {
    if (!isOpen || !listing) return undefined

    const controller = new AbortController()

    generateProductReel(listing, {
      signal: controller.signal,
      onProgress: (pct) => {
        if (!controller.signal.aborted) {
          setProgress(pct)
        }
      },
    })
      .then((result) => {
        if (controller.signal.aborted) {
          if (result?.url) URL.revokeObjectURL(result.url)
          return
        }
        revokeCurrentUrl()
        reelUrlRef.current = result.url
        setReel(result)
        setErrorType('')
        setProgress(100)
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === 'AbortError') {
          return
        }
        setErrorType(err?.message === 'TAB_HIDDEN' ? 'TAB_HIDDEN' : 'FAILED')
      })

    return () => {
      controller.abort()
      revokeCurrentUrl()
    }
  }, [isOpen, listing, runId])

  if (!isOpen || !listing) {
    return null
  }

  const isGenerating = !reel && !errorType

  const handleClose = () => {
    revokeCurrentUrl()
    setReel(null)
    setProgress(0)
    setErrorType('')
    setShareNote('')
    onClose?.()
  }

  const handleRegenerate = () => {
    revokeCurrentUrl()
    setReel(null)
    setProgress(0)
    setErrorType('')
    setShareNote('')
    setRunId((prev) => prev + 1)
  }

  const handleCopyCaption = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(caption)
      } else {
        const ta = document.createElement('textarea')
        ta.value = caption
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
      }
      setCopiedCaption(true)
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => setCopiedCaption(false), 2000)
    } catch {
      // Ignore clipboard failures gracefully.
    }
  }

  const handleShareReel = async () => {
    if (!reel?.file) return
    setShareNote('')
    const res = await shareReelVideo(reel.file, caption, titleText)
    if (res?.method === 'download') {
      setShareNote('Caption copied & video downloaded for posting!')
      if (shareNoteTimerRef.current !== null) clearTimeout(shareNoteTimerRef.current)
      shareNoteTimerRef.current = setTimeout(() => setShareNote(''), 4000)
    } else if (res?.method === 'web_share') {
      setShareNote('Caption copied & share sheet opened!')
      if (shareNoteTimerRef.current !== null) clearTimeout(shareNoteTimerRef.current)
      shareNoteTimerRef.current = setTimeout(() => setShareNote(''), 4000)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Auto Reel Kit"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-xs"
    >
      <div className="flex max-h-[90dvh] w-full max-w-[396px] flex-col overflow-hidden rounded-2xl border border-[#E8DFD5] bg-[#FAF6F0] text-[#1F1A17] shadow-2xl dark:border-[#3A302B] dark:bg-[#171311] dark:text-[#F5EFEA]">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[#E8DFD5] bg-white px-4 py-2.5 dark:border-[#3A302B] dark:bg-[#231D1A]">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F5E6DF] text-[#C85A32] dark:bg-[#3B251D] dark:text-[#E06D44]">
              <Film className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold">Auto Reel Kit</h2>
              <p className="truncate text-[11px] text-[#6E625A] dark:text-[#B8ABA2]">
                9:16 Vertical Video &amp; Caption
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close Reel Kit"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-[#6E625A] hover:bg-[#F5E6DF] hover:text-[#C85A32] cursor-pointer dark:text-[#B8ABA2] dark:hover:bg-[#3B251D] dark:hover:text-[#E06D44]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-3.5 overflow-y-auto p-4">
          {/* Progress / Error / 9:16 Video Preview */}
          {isGenerating && (
            <div className="rounded-2xl border border-[#E8DFD5] bg-white p-4 text-center dark:border-[#3A302B] dark:bg-[#231D1A]">
              <p className="text-xs font-semibold text-[#C85A32] dark:text-[#E06D44]">
                Creating 9:16 Reel… {progress}%
              </p>
              <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[#F5E6DF] dark:bg-[#3B251D]">
                <div
                  style={{ width: `${Math.max(6, progress)}%` }}
                  className="h-full rounded-full bg-[#C85A32] transition-[width] duration-150 dark:bg-[#E06D44]"
                />
              </div>
              <p className="mt-2 text-[11px] text-[#6E625A] dark:text-[#B8ABA2]">
                Keep this tab open for 6 seconds while frames render.
              </p>
            </div>
          )}

          {errorType && (
            <div
              role="alert"
              className="rounded-2xl border border-[#D97706] bg-[#FEF3C7] p-3.5 text-xs text-[#92400E] dark:border-[#F59E0B] dark:bg-[#D97706]/15 dark:text-[#FCD34D]"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="font-bold">
                    {errorType === 'TAB_HIDDEN'
                      ? 'Paused while tab was inactive'
                      : 'Video recording unavailable'}
                  </p>
                  <p className="mt-0.5 leading-relaxed">
                    {errorType === 'TAB_HIDDEN'
                      ? 'Keep this tab open while creating your Reel — tap Regenerate to try again.'
                      : 'This browser could not record canvas video, but your caption & hashtags below are ready to copy.'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {reel?.url && (
            <div className="mx-auto w-full max-w-[200px] overflow-hidden rounded-2xl border border-[#E8DFD5] bg-black shadow-md dark:border-[#3A302B]">
              <video
                src={reel.url}
                controls
                playsInline
                loop
                muted
                className="aspect-[9/16] w-full object-cover"
              />
            </div>
          )}

          {shareNote && (
            <p
              role="status"
              className="rounded-xl border border-[#059669] bg-[#D1FAE5] px-3 py-2 text-xs font-semibold text-[#065F46] dark:border-[#10B981] dark:bg-[#059669]/20 dark:text-[#6EE7B7]"
            >
              {shareNote}
            </p>
          )}

          {/* Action Buttons */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!reel?.file}
              onClick={handleShareReel}
              className="inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-xl bg-[#C85A32] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#A94622] disabled:opacity-50 cursor-pointer dark:bg-[#E06D44] dark:hover:bg-[#C85A32]"
            >
              <Share2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Share to Reels</span>
            </button>

            <button
              type="button"
              disabled={!reel?.file}
              onClick={() => downloadReelFile(reel?.file)}
              className="inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-xl border border-[#E8DFD5] bg-white px-3 text-xs font-semibold text-[#1F1A17] transition-colors hover:bg-[#F5E6DF]/50 disabled:opacity-50 cursor-pointer dark:border-[#3A302B] dark:bg-[#231D1A] dark:text-[#F5EFEA] dark:hover:bg-[#3B251D]/50"
            >
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Download Video</span>
            </button>

            <button
              type="button"
              onClick={handleCopyCaption}
              className="inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-xl border border-[#E8DFD5] bg-white px-3 text-xs font-semibold text-[#1F1A17] transition-colors hover:bg-[#F5E6DF]/50 cursor-pointer dark:border-[#3A302B] dark:bg-[#231D1A] dark:text-[#F5EFEA] dark:hover:bg-[#3B251D]/50"
            >
              {copiedCaption ? (
                <>
                  <Check
                    className="h-3.5 w-3.5 shrink-0 text-[#059669] dark:text-[#6EE7B7]"
                    aria-hidden="true"
                  />
                  <span className="truncate text-[#059669] dark:text-[#6EE7B7]">
                    Copied!
                  </span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">Copy Caption</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleRegenerate}
              disabled={isGenerating}
              className="inline-flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 rounded-xl border border-[#E8DFD5] bg-white px-3 text-xs font-semibold text-[#1F1A17] transition-colors hover:bg-[#F5E6DF]/50 disabled:opacity-50 cursor-pointer dark:border-[#3A302B] dark:bg-[#231D1A] dark:text-[#F5EFEA] dark:hover:bg-[#3B251D]/50"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Regenerate</span>
            </button>
          </div>

          {/* Caption & Hashtags Box */}
          <div className="rounded-2xl border border-[#E8DFD5] bg-white p-3 dark:border-[#3A302B] dark:bg-[#231D1A]">
            <span className="block text-[11px] font-bold uppercase tracking-wide text-[#6E625A] dark:text-[#B8ABA2]">
              Caption &amp; Hashtags
            </span>
            <pre className="mt-1.5 whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-[#1F1A17] dark:text-[#F5EFEA]">
              {caption}
            </pre>
          </div>
        </div>
      </div>
    </div>
  )
}
