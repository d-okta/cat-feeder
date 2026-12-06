import { Cat } from 'lucide-react'
import { useFeeder } from '../hooks/FeederContext'
import { NAV_ITEMS } from './navItems'
import StatusPill, { MQTT_LABEL, esp32Pill } from './StatusPill'

export default function Sidebar({ page, go }) {
  const { conn, device } = useFeeder()
  const [mTone, mLabel] = MQTT_LABEL[conn.state]
  const [eTone, eLabel] = esp32Pill(conn, device)
  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brand-mark">
          <Cat size={22} />
        </span>
        <div>
          <strong>CAT FEEDER</strong>
          <small>Smart Automatic Cat Feeding</small>
        </div>
      </div>
      <nav aria-label="Navigasi utama">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
          <a key={id} href={`#/${id}`} className={`nav-link ${page === id ? 'active' : ''}`} onClick={(e) => { e.preventDefault(); go(id) }} aria-current={page === id ? 'page' : undefined}>
            <Icon size={19} /> {label}
          </a>
        ))}
      </nav>
      <div className="sidebar-foot">
        <div className="foot-row"><span>MQTT</span><StatusPill tone={mTone} label={mLabel} /></div>
        <div className="foot-row"><span>ESP32</span><StatusPill tone={eTone} label={eLabel} /></div>
      </div>
    </aside>
  )
}
