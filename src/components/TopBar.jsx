import { Mic, Moon, Sparkles, Sun } from 'lucide-react'
import { useAppState } from '../state'

/**
 * Compact sticky top header with the karegar brand mark, Demo toggle, and Dark Mode switch.
 */
export default function TopBar() {
  const { darkMode, toggleDarkMode, demoMode, toggleDemoMode } = useAppState()

  return (
    <header className="sticky top-0 z-20 flex items-center justify-between border-b border-[#E8DFD5] bg-[#FAF6F0]/95 px-4 py-2 backdrop-blur-sm dark:border-[#3A302B] dark:bg-[#171311]/95">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#C85A32] text-white shadow-xs dark:bg-[#E06D44]">
          <Mic className="h-4.5 w-4.5" aria-hidden="true" />
        </span>
        <div className="min-w-0 leading-tight">
          <span className="block text-lg font-bold tracking-tight text-[#C85A32] dark:text-[#E06D44]">
            karegar
          </span>
          <span className="block truncate text-[11px] font-medium text-[#6E625A] dark:text-[#B8ABA2]">
            Voice Catalog
          </span>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={toggleDemoMode}
          aria-pressed={demoMode}
          title={demoMode ? 'Demo mode active' : 'Demo mode off'}
          className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors cursor-pointer ${
            demoMode
              ? 'border-[#C85A32]/30 bg-[#F5E6DF] text-[#C85A32] dark:border-[#E06D44]/40 dark:bg-[#3B251D] dark:text-[#E06D44]'
              : 'border-[#E8DFD5] bg-white text-[#6E625A] hover:bg-[#F5E6DF]/50 dark:border-[#3A302B] dark:bg-[#231D1A] dark:text-[#B8ABA2]'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Demo</span>
          <span
            className={`h-2 w-2 rounded-full ${
              demoMode
                ? 'bg-[#C85A32] dark:bg-[#E06D44]'
                : 'bg-[#6E625A]/40 dark:bg-[#B8ABA2]/40'
            }`}
          />
        </button>

        <button
          type="button"
          onClick={toggleDarkMode}
          aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          title={darkMode ? 'Light mode' : 'Dark mode'}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#E8DFD5] bg-white text-[#1F1A17] transition-colors hover:bg-[#F5E6DF]/60 cursor-pointer dark:border-[#3A302B] dark:bg-[#231D1A] dark:text-[#F5EFEA] dark:hover:bg-[#3A302B]/60"
        >
          {darkMode ? (
            <Sun className="h-4.5 w-4.5 text-[#FCD34D]" aria-hidden="true" />
          ) : (
            <Moon className="h-4.5 w-4.5 text-[#6E625A]" aria-hidden="true" />
          )}
        </button>
      </div>
    </header>
  )
}
