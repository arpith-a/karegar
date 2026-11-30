import BottomNav from './components/BottomNav'
import CatalogView from './components/CatalogView'
import ConfirmCardView from './components/ConfirmCardView'
import RecordView from './components/RecordView'
import TopBar from './components/TopBar'
import { AppStateProvider, VIEWS, useAppState } from './state'

function KaregarShell() {
  const { activeView } = useAppState()

  const renderActiveView = () => {
    switch (activeView) {
      case VIEWS.CONFIRM:
        return <ConfirmCardView />
      case VIEWS.CATALOG:
        return <CatalogView />
      case VIEWS.RECORD:
      default:
        return <RecordView />
    }
  }

  return (
    <div className="min-h-dvh w-full bg-[#F0E8DE] text-[#1F1A17] transition-colors dark:bg-[#0E0B0A] dark:text-[#F5EFEA]">
      <div className="mx-auto flex min-h-dvh w-full max-w-[420px] flex-col bg-[#FAF6F0] shadow-xl sm:border-x sm:border-[#E8DFD5] dark:bg-[#171311] dark:sm:border-[#3A302B]">
        <TopBar />
        <main className="flex-1 overflow-y-auto p-4 pb-24">
          {renderActiveView()}
        </main>
        <BottomNav />
      </div>
    </div>
  )
}

function App() {
  return (
    <AppStateProvider>
      <KaregarShell />
    </AppStateProvider>
  )
}

export default App
