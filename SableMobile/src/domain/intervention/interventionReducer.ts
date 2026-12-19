import {
  InterventionState,
  Session,
  Submission,
  TaskSlot,
} from './intervention.types';
export type Action =
  | { type: 'select-mode'; mode: Submission['mode'] }
  | { type: 'submit'; submission: Submission }
  | { type: 'checking-remote' }
  | { type: 'generation-error' }
  | {
      type: 'crisis';
      reason: 'local-match' | 'remote-concern' | 'remote-failure' | 'driving-hold';
    }
  | { type: 'generated'; session: Session }
  | { type: 'plan-kept' }
  | { type: 'start-tasks' }
  | { type: 'toggle-task'; slot: TaskSlot }
  | { type: 'replace-task'; slot: TaskSlot; task: Session['tasks'][number] }
  | { type: 'write-vault'; slot: TaskSlot }
  | { type: 'confirm-unfinished' }
  | { type: 'back-to-tasks' }
  | { type: 'complete' }
  | { type: 'reset' };
export function interventionReducer(
  state: InterventionState,
  action: Action,
): InterventionState {
  switch (action.type) {
    case 'select-mode':
      return state.status === 'collecting'
        ? { ...state, mode: action.mode }
        : state;
    case 'submit':
      return { status: 'checking-local', submission: action.submission };
    case 'checking-remote':
      return state.status === 'checking-local'
        ? { status: 'checking-remote', submission: state.submission }
        : state;
    case 'generation-error':
      return state.status === 'checking-local' ||
        state.status === 'checking-remote'
        ? { status: 'collecting', mode: state.submission.mode }
        : state;
    case 'crisis':
      return { status: 'crisis', reason: action.reason };
    case 'generated':
      return {
        status: 'response-ready',
        session: action.session,
        planKept: false,
      };
    case 'plan-kept':
      return state.status === 'response-ready'
        ? { ...state, planKept: true }
        : state;
    case 'start-tasks':
      return state.status === 'response-ready'
        ? { status: 'tasks', session: state.session }
        : state;
    case 'toggle-task':
      if (state.status !== 'tasks' && state.status !== 'writing-vault')
        return state;
      return {
        ...state,
        session: {
          ...state.session,
          completed: {
            ...state.session.completed,
            [action.slot]: !state.session.completed[action.slot],
          },
        },
      };
    case 'replace-task':
      if (state.status !== 'tasks') return state;
      return {
        ...state,
        session: {
          ...state.session,
          tasks: state.session.tasks.map(task =>
            task.slot === action.slot ? action.task : task,
          ),
        },
      };
    case 'write-vault':
      return state.status === 'tasks'
        ? {
            status: 'writing-vault',
            session: state.session,
            taskSlot: action.slot,
          }
        : state;
    case 'confirm-unfinished':
      return state.status === 'tasks'
        ? { status: 'unfinished-confirmation', session: state.session }
        : state;
    case 'back-to-tasks':
      return state.status === 'unfinished-confirmation' ||
        state.status === 'writing-vault'
        ? { status: 'tasks', session: state.session }
        : state;
    case 'complete':
      return 'session' in state
        ? {
            status: 'complete',
            sessionId: state.session.id,
            peaceLine: state.session.peaceLine,
          }
        : state;
    case 'reset':
      return { status: 'collecting' };
  }
}
