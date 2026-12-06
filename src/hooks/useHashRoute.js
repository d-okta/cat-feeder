import { useEffect, useState } from 'react'

export const ROUTES = ['dashboard', 'jadwal', 'riwayat', 'pengaturan']

const read = () => {
  const name = window.location.hash.replace(/^#\/?/, '')
  return ROUTES.includes(name) ? name : 'dashboard'
}

export default function useHashRoute() {
  const [page, setPage] = useState(read)
  useEffect(() => {
    const onChange = () => {
      setPage(read())
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  const go = (name) => {
    window.location.hash = `/${name}`
  }
  return [page, go]
}
