import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Globe } from 'lucide-react'
import { LANGUAGE_OPTIONS, getLanguageOption } from '../data/languages'
import { useAppState } from '../state'

/**
 * Tappable top language pill with "Auto" indicator and 5-language selector popover.
 */
export default function LanguagePill({ disabled = false }) {
  const {
    selectedLanguage,
    setSelectedLanguage,
    isAutoDetected,
    setIsAutoDetected,
    updateCurrentListing,
  } = useAppState()

  const [open, setOpen] = useState(false)
  const containerRef = useRef(null)
  const currentLang = getLanguageOption(selectedLanguage)

  useEffect(() => {
    if (!open) return undefined

    const handlePointerDown = (event) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target)
      ) {
        setOpen(false)
      }
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const handleSelectLanguage = (code) => {
    setSelectedLanguage(code)
    setIsAutoDetected(false)
    updateCurrentListing({ detected_language: code })
    setOpen(false)
  }

  return (
    <div ref={containerRef} className="relative flex flex-col items-center">
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex min-h-[44px] max-w-full items-center gap-2 rounded-full border border-[#E8DFD5] bg-white px-4 py-2 text-sm font-medium text-[#1F1A17] shadow-xs transition-colors hover:bg-[#F5E6DF]/60 disabled:opacity-60 cursor-pointer dark:border-[#3A302B] dark:bg-[#231D1A] dark:text-[#F5EFEA] dark:hover:bg-[#3B251D]/60"
      >
        <Globe
          className="h-4 w-4 shrink-0 text-[#C85A32] dark:text-[#E06D44]"
          aria-hidden="true"
        />
        <span className="truncate">{currentLang.label}</span>
        {isAutoDetected && (
          <span className="rounded-full bg-[#D1FAE5] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#065F46] dark:bg-[#059669]/20 dark:text-[#6EE7B7]">
            Auto
          </span>
        )}
        <span className="rounded-md bg-[#F5E6DF] px-1.5 py-0.5 text-[11px] font-semibold text-[#C85A32] dark:bg-[#3B251D] dark:text-[#E06D44]">
          {currentLang.short}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[#6E625A] transition-transform dark:text-[#B8ABA2] ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Choose spoken language"
          className="absolute top-full z-30 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-2xl border border-[#E8DFD5] bg-white p-1.5 shadow-lg dark:border-[#3A302B] dark:bg-[#231D1A]"
        >
          {LANGUAGE_OPTIONS.map((lang) => {
            const isSelected = lang.code === selectedLanguage
            return (
              <button
                key={lang.code}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => handleSelectLanguage(lang.code)}
                className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#F5E6DF] font-semibold text-[#C85A32] dark:bg-[#3B251D] dark:text-[#E06D44]'
                    : 'text-[#1F1A17] hover:bg-[#FAF6F0] dark:text-[#F5EFEA] dark:hover:bg-[#171311]'
                }`}
              >
                <span className="truncate">{lang.label}</span>
                <span className="flex shrink-0 items-center gap-1.5">
                  <span className="text-[11px] font-semibold opacity-75">
                    {lang.short}
                  </span>
                  {isSelected && (
                    <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
