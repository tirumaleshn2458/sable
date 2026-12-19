import {
  LOCAL_PLAN_POLICY,
  PLAN_SCHEMA_VERSION,
  PlanPolicy,
} from '../../config/planPolicy';
import { Session, TaskSlot } from '../intervention/intervention.types';

export type PlanStatus =
  | 'active'
  | 'stale'
  | 'completed'
  | 'closed'
  | 'expired';
export type PlanTaskKind = 'timer' | 'vault' | 'action';
export type PlanTimerState = {
  durationSeconds: number;
  startedAt: string | null;
  endsAt: string | null;
};
export type KeptPlanTask = {
  id: string;
  slot: TaskSlot;
  kind: PlanTaskKind;
  title?: string;
  text: string;
  checked: boolean;
  checkedAt: string | null;
  timer?: PlanTimerState;
  writingPrompt?: string | null;
};
export type KeptPlan = {
  schemaVersion: typeof PLAN_SCHEMA_VERSION;
  id: string;
  interventionId: string;
  generatedAt: string;
  savedAt: string;
  lastActivityAt: string;
  freshUntil: string;
  hardExpiresAt: string;
  status: PlanStatus;
  note: string;
  tasks: KeptPlanTask[];
};

const slots: TaskSlot[] = ['interrupt', 'process', 'act'];
const isoAfter = (iso: string, seconds: number) =>
  new Date(new Date(iso).getTime() + seconds * 1000).toISOString();

export function createKeptPlan(
  session: Session,
  policy: PlanPolicy = LOCAL_PLAN_POLICY,
  now = new Date(),
): KeptPlan {
  const savedAt = now.toISOString();
  const generatedAt = session.generatedAt ?? session.startedAt;
  return {
    schemaVersion: PLAN_SCHEMA_VERSION,
    id: `plan-${session.interventionId ?? session.id}`,
    interventionId: session.interventionId ?? session.id,
    generatedAt,
    savedAt,
    lastActivityAt: savedAt,
    freshUntil: isoAfter(generatedAt, policy.freshDurationSeconds),
    hardExpiresAt: isoAfter(generatedAt, policy.hardExpirySeconds),
    status: classifyPlanAt(
      {
        generatedAt,
        freshUntil: isoAfter(generatedAt, policy.freshDurationSeconds),
        hardExpiresAt: isoAfter(generatedAt, policy.hardExpirySeconds),
      },
      now,
    ),
    note: session.note ?? '',
    tasks: session.tasks.map(task => ({
      id: task.id,
      slot: task.slot,
      kind:
        task.slot === 'interrupt'
          ? 'timer'
          : task.slot === 'process'
          ? 'vault'
          : 'action',
      title: task.title,
      text: task.text,
      checked: session.completed[task.slot],
      checkedAt: session.completed[task.slot] ? savedAt : null,
      timer:
        task.slot === 'interrupt'
          ? {
              durationSeconds: task.durationSeconds ?? 600,
              startedAt: null,
              endsAt: null,
            }
          : undefined,
      writingPrompt: task.writingPrompt,
    })),
  };
}

export function classifyPlanAt(
  plan: Pick<KeptPlan, 'generatedAt' | 'freshUntil' | 'hardExpiresAt'>,
  now = new Date(),
): 'active' | 'stale' | 'expired' {
  const time = now.getTime();
  if (time >= Date.parse(plan.hardExpiresAt)) return 'expired';
  if (time >= Date.parse(plan.freshUntil)) return 'stale';
  return 'active';
}

export function reconcilePlan(
  plan: KeptPlan,
  now = new Date(),
  deferExpiration = false,
): KeptPlan | null {
  if (plan.status === 'completed' || plan.status === 'closed') return null;
  const status = classifyPlanAt(plan, now);
  if (status === 'expired') return deferExpiration ? plan : null;
  return { ...plan, status };
}

export function updatePlanTask(
  plan: KeptPlan,
  slot: TaskSlot,
  checked: boolean,
  now = new Date(),
): KeptPlan {
  const timestamp = now.toISOString();
  const tasks = plan.tasks.map(task =>
    task.slot === slot
      ? { ...task, checked, checkedAt: checked ? timestamp : null }
      : task,
  );
  return {
    ...plan,
    tasks,
    lastActivityAt: timestamp,
    status: tasks.every(task => task.checked) ? 'completed' : plan.status,
  };
}

export function startPlanTimer(plan: KeptPlan, now = new Date()): KeptPlan {
  const task = plan.tasks.find(item => item.slot === 'interrupt');
  if (!task?.timer || task.timer.startedAt) return plan;
  const startedAt = now.toISOString();
  const timer = {
    ...task.timer,
    startedAt,
    endsAt: isoAfter(startedAt, task.timer.durationSeconds),
  };
  return {
    ...plan,
    lastActivityAt: startedAt,
    tasks: plan.tasks.map(item =>
      item.slot === 'interrupt' ? { ...item, timer } : item,
    ),
  };
}

export function timerRemainingSeconds(
  timer: PlanTimerState | undefined,
  now = new Date(),
): number | null {
  if (!timer?.endsAt) return null;
  return Math.max(
    0,
    Math.ceil((Date.parse(timer.endsAt) - now.getTime()) / 1000),
  );
}

export function isValidKeptPlan(value: unknown): value is KeptPlan {
  if (!value || typeof value !== 'object') return false;
  const plan = value as Partial<KeptPlan>;
  if (
    plan.schemaVersion !== PLAN_SCHEMA_VERSION ||
    typeof plan.id !== 'string' ||
    typeof plan.interventionId !== 'string' ||
    typeof plan.generatedAt !== 'string' ||
    typeof plan.savedAt !== 'string' ||
    typeof plan.lastActivityAt !== 'string' ||
    typeof plan.freshUntil !== 'string' ||
    typeof plan.hardExpiresAt !== 'string' ||
    typeof plan.note !== 'string' ||
    !['active', 'stale', 'completed', 'closed', 'expired'].includes(
      plan.status ?? '',
    ) ||
    !Array.isArray(plan.tasks) ||
    plan.tasks.length !== 3
  )
    return false;
  if (
    [plan.generatedAt, plan.savedAt, plan.freshUntil, plan.hardExpiresAt].some(
      item => Number.isNaN(Date.parse(item!)),
    )
  )
    return false;
  return plan.tasks.every(
    (task, index) =>
      task &&
      task.slot === slots[index] &&
      task.kind === (['timer', 'vault', 'action'] as const)[index] &&
      typeof task.id === 'string' &&
      typeof task.text === 'string' &&
      typeof task.checked === 'boolean' &&
      (task.checkedAt === null || typeof task.checkedAt === 'string') &&
      (index !== 0 ||
        (task.timer !== undefined &&
          Number.isInteger(task.timer.durationSeconds) &&
          task.timer.durationSeconds > 0 &&
          (task.timer.startedAt === null ||
            typeof task.timer.startedAt === 'string') &&
          (task.timer.endsAt === null ||
            typeof task.timer.endsAt === 'string'))),
  );
}

export function sessionFromKeptPlan(
  plan: KeptPlan,
  mode: Session['mode'],
): Session {
  return {
    id: plan.id,
    interventionId: plan.interventionId,
    generatedAt: plan.generatedAt,
    startedAt: plan.savedAt,
    mode,
    taskSetId: 'kept-plan-v1',
    note: plan.note,
    remote: false,
    tasks: plan.tasks.map(task => ({
      id: task.id,
      slot: task.slot,
      title: task.title,
      text: task.text,
      durationSeconds: task.timer?.durationSeconds,
      supportsWriting: task.kind === 'vault',
      writingPrompt: task.writingPrompt,
      replacementAllowed: false,
    })),
    completed: Object.fromEntries(
      plan.tasks.map(task => [task.slot, task.checked]),
    ) as Record<TaskSlot, boolean>,
  };
}
