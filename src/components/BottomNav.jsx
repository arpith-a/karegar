import { ClipboardCheck, Mic, ShoppingBag } from 'lucide-react'
import { VIEWS, useAppState } from '../state'

const NAV_ITEMS = [
  { id: VIEWS.RECORD, label: 'Record', Icon: Mic },
  { id: VIEWS.CONFIRM, label: 'Confirm Card', Icon: ClipboardCheck },
  { id: VIEWS.CATALOG, label: 'Catalog', Icon: ShoppingBag },
]

/**
 * Sticky bottom navigation bar with 3 thumb-friendly tabs.
 */
export default function BottomNav() {
  const { activeView, setActiveView, catalog } = useAppState()

  return (
    <nav
      aria-label="Primary navigation"
      className="sticky bottom-0 z-20 border-t border-[#E8DFD5] bg-[#FFFFFF]/95 px-2 py-1.5 backdrop-blur-sm dark:border-[#3A302B] dark:bg-[#231D1A]/95"
    >
      <div className="grid grid-cols-3 gap-1">
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const isActive = activeView === id
          const showBadge = id === VIEWS.CATALOG && catalog.length > 0

          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveView(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex min-h-[52px] min-w-[44px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#F5E6DF] text-[#C85A32] dark:bg-[#3B251D] dark:text-[#E06D44]'
                  : 'text-[#6E625A] hover:bg-[#FAF6F0] dark:text-[#B8ABA2] dark:hover:bg-[#171311]/60'
              }`}
            >
              <span className="relative inline-flex items-center justify-center">
                <Icon className="h-5 w-5" aria-hidden="true" />
                {showBadge && (
                  <span className="absolute -right-3 -top-1.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#C85A32] px-1 text-[10px] font-bold leading-none text-white dark:bg-[#E06D44]">
                    {catalog.length > 99 ? '99+' : catalog.length}
                  </span>
                )}
              </span>
              <span className="truncate leading-none">{label}</span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}
