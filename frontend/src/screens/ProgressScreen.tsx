import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, type LastSession, type ProgressResponse, type RankedCount, type TrendBucket } from '../api/client'
import { useAuth } from '../hooks/useAuth'

function browserTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

function ProgressSkeleton() {
  return (
    <main className="progress-screen route-enter">
      <div className="progress-heading">
        <div className="skeleton skeleton-title" />
        <div className="skeleton skeleton-line" />
      </div>
      <div className="summary-grid">
        <div className="skeleton skeleton-card" />
        <div className="skeleton skeleton-card" />
      </div>
      <div className="skeleton skeleton-chart" />
    </main>
  )
}

function EmptyState() {
  const navigate = useNavigate()
  return (
    <section className="progress-empty" aria-labelledby="progress-empty-title">
      <h2 id="progress-empty-title">Your pattern will appear here.</h2>
      <p>
        After a few completed sessions, Sable will show how often you use it and which situations
        bring you back.
      </p>
      <button className="button" onClick={() => navigate('/')} type="button">Start a new session</button>
    </section>
  )
}

function SummaryCards({ progress }: { progress: ProgressResponse }) {
  return (
    <section className="summary-grid" aria-label="Progress summary">
      <article className="progress-card">
        <span className="summary-number">{progress.days_since_last_session ?? '—'}</span>
        <p>Days since your last session</p>
      </article>
      <article className="progress-card">
        <h2>{progress.weekly_comparison.current_week_count} sessions this week</h2>
        <p>{progress.weekly_comparison.text}</p>
      </article>
    </section>
  )
}

function LineChart({ buckets }: { buckets: TrendBucket[] }) {
  const width = 640
  const height = 220
  const paddingX = 28
  const paddingY = 28
  const max = Math.max(1, ...buckets.map((bucket) => bucket.session_count))
  const points = buckets.map((bucket, index) => {
    const x = paddingX + (index * (width - paddingX * 2)) / Math.max(1, buckets.length - 1)
    const y = height - paddingY - (bucket.session_count / max) * (height - paddingY * 2)
    return { ...bucket, x, y }
  })
  const path = points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ')
  return (
    <div className="line-chart-wrap">
      <svg className="line-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby="trend-title trend-desc">
        <title id="trend-title">Six-week session trend</title>
        <desc id="trend-desc">{buckets.map((bucket) => `${bucket.label}: ${bucket.session_count}`).join(', ')}</desc>
        <line className="chart-axis" x1={paddingX} x2={width - paddingX} y1={height - paddingY} y2={height - paddingY} />
        <path className="trend-line" d={path} fill="none" />
        {points.map((point) => (
          <g key={point.label}>
            <circle className="trend-point" cx={point.x} cy={point.y} r="4">
              <title>{`${point.label}: ${point.session_count} sessions`}</title>
            </circle>
            <text className="trend-count" x={point.x} y={point.y - 10}>{point.session_count}</text>
            <text className="trend-label" x={point.x} y={height - 6}>{point.label}</text>
          </g>
        ))}
      </svg>
      <ol className="chart-text-equivalent">
        {buckets.map((bucket) => (
          <li key={bucket.label}>{bucket.label}: {bucket.session_count} sessions</li>
        ))}
      </ol>
    </div>
  )
}

function RankedBars({ items }: { items: RankedCount[] }) {
  const max = Math.max(1, ...items.map((item) => item.count))
  if (items.length === 0) return <p className="muted-card">No situation pattern yet.</p>
  return (
    <div className="ranked-bars">
      {items.slice(0, 3).map((item) => (
        <div className="ranked-bar-row" key={item.label}>
          <div className="ranked-bar-label">
            <span>{item.label}</span>
            <strong>{item.count}</strong>
          </div>
          <div className="ranked-bar-track" aria-hidden="true">
            <span style={{ width: `${Math.max(4, (item.count / max) * 100)}%` }} />
          </div>
        </div>
      ))}
    </div>
  )
}

function LastSessionCard({ session }: { session: LastSession }) {
  const navigate = useNavigate()
  return (
    <article className="progress-card last-session-card">
      <div>
        <p className="eyebrow">Last session</p>
        <h2>{session.date_label}</h2>
        <p>{session.mode_label}</p>
      </div>
      <button className="quiet-action" onClick={() => navigate(`/history/${session.session_id}`)} type="button">
        View session
      </button>
    </article>
  )
}

export function ProgressScreen() {
  const auth = useAuth()
  const [progress, setProgress] = useState<ProgressResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const timezone = auth.profile?.timezone ?? browserTimezone()

  async function load() {
    setLoading(true)
    setError(false)
    try {
      setProgress(await api.progress(auth.profile?.timezone ? undefined : timezone))
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.profile?.id, auth.profile?.timezone])

  if (loading) return <ProgressSkeleton />

  if (error || !progress) {
    return (
      <main className="progress-screen route-enter">
        <section className="progress-error">
          <h1>Your progress could not be loaded.</h1>
          <button className="button" onClick={() => void load()} type="button">Try again</button>
        </section>
      </main>
    )
  }

  if (!progress.has_enough_history) {
    return (
      <main className="progress-screen route-enter">
        <header className="progress-heading">
          <h1>Your progress</h1>
        </header>
        <EmptyState />
      </main>
    )
  }

  return (
    <main className="progress-screen route-enter">
      <header className="progress-heading">
        <h1>Your progress</h1>
      </header>

      <SummaryCards progress={progress} />

      <section className="progress-section" aria-labelledby="trend-heading">
        <div className="section-heading">
          <h2 id="trend-heading">Six-week session trend</h2>
          <p>{progress.trend_text}</p>
        </div>
        <LineChart buckets={progress.six_week_trend} />
      </section>

      <section className="progress-section">
        <article className="progress-card">
          <h2>What usually brings you here</h2>
          <RankedBars items={progress.top_modes} />
        </article>
      </section>

      {progress.last_session && <LastSessionCard session={progress.last_session} />}
    </main>
  )
}
