import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { formatCountdown } from '../hooks/useCountdown'
import { useSession } from '../hooks/useSession'
import type { InterventionTask } from '../types/intervention'

type FlowState =
  | 'delay_active_ready'
  | 'tasks_visible'
  | 'confirm_finish'
  | 'saving'
  | 'completed'
  | 'error'

type CompletedMap = Record<string, boolean>
type TextMap = Record<string, string>

function useTimestampCountdown(startedAt: string | null, durationSeconds: number | null): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  if (!startedAt || !durationSeconds) return 0
  const started = Date.parse(startedAt)
  if (Number.isNaN(started)) return 0
  const elapsed = Math.floor((now - started) / 1000)
  return Math.max(0, durationSeconds - elapsed)
}

function delayElapsedSeconds(startedAt: string | null): number {
  if (!startedAt) return 0
  const started = Date.parse(startedAt)
  if (Number.isNaN(started)) return 0
  return Math.max(0, Math.floor((Date.now() - started) / 1000))
}

function initialCompleted(tasks: InterventionTask[]): CompletedMap {
  return Object.fromEntries(tasks.map((task) => [task.task_id, Boolean(task.completed)]))
}

function checkedCount(completed: CompletedMap): number {
  return Object.values(completed).filter(Boolean).length
}

export function InterventionScreen() {
  const session = useSession()
  const navigate = useNavigate()
  const [flow, setFlow] = useState<FlowState>(() => (
    session.activeRun?.status === 'tasks_visible' ? 'tasks_visible' : 'delay_active_ready'
  ))
  const [tasks, setTasks] = useState<InterventionTask[]>(() => session.intervention?.tasks ?? [])
  const [completed, setCompleted] = useState<CompletedMap>(() => initialCompleted(session.intervention?.tasks ?? []))
  const [expandedWriting, setExpandedWriting] = useState<Record<string, boolean>>({})
  const [writingText, setWritingText] = useState<TextMap>({})
  const [savedWriting, setSavedWriting] = useState<Record<string, boolean>>({})
  const [completionAllDone, setCompletionAllDone] = useState(false)
  const [error, setError] = useState('')

  const remaining = useTimestampCountdown(
    session.activeRun?.timerStartedAt ?? null,
    session.activeRun?.timerDurationSeconds ?? null,
  )
  const delayElapsed = delayElapsedSeconds(session.activeRun?.timerStartedAt ?? null)
  const completedCount = useMemo(() => checkedCount(completed), [completed])
  const canFinish = completedCount > 0

  function persistIntervention(nextTasks: InterventionTask[]) {
    setTasks(nextTasks)
    if (session.intervention) {
      session.setIntervention({ ...session.intervention, tasks: nextTasks })
    }
  }

  async function openTasks() {
    if (!session.activeRun) return
    try {
      await api.openInterventionTasks(session.activeRun.sessionId, {
        opened_at: new Date().toISOString(),
        delay_elapsed_seconds: delayElapsed,
      })
      session.setActiveRun({ ...session.activeRun, status: 'tasks_visible' })
      setFlow('tasks_visible')
      setError('')
    } catch {
      setError('Sable could not record the delay. Try Show tasks again.')
    }
  }

  async function setTaskChecked(taskId: string, nextValue: boolean) {
    if (!session.activeRun) return
    const previous = completed[taskId] ?? false
    setCompleted((current) => ({ ...current, [taskId]: nextValue }))
    persistIntervention(tasks.map((task) => (
      task.task_id === taskId ? { ...task, completed: nextValue } : task
    )))
    try {
      await api.updateTaskStatus(
        session.activeRun.sessionId,
        taskId,
        nextValue ? 'completed' : 'pending',
      )
      setError('')
    } catch {
      setCompleted((current) => ({ ...current, [taskId]: previous }))
      persistIntervention(tasks.map((task) => (
        task.task_id === taskId ? { ...task, completed: previous } : task
      )))
      setError('Sable could not update that task. The checkbox was restored.')
    }
  }

  async function saveWriting(task: InterventionTask) {
    if (!session.activeRun || savedWriting[task.task_id]) return
    const content = (writingText[task.task_id] ?? '').trim()
    if (!content) {
      setError('Write something before saving to the vault.')
      return
    }
    try {
      await api.saveTaskWriting({
        session_id: session.activeRun.sessionId,
        task_id: task.task_id,
        content,
        source: 'task_writing',
        client_timestamp: new Date().toISOString(),
      })
      setSavedWriting((current) => ({ ...current, [task.task_id]: true }))
      await setTaskChecked(task.task_id, true)
      setError('')
    } catch {
      setError('Sable could not save that writing. Try again.')
    }
  }

  async function replaceTask(task: InterventionTask) {
    if (!session.activeRun || completed[task.task_id]) return
    try {
      const response = await api.replaceTask(session.activeRun.sessionId, task.task_id)
      const nextTasks = tasks.map((item) => (
        item.task_id === task.task_id ? response.task : item
      ))
      persistIntervention(nextTasks)
      setCompleted((current) => {
        const next = { ...current }
        delete next[task.task_id]
        next[response.task.task_id] = false
        return next
      })
      setError('')
    } catch {
      setError('Sable could not replace that task. Try again.')
    }
  }

  async function finishSession() {
    if (!session.activeRun || !canFinish) return
    setFlow('saving')
    try {
      await api.finishInterventionSession(session.activeRun.sessionId, {
        delay_elapsed_seconds: delayElapsed,
      })
      setCompletionAllDone(completedCount === tasks.length)
      setFlow('completed')
      setError('')
    } catch {
      setFlow('tasks_visible')
      setError('Sable could not finish this session. Try again.')
    }
  }

  function requestFinish() {
    if (!canFinish) return
    if (completedCount === tasks.length) void finishSession()
    else setFlow('confirm_finish')
  }

  function viewCompletedSession() {
    const sessionId = session.activeRun?.sessionId
    navigate(sessionId ? `/history/${sessionId}` : '/vault', {
      replace: true,
      state: { clearCompletedSession: true },
    })
  }

  if (flow === 'error') {
    return (
      <main className="delay-screen route-enter">
        <p className="wordmark-static">Sable</p>
        <h1>This session could not be prepared.</h1>
        <p>{error || 'Try again when the connection is available.'}</p>
        <button className="button" onClick={() => navigate('/session/input', { replace: true })} type="button">
          Try again
        </button>
      </main>
    )
  }

  if (flow === 'completed') {
    return (
      <main className="completion-screen route-enter" aria-live="polite">
        <h1>Filed.</h1>
        <p>{completionAllDone && session.intervention?.peace_line
          ? session.intervention.peace_line
          : 'You changed what happened next. The remaining tasks will stay here.'}</p>
        <div className="completion-actions">
          <button className="button" onClick={() => { session.reset(); navigate('/', { replace: true }) }} type="button">
            Return home
          </button>
          <button className="quiet-action" onClick={viewCompletedSession} type="button">
            View session
          </button>
        </div>
      </main>
    )
  }

  if (flow === 'delay_active_ready') {
    return (
      <main className="delay-screen route-enter">
        <p className="wordmark-static">Sable</p>
        <div className="delay-countdown" role="timer" aria-live="off">
          {formatCountdown(remaining)}
        </div>
        <h1>Your next steps are ready.</h1>
        <button className="button" onClick={() => void openTasks()} type="button">Show tasks</button>
        {error && <p className="form-message" role="status">{error}</p>}
      </main>
    )
  }

  if (flow === 'confirm_finish') {
    const remainingCount = tasks.length - completedCount
    return (
      <main className="completion-screen route-enter" aria-live="polite">
        <h1>{remainingCount === 1 ? 'One task is still open.' : `${remainingCount} tasks are still open.`}</h1>
        <p>
          {remainingCount === 1
            ? 'You have already changed what happened next. The remaining task can stay here.'
            : `You completed ${completedCount} useful action. You can leave the rest here without turning this moment back into a decision.`}
        </p>
        <div className="completion-actions">
          <button className="button" onClick={() => void finishSession()} type="button">
            Finish for now
          </button>
          <button className="quiet-action" onClick={() => setFlow('tasks_visible')} type="button">
            Return to tasks
          </button>
        </div>
      </main>
    )
  }

  return (
    <main className="intervention-screen route-enter">
      <section className="intervention-note" aria-labelledby="intervention-title">
        <h1 id="intervention-title">{session.intervention?.recognition}</h1>
        {session.intervention?.activity && (
          <p className="eyebrow">
            {session.intervention.activity}
            {session.intervention.time_minutes ? ` · ${session.intervention.time_minutes} min` : ''}
          </p>
        )}
      </section>

      <section className="decision-tasks real-world-tasks" aria-label="Tasks">
        {tasks.map((task, index) => {
          const checked = completed[task.task_id] ?? false
          return (
            <article className="decision-task real-world-task" key={task.task_id}>
              <span className="task-number">{String(index + 1).padStart(2, '0')}</span>
              <label className="task-checkbox-row">
                <input
                  checked={checked}
                  type="checkbox"
                  onChange={(event) => void setTaskChecked(task.task_id, event.target.checked)}
                />
                <span>{task.instruction}</span>
              </label>
              <div className="task-inline-actions">
                {task.supports_writing && (
                  <button
                    className="quiet-action"
                    type="button"
                    onClick={() => {
                      setExpandedWriting((current) => ({
                        ...current,
                        [task.task_id]: !current[task.task_id],
                      }))
                    }}
                  >
                    Write inside Sable
                  </button>
                )}
                {!checked && task.replacement_allowed && (
                  <button className="quiet-action" type="button" onClick={() => void replaceTask(task)}>
                    Replace this task
                  </button>
                )}
              </div>
              {expandedWriting[task.task_id] && (
                <div className="task-writing-panel">
                  <label>
                    <span>{task.writing_prompt ?? task.instruction}</span>
                    <textarea
                      maxLength={3000}
                      rows={5}
                      value={writingText[task.task_id] ?? ''}
                      onChange={(event) => {
                        setWritingText((current) => ({
                          ...current,
                          [task.task_id]: event.target.value,
                        }))
                      }}
                    />
                  </label>
                  <button
                    className="button"
                    disabled={savedWriting[task.task_id]}
                    type="button"
                    onClick={() => void saveWriting(task)}
                  >
                    {savedWriting[task.task_id] ? 'Saved to your vault.' : 'Save to vault'}
                  </button>
                </div>
              )}
            </article>
          )
        })}
      </section>

      {session.intervention?.completion_condition && (
        <p className="form-message">
          Complete when: {session.intervention.completion_condition}
        </p>
      )}

      {error && <p className="form-message" role="status">{error}</p>}
      <div className="save-decision-row">
        <button className="button" disabled={!canFinish || flow === 'saving'} onClick={requestFinish} type="button">
          {flow === 'saving' ? 'Saving' : 'Finish session'}
        </button>
        <button className="quiet-action" onClick={() => navigate('/', { replace: true })} type="button">
          Leave for now
        </button>
      </div>
    </main>
  )
}
