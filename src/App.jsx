import BottomNav from './components/BottomNav'
import Sidebar from './components/Sidebar'
import Toasts from './components/Toasts'
import { FeederProvider } from './hooks/FeederContext'
import useHashRoute from './hooks/useHashRoute'
import Dashboard from './pages/Dashboard'
import History from './pages/History'
import Schedule from './pages/Schedule'
import Settings from './pages/Settings'

const PAGES = { dashboard: Dashboard, jadwal: Schedule, riwayat: History, pengaturan: Settings }

export default function App() {
  const [page, go] = useHashRoute()
  const Page = PAGES[page]
  return (
    <FeederProvider>
      <div className="shell">
        <Sidebar page={page} go={go} />
        <main className="main">
          <Page go={go} />
        </main>
        <BottomNav page={page} go={go} />
        <Toasts />
      </div>
    </FeederProvider>
  )
}
