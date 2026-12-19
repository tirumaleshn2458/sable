import { useNavigate } from 'react-router-dom'
import { useSession } from '../hooks/useSession'
import { sessionModes, type SessionMode } from '../types/session'

export function HomeScreen() {
  const session = useSession()
  const navigate = useNavigate()

  function choose(mode: SessionMode) {
    session.selectMode(mode)
    navigate('/session/input')
  }

  return (
    <main className="home-screen route-enter">
      <div className="home-heading">
        <p className="eyebrow">Right now</p>
        <h1>What brought you here?</h1>
      </div>
      <div className="mode-list" aria-label="Choose what is happening">
        {sessionModes.map((item, index) => (
          <button key={item.value} onClick={() => choose(item.value)} type="button">
            <span>{item.label}</span>
            <span aria-hidden="true">0{index + 1}</span>
          </button>
        ))}
      </div>
    </main>
  )
}

