import { NAV_ITEMS } from './navItems'

export default function BottomNav({ page, go }) {
  return (
    <nav className="bottom-nav" aria-label="Navigasi utama">
      {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
        <a key={id} href={`#/${id}`} className={page === id ? 'active' : ''} onClick={(e) => { e.preventDefault(); go(id) }} aria-current={page === id ? 'page' : undefined}>
          <Icon size={22} />
          <span>{label}</span>
        </a>
      ))}
    </nav>
  )
}
