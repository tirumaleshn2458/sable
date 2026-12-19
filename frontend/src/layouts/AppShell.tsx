import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { useAuth } from '../hooks/useAuth'

export function AppShell() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)

  async function exit() {
    await auth.logout()
    navigate('/access', { replace: true })
  }

  function closeMenu() {
    setOpen(false)
  }

  return (
    <div className="app-shell">
      <header className="shell-header">
        <div className="shell-brand-row">
          <NavLink className="wordmark" to="/" aria-label="Sable home" onClick={closeMenu}>Sable</NavLink>
          <button
            aria-expanded={open}
            aria-controls="primary-nav"
            className="menu-button"
            onClick={() => setOpen((value) => !value)}
            type="button"
          >
            Menu
          </button>
        </div>
        <nav className={open ? 'open' : ''} id="primary-nav" aria-label="Primary navigation">
          <NavLink to="/" end onClick={closeMenu}>New session</NavLink>
          <NavLink to="/vault" onClick={closeMenu}>History</NavLink>
          <NavLink to="/progress" onClick={closeMenu}>Progress</NavLink>
          <button className="nav-button" onClick={() => void exit()} type="button">Logout</button>
        </nav>
      </header>
      <div className="route-stage">
        <Outlet />
      </div>
    </div>
  )
}
