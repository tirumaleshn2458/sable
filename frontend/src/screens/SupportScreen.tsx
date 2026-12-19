import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

export function SupportScreen() {
  const location = useLocation()
  const navigate = useNavigate()
  const auth = useAuth()
  const underAge = Boolean((location.state as { underAge?: boolean } | null)?.underAge)
  const drivingHold = Boolean((location.state as { drivingHold?: boolean } | null)?.drivingHold)

  async function back() {
    if (underAge) {
      await auth.logout()
      navigate('/access', { replace: true })
    } else {
      navigate(-1)
    }
  }

  return (
    <main className="support-screen route-enter">
      <div className="support-content">
        <p className="eyebrow">Immediate support</p>
        <h1>{underAge
          ? 'Sable is for adults.'
          : drivingHold
            ? 'Keep your attention on the road.'
            : 'This may need immediate support.'}</h1>
        <p className="support-intro">
          {underAge
            ? 'You cannot continue into Sable, but you can use these support options now.'
            : drivingHold
              ? 'Take the next safe, legal exit and park at a gas station, rest area, parking lot, or safe public location. Continue only after the vehicle is parked.'
            : 'What you wrote may indicate that you could be at immediate risk.'}
        </p>
        {!drivingHold && <ol className="support-actions">
          <li><span>01</span><p>Call someone you know — a friend, a parent — right now.</p></li>
          <li><span>02</span><p><a href="tel:988">Call 988</a> or <a href="sms:988">text 988</a>.</p></li>
          <li><span>03</span><p>Create distance from anything you could use to hurt yourself.</p></li>
        </ol>}
        <button className="quiet-action" onClick={back} type="button">Back</button>
      </div>
    </main>
  )
}
