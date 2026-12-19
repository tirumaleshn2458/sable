import {RenderedTask, SavedSequence} from '../domain/sequence/sequence.types';

type RecordRow = {plan_id: string; started_at: string; completed_at: string | null};
type VisitRow = {id: string; plan_id: string; visit_type: string; visited_at: string};
type CompletionRow = {
  plan_id: string;
  action_id: string;
  task_family_id: string;
  completed_at: string;
};

const mockStore = {
  records: new Map<string, RecordRow>(),
  visits: new Map<string, VisitRow>(),
  completions: new Map<string, CompletionRow>(),
  rejections: new Set<string>(),
  lastInteractionAt: null as string | null,
  activeSequence: null as SavedSequence | null,
};

const mockRows = (items: Record<string, unknown>[]) => ({
  length: items.length,
  item: (index: number) => items[index],
});

const mockExecuteSql = jest.fn(
  async (query: string, params: unknown[] = []): Promise<[{rows: ReturnType<typeof mockRows>}]> => {
    const sql = query.replace(/\s+/g, ' ').trim();
    if (sql.startsWith('INSERT OR IGNORE INTO profile_plan_records')) {
      const [planId, startedAt] = params as string[];
      if (!mockStore.records.has(planId)) {
        mockStore.records.set(planId, {
          plan_id: planId,
          started_at: startedAt,
          completed_at: null,
        });
      }
      return [{rows: mockRows([])}];
    }
    if (sql.startsWith('INSERT OR IGNORE INTO profile_plan_visits')) {
      const [id, planId, visitType, visitedAt] = params as string[];
      if (!mockStore.visits.has(id)) {
        mockStore.visits.set(id, {
          id,
          plan_id: planId,
          visit_type: visitType,
          visited_at: visitedAt,
        });
      }
      return [{rows: mockRows([])}];
    }
    if (sql.startsWith('INSERT INTO profile_plan_visits')) {
      const [id, planId, visitType, visitedAt] = params as string[];
      mockStore.visits.set(id, {
        id,
        plan_id: planId,
        visit_type: visitType,
        visited_at: visitedAt,
      });
      return [{rows: mockRows([])}];
    }
    if (sql.startsWith('INSERT OR REPLACE INTO profile_activity_state')) {
      mockStore.lastInteractionAt = params[0] as string;
      return [{rows: mockRows([])}];
    }
    if (sql.startsWith('SELECT last_interaction_at')) {
      return [{
        rows: mockRows(
          mockStore.lastInteractionAt
            ? [{last_interaction_at: mockStore.lastInteractionAt}]
            : [],
        ),
      }];
    }
    if (sql.startsWith('INSERT OR REPLACE INTO profile_task_completions')) {
      const [planId, actionId, taskFamilyId, completedAt] = params as string[];
      mockStore.completions.set(`${planId}:${actionId}`, {
        plan_id: planId,
        action_id: actionId,
        task_family_id: taskFamilyId,
        completed_at: completedAt,
      });
      return [{rows: mockRows([])}];
    }
    if (sql.startsWith('INSERT OR REPLACE INTO profile_task_rejections')) {
      const [planId, actionId] = params as string[];
      mockStore.rejections.add(`${planId}:${actionId}`);
      return [{rows: mockRows([])}];
    }
    if (sql.startsWith('DELETE FROM profile_task_completions')) {
      const [planId, actionId] = params as string[];
      mockStore.completions.delete(`${planId}:${actionId}`);
      return [{rows: mockRows([])}];
    }
    if (sql.startsWith('UPDATE profile_plan_records SET completed_at')) {
      const [completedAt, planId] = params as string[];
      const current = mockStore.records.get(planId);
      if (current) mockStore.records.set(planId, {...current, completed_at: completedAt});
      return [{rows: mockRows([])}];
    }
    if (sql.startsWith('SELECT plan_id,visited_at FROM profile_plan_visits')) {
      return [{rows: mockRows([...mockStore.visits.values()])}];
    }
    if (sql.startsWith('SELECT plan_id,completed_at FROM profile_plan_records')) {
      return [{rows: mockRows([...mockStore.records.values()])}];
    }
    if (sql.startsWith('SELECT c.plan_id')) {
      const rows = [...mockStore.completions.values()].map(item => ({
        ...item,
        rejected_action_id: mockStore.rejections.has(`${item.plan_id}:${item.action_id}`)
          ? item.action_id
          : null,
      }));
      return [{rows: mockRows(rows)}];
    }
    if (sql.startsWith('SELECT id,started_at,completed_at')) {
      return [{rows: mockRows([])}];
    }
    if (sql.startsWith('SELECT payload_json FROM active_sequence')) {
      return [{
        rows: mockRows(
          mockStore.activeSequence
            ? [{payload_json: JSON.stringify(mockStore.activeSequence)}]
            : [],
        ),
      }];
    }
    throw new Error(`Unhandled test SQL: ${sql}`);
  },
);

type TestDatabase = {
  executeSql: typeof mockExecuteSql;
  transaction<T>(work: (database: TestDatabase) => Promise<T>): Promise<T>;
};

const mockDatabase: TestDatabase = {
  executeSql: mockExecuteSql,
  transaction: async <T,>(work: (database: TestDatabase) => Promise<T>) =>
    work(mockDatabase),
};

let mockId = 0;
jest.mock('../storage/database', () => ({
  database: jest.fn(async () => mockDatabase),
  newId: jest.fn(async (prefix: string) => `${prefix}-${++mockId}`),
}));

import {
  getProfileActivitySummary,
  recordPlanCompleted,
  recordPlanResumed,
  recordPlanStarted,
  recordTaskCompletion,
  recordTaskRejected,
} from '../storage/profileActivityRepository';

const task = (actionId: string, taskFamilyId: string): RenderedTask => ({
  actionId,
  stage: 'reset',
  instruction: 'Put a glass of water within reach.',
  doneWhen: 'The glass is within reach.',
  mechanismId: 'physical_comfort',
  taskFamilyId,
  estimatedDurationSeconds: 30,
  matchedPreferenceIds: [],
  writing: {
    mode: 'none',
    typeId: null,
    scope: 'none',
    purpose: 'none',
    inputConfigId: null,
  },
  observableCompletion: true,
});

const sequence = (id: string): SavedSequence => {
  const savedAt = new Date(2026, 7, 3, 10).toISOString();
  const tasks: RenderedTask[] = [
    task(`${id}-reset`, 'physical_comfort'),
    {...task(`${id}-shift`, 'music'), stage: 'shift'},
    {...task(`${id}-forward`, 'reading'), stage: 'forward'},
  ];
  return {
    version: 1,
    activityPlanId: id,
    sessionId: `session-${id}`,
    sequenceId: `sequence-${id}`,
    sequenceSignature: `signature-${id}`,
    positiveLine: 'Missing them does not require action right now.',
    positiveLineSource: 'fallback',
    positiveLineGeneratedAt: savedAt,
    modelVersion: 'test-model',
    originalInput: 'A test input.',
    selectedMoment: 'miss_them',
    additionalContext: {},
    planStatus: 'active',
    savedAt,
    updatedAt: savedAt,
    tasks: tasks.map(item => ({...item, completed: false, completedAt: null})),
  };
};

describe('profile activity repository', () => {
  beforeEach(() => {
    mockStore.records.clear();
    mockStore.visits.clear();
    mockStore.completions.clear();
    mockStore.rejections.clear();
    mockStore.lastInteractionAt = null;
    mockStore.activeSequence = null;
    mockId = 0;
    mockExecuteSql.mockClear();
  });

  it('persists a start and only counts a saved-plan resume after 30 minutes idle', async () => {
    const plan = sequence('one');
    const started = new Date(2026, 7, 3, 10);
    await recordPlanStarted(plan, started);
    expect(await recordPlanResumed(plan, new Date(2026, 7, 3, 10, 29))).toBe(false);
    expect(await recordPlanResumed(plan, new Date(2026, 7, 3, 10, 59))).toBe(true);

    const summary = await getProfileActivitySummary(new Date(2026, 7, 3, 12));
    expect(summary.visitTotals.all).toBe(2);

    // Profile/Vault/Settings navigation has no repository write event, so rereads
    // reconstruct the same total from SQLite rather than counting screen opens.
    const afterNavigation = await getProfileActivitySummary(new Date(2026, 7, 3, 12));
    expect(afterNavigation.visitTotals.all).toBe(2);
  });

  it('reconstructs completion, saved-plan, and family metrics from persisted rows', async () => {
    const completed = sequence('completed');
    const unfinished = sequence('unfinished');
    await recordPlanStarted(completed, new Date(2026, 7, 3, 9));
    await recordPlanStarted(unfinished, new Date(2026, 7, 4, 9));
    await recordTaskCompletion(completed, completed.tasks[0], true);
    await recordTaskCompletion(completed, completed.tasks[1], true);
    await recordTaskRejected(completed, completed.tasks[1].actionId);
    await recordPlanCompleted(completed, new Date(2026, 7, 3, 9, 10));
    mockStore.activeSequence = unfinished;

    const firstRead = await getProfileActivitySummary(new Date(2026, 7, 5, 9));
    const restartRead = await getProfileActivitySummary(new Date(2026, 7, 5, 9));
    expect(restartRead).toEqual(firstRead);
    expect(restartRead.plansCompleted).toBe(1);
    expect(restartRead.savedPlans).toBe(1);
    expect(restartRead.activitiesCompletedMost).toEqual([
      {taskFamilyId: 'physical_comfort', label: 'Breathing resets', count: 1},
    ]);
  });
});
