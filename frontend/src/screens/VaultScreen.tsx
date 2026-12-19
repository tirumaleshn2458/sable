import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { api, type HistoryDetail, type LastSession } from '../api/client'
import { useSession } from '../hooks/useSession'

export function VaultScreen() {
  const [entries, setEntries] = useState<LastSession[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [resetting, setResetting] = useState(false)
  const navigate = useNavigate()

  async function load() {
    setLoading(true)
    setError(false)
    try {
      setEntries(await api.history())
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  async function resetHistory() {
    setResetting(true)
    try {
      await api.resetHistory()
      setEntries([])
    } finally {
      setResetting(false)
    }
  }

  return (
    <main className="vault-screen route-enter">
      <div className="vault-heading">
        <p className="eyebrow">History</p>
        <h1>Sessions</h1>
        <p className="lede">Completed and opened sessions saved to your account.</p>
      </div>
      {loading && <p className="empty-state" aria-live="polite">Loading history</p>}
      {error && (
        <section className="progress-error">
          <h2>Your history could not be loaded.</h2>
          <button className="button" onClick={() => void load()} type="button">Try again</button>
        </section>
      )}
      {!loading && !error && entries.length === 0 && (
        <section className="progress-empty">
          <h2>No sessions yet</h2>
          <p>Opened Sable sessions will appear here after you show tasks.</p>
          <button className="button" onClick={() => navigate('/')} type="button">Start a new session</button>
        </section>
      )}
      {!loading && !error && entries.length > 0 && (
        <>
          <div className="vault-list">
            {entries.map((entry) => (
              <article className="vault-entry" key={entry.session_id}>
                <button
                  className="vault-entry-toggle"
                  onClick={() => navigate(`/history/${entry.session_id}`)}
                  type="button"
                >
                  <span>{entry.date_label}</span>
                  <span>{entry.mode_label}</span>
                </button>
                {entry.recognition_preview && (
                  <p className="history-preview">{entry.recognition_preview}</p>
                )}
              </article>
            ))}
          </div>
          <button className="delete-action" disabled={resetting} onClick={() => void resetHistory()} type="button">
            {resetting ? 'Resetting history' : 'Reset history'}
          </button>
        </>
      )}
    </main>
  )
}

export function HistoryDetailScreen() {
  const { sessionId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const session = useSession()
  const [detail, setDetail] = useState<HistoryDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if ((location.state as { clearCompletedSession?: boolean } | null)?.clearCompletedSession) {
      session.reset()
      navigate('.', { replace: true, state: null })
    }
  }, [location.state, navigate, session])

  useEffect(() => {
    let active = true
    if (!sessionId) return
    setLoading(true)
    api.historyDetail(sessionId)
      .then((next) => { if (active) setDetail(next) })
      .catch(() => { if (active) setError(true) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [sessionId])

  async function deleteSession() {
    if (!sessionId) return
    setDeleting(true)
    try {
      await api.deleteHistorySession(sessionId)
      navigate('/vault', { replace: true })
    } finally {
      setDeleting(false)
    }
  }

  if (loading) {
    return <main className="vault-screen route-enter"><p className="empty-state">Loading session</p></main>
  }

  if (error || !detail) {
    return (
      <main className="vault-screen route-enter">
        <section className="progress-error">
          <h1>This session could not be loaded.</h1>
          <button className="button" onClick={() => navigate('/vault')} type="button">Back to history</button>
        </section>
      </main>
    )
  }

  return (
    <main className="vault-screen route-enter">
      <button className="quiet-action" onClick={() => navigate('/vault')} type="button">Back to history</button>
      <article className="history-detail">
        <p className="eyebrow">Session</p>
        <h1>{detail.date_label}</h1>
        <p>{detail.mode_label}</p>
        {detail.recognition_preview && <p>{detail.recognition_preview}</p>}
        <dl>
          <div><dt>Status</dt><dd>{detail.status}</dd></div>
          <div><dt>Delay</dt><dd>{detail.delay_elapsed_seconds ?? 0} seconds</dd></div>
        </dl>
        <section className="history-task-list" aria-label="Session tasks">
          <h2>Tasks</h2>
          {detail.tasks.map((task) => {
            const completed = detail.task_completed[task.task_id] ?? false
            const entry = detail.task_entries[task.task_id]
            return (
              <article className="history-task" key={task.task_id}>
                <p>{completed ? '✓' : '□'} {task.instruction}</p>
                {entry && <blockquote>{entry}</blockquote>}
              </article>
            )
          })}
        </section>
        <button className="delete-action" disabled={deleting} onClick={() => void deleteSession()} type="button">
          {deleting ? 'Deleting session' : 'Delete this session'}
        </button>
      </article>
    </main>
  )
}
