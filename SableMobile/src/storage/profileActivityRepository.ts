import {
  buildProfileActivitySummary,
  ProfileActivitySource,
  ProfileActivitySummary,
  shouldRecordPlanResume,
  StoredTaskCompletion,
} from '../domain/activity/profileActivity';
import {RenderedTask, SavedSequence} from '../domain/sequence/sequence.types';
import {database, newId, SableDatabase} from './database';

export const activityPlanId = (sequence: SavedSequence) =>
  sequence.activityPlanId ?? sequence.sequenceId;

const timestamp = (date: Date) => date.toISOString();

const touch = async (db: SableDatabase, at: Date) => {
  await db.executeSql(
    'INSERT OR REPLACE INTO profile_activity_state (singleton_id,last_interaction_at) VALUES (1,?)',
    [timestamp(at)],
  );
};

export async function recordPlanStarted(
  sequence: SavedSequence,
  at = new Date(),
): Promise<void> {
  const db = await database();
  const planId = activityPlanId(sequence);
  await db.transaction(async tx => {
    await tx.executeSql(
      'INSERT OR IGNORE INTO profile_plan_records (plan_id,started_at) VALUES (?,?)',
      [planId, timestamp(at)],
    );
    await tx.executeSql(
      'INSERT OR IGNORE INTO profile_plan_visits (id,plan_id,visit_type,visited_at) VALUES (?,?,?,?)',
      [`start-${planId}`, planId, 'start', timestamp(at)],
    );
    await touch(tx, at);
  });
}

export async function recordPlanResumed(
  sequence: SavedSequence,
  at = new Date(),
): Promise<boolean> {
  const db = await database();
  const planId = activityPlanId(sequence);
  return db.transaction(async tx => {
    await tx.executeSql(
      'INSERT OR IGNORE INTO profile_plan_records (plan_id,started_at) VALUES (?,?)',
      [planId, sequence.savedAt],
    );
    const [state] = await tx.executeSql(
      'SELECT last_interaction_at FROM profile_activity_state WHERE singleton_id=1',
    );
    const lastValue = state.rows.length
      ? Date.parse(state.rows.item(0).last_interaction_at)
      : Number.NaN;
    const shouldRecord = shouldRecordPlanResume(
      Number.isFinite(lastValue) ? lastValue : null,
      at.getTime(),
    );
    if (shouldRecord) {
      await tx.executeSql(
        'INSERT INTO profile_plan_visits (id,plan_id,visit_type,visited_at) VALUES (?,?,?,?)',
        [await newId('resume'), planId, 'resume', timestamp(at)],
      );
    }
    await touch(tx, at);
    return shouldRecord;
  });
}

export async function recordPlanInteraction(at = new Date()): Promise<void> {
  await touch(await database(), at);
}

export async function recordTaskCompletion(
  sequence: SavedSequence,
  task: RenderedTask,
  completed: boolean,
  at = new Date(),
): Promise<void> {
  const db = await database();
  const planId = activityPlanId(sequence);
  await db.transaction(async tx => {
    if (completed) {
      await tx.executeSql(
        'INSERT OR REPLACE INTO profile_task_completions (plan_id,action_id,task_family_id,completed_at) VALUES (?,?,?,?)',
        [planId, task.actionId, task.taskFamilyId, timestamp(at)],
      );
    } else {
      await tx.executeSql(
        'DELETE FROM profile_task_completions WHERE plan_id=? AND action_id=?',
        [planId, task.actionId],
      );
    }
    await touch(tx, at);
  });
}

export async function recordTaskRejected(
  sequence: SavedSequence,
  actionId: string,
  at = new Date(),
): Promise<void> {
  const db = await database();
  const planId = activityPlanId(sequence);
  await db.transaction(async tx => {
    await tx.executeSql(
      'INSERT OR REPLACE INTO profile_task_rejections (plan_id,action_id,rejected_at) VALUES (?,?,?)',
      [planId, actionId, timestamp(at)],
    );
    await tx.executeSql(
      'DELETE FROM profile_task_completions WHERE plan_id=? AND action_id=?',
      [planId, actionId],
    );
    await touch(tx, at);
  });
}

export async function recordPlanCompleted(
  sequence: SavedSequence,
  at = new Date(),
): Promise<void> {
  const db = await database();
  const planId = activityPlanId(sequence);
  await db.transaction(async tx => {
    await tx.executeSql(
      'INSERT OR IGNORE INTO profile_plan_records (plan_id,started_at) VALUES (?,?)',
      [planId, sequence.savedAt],
    );
    await tx.executeSql(
      'UPDATE profile_plan_records SET completed_at=? WHERE plan_id=?',
      [timestamp(at), planId],
    );
    await touch(tx, at);
  });
}

const readActiveSequence = async (
  db: SableDatabase,
): Promise<SavedSequence | undefined> => {
  const [result] = await db.executeSql(
    'SELECT payload_json FROM active_sequence WHERE singleton_id=1',
  );
  if (!result.rows.length) return undefined;
  try {
    const value = JSON.parse(result.rows.item(0).payload_json) as SavedSequence;
    return value.version === 1 && value.tasks.length === 3 ? value : undefined;
  } catch {
    return undefined;
  }
};

export async function getProfileActivitySource(): Promise<ProfileActivitySource> {
  const db = await database();
  const [visitRows] = await db.executeSql(
    'SELECT plan_id,visited_at FROM profile_plan_visits ORDER BY visited_at',
  );
  const [recordRows] = await db.executeSql(
    'SELECT plan_id,completed_at FROM profile_plan_records',
  );
  const [completionRows] = await db.executeSql(
    'SELECT c.plan_id,c.action_id,c.task_family_id,c.completed_at,r.action_id AS rejected_action_id FROM profile_task_completions c LEFT JOIN profile_task_rejections r ON r.plan_id=c.plan_id AND r.action_id=c.action_id',
  );
  const [legacyRows] = await db.executeSql(
    'SELECT id,started_at,completed_at,interrupt_completed,process_completed,act_completed FROM sessions ORDER BY started_at',
  );
  const recordedPlanIds = new Set<string>();
  const completedPlanIds: string[] = [];
  for (let index = 0; index < recordRows.rows.length; index++) {
    const row = recordRows.rows.item(index);
    recordedPlanIds.add(row.plan_id);
    if (row.completed_at) completedPlanIds.push(row.plan_id);
  }
  const visitTimestamps: number[] = [];
  for (let index = 0; index < visitRows.rows.length; index++) {
    const value = Date.parse(visitRows.rows.item(index).visited_at);
    if (Number.isFinite(value)) visitTimestamps.push(value);
  }
  for (let index = 0; index < legacyRows.rows.length; index++) {
    const row = legacyRows.rows.item(index);
    if (!recordedPlanIds.has(row.id)) {
      const value = Date.parse(row.started_at);
      if (Number.isFinite(value)) visitTimestamps.push(value);
    }
    if (
      row.completed_at &&
      row.interrupt_completed &&
      row.process_completed &&
      row.act_completed
    ) {
      completedPlanIds.push(`legacy-${row.id}`);
    }
  }
  const taskCompletions: StoredTaskCompletion[] = [];
  for (let index = 0; index < completionRows.rows.length; index++) {
    const row = completionRows.rows.item(index);
    const completedAt = Date.parse(row.completed_at);
    if (!Number.isFinite(completedAt)) continue;
    taskCompletions.push({
      planId: row.plan_id,
      actionId: row.action_id,
      taskFamilyId: row.task_family_id,
      completedAt,
      rejected: !!row.rejected_action_id,
    });
  }
  const active = await readActiveSequence(db);
  const savedPlans = active && active.tasks.some(task => !task.completed) ? 1 : 0;
  return {visitTimestamps, completedPlanIds, savedPlans, taskCompletions};
}

export async function getProfileActivitySummary(
  now = new Date(),
): Promise<ProfileActivitySummary> {
  return buildProfileActivitySummary(await getProfileActivitySource(), now);
}

export async function clearProfileActivity(): Promise<void> {
  const db = await database();
  await db.transaction(async tx => {
    for (const table of [
      'profile_plan_records',
      'profile_plan_visits',
      'profile_task_completions',
      'profile_task_rejections',
      'profile_activity_state',
    ]) {
      await tx.executeSql(`DELETE FROM ${table}`);
    }
  });
}
