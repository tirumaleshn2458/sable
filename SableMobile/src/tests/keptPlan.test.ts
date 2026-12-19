import {
  classifyPlanAt,
  createKeptPlan,
  isValidKeptPlan,
  reconcilePlan,
  sessionFromKeptPlan,
  startPlanTimer,
  timerRemainingSeconds,
  updatePlanTask,
} from '../domain/plan/keptPlan';
import { LOCAL_PLAN_POLICY } from '../config/planPolicy';
import { Session } from '../domain/intervention/intervention.types';

const generated = new Date('2026-07-24T12:00:00.000Z');
const session: Session = {
  id: 'session-1',
  interventionId: 'intervention-1',
  generatedAt: generated.toISOString(),
  startedAt: generated.toISOString(),
  mode: 'other',
  taskSetId: 'test',
  note: 'Pause before acting.',
  remote: false,
  tasks: [
    {
      id: 'task-1',
      slot: 'interrupt',
      title: 'Pause',
      text: 'Wait ten minutes.',
      durationSeconds: 600,
    },
    {
      id: 'task-2',
      slot: 'process',
      title: 'Write',
      text: 'Put the message in the vault.',
      writingPrompt: 'Write it here.',
    },
    {
      id: 'task-3',
      slot: 'act',
      title: 'Act',
      text: 'Put the phone down.',
    },
  ],
  completed: { interrupt: false, process: false, act: false },
};

const plan = () => createKeptPlan(session, LOCAL_PLAN_POLICY, generated);

describe('kept plan lifecycle', () => {
  test('creates schema version one', () => {
    expect(plan().schemaVersion).toBe(1);
  });

  test('uses the intervention id for identity', () => {
    expect(plan().interventionId).toBe('intervention-1');
  });

  test('keeps exactly three tasks', () => {
    expect(plan().tasks).toHaveLength(3);
  });

  test('keeps fixed slot order', () => {
    expect(plan().tasks.map(task => task.slot)).toEqual([
      'interrupt',
      'process',
      'act',
    ]);
  });

  test('maps fixed task kinds', () => {
    expect(plan().tasks.map(task => task.kind)).toEqual([
      'timer',
      'vault',
      'action',
    ]);
  });

  test('sets a two hour fresh boundary', () => {
    expect(plan().freshUntil).toBe('2026-07-24T14:00:00.000Z');
  });

  test('sets a twenty-four hour hard expiry', () => {
    expect(plan().hardExpiresAt).toBe('2026-07-25T12:00:00.000Z');
  });

  test('classifies a new plan active', () => {
    expect(classifyPlanAt(plan(), generated)).toBe('active');
  });

  test('classifies the fresh boundary stale', () => {
    expect(classifyPlanAt(plan(), new Date('2026-07-24T14:00:00.000Z'))).toBe(
      'stale',
    );
  });

  test('classifies the hard boundary expired', () => {
    expect(classifyPlanAt(plan(), new Date('2026-07-25T12:00:00.000Z'))).toBe(
      'expired',
    );
  });

  test('reconciles a stale plan without deleting it', () => {
    expect(
      reconcilePlan(plan(), new Date('2026-07-24T15:00:00.000Z'))?.status,
    ).toBe('stale');
  });

  test('removes an expired plan', () => {
    expect(
      reconcilePlan(plan(), new Date('2026-07-25T12:00:00.000Z')),
    ).toBeNull();
  });

  test('defers expiry while the plan is visible', () => {
    expect(
      reconcilePlan(plan(), new Date('2026-07-25T12:00:00.000Z'), true),
    ).not.toBeNull();
  });

  test('checks one task and records its time', () => {
    const next = updatePlanTask(plan(), 'act', true, generated);
    expect(next.tasks[2]).toMatchObject({
      checked: true,
      checkedAt: generated.toISOString(),
    });
  });

  test('unchecking clears checked time', () => {
    const checked = updatePlanTask(plan(), 'act', true, generated);
    expect(
      updatePlanTask(checked, 'act', false, generated).tasks[2].checkedAt,
    ).toBeNull();
  });

  test('completing all tasks completes the plan', () => {
    let next = updatePlanTask(plan(), 'interrupt', true, generated);
    next = updatePlanTask(next, 'process', true, generated);
    next = updatePlanTask(next, 'act', true, generated);
    expect(next.status).toBe('completed');
  });

  test('starts a timer once', () => {
    const started = startPlanTimer(plan(), generated);
    expect(started.tasks[0].timer?.endsAt).toBe('2026-07-24T12:10:00.000Z');
    expect(startPlanTimer(started, new Date(generated.getTime() + 1000))).toBe(
      started,
    );
  });

  test('derives remaining timer time from the clock', () => {
    const started = startPlanTimer(plan(), generated);
    expect(
      timerRemainingSeconds(
        started.tasks[0].timer,
        new Date('2026-07-24T12:04:30.000Z'),
      ),
    ).toBe(330);
  });

  test('timer reaches zero without completing its task', () => {
    const started = startPlanTimer(plan(), generated);
    expect(
      timerRemainingSeconds(
        started.tasks[0].timer,
        new Date('2026-07-24T12:11:00.000Z'),
      ),
    ).toBe(0);
    expect(started.tasks[0].checked).toBe(false);
  });

  test('round trips through the session adapter', () => {
    const restored = sessionFromKeptPlan(plan(), 'other');
    expect(restored.tasks.map(task => task.id)).toEqual([
      'task-1',
      'task-2',
      'task-3',
    ]);
  });

  test('accepts a valid persisted plan', () => {
    expect(isValidKeptPlan(plan())).toBe(true);
  });

  test('rejects a plan with the wrong schema', () => {
    expect(isValidKeptPlan({ ...plan(), schemaVersion: 2 })).toBe(false);
  });

  test('rejects reordered fixed slots', () => {
    const invalid = plan();
    invalid.tasks = [invalid.tasks[1], invalid.tasks[0], invalid.tasks[2]];
    expect(isValidKeptPlan(invalid)).toBe(false);
  });
});
