import {
  Mode,
  Session,
  Task,
  TaskSlot,
} from '../domain/intervention/intervention.types';
import { database, newId } from './database';
import { isValidKeptPlan, KeptPlan } from '../domain/plan/keptPlan';
import * as Keychain from 'react-native-keychain';
import {
  QuestionnaireProfile,
  SableProfile,
} from '../domain/questionnaire/questionnaire.types';
import {PreferenceProfile} from '../domain/profile/preferenceProfile.types';
import {
  migrateQuestionnaireProfileToV2,
  sanitizePreferenceProfile,
} from '../domain/profile/profileMigration';
import {
  EMPTY_TASK_HISTORY,
  SavedSequence,
  TaskHistory,
} from '../domain/sequence/sequence.types';

const VAULT_SERVICE_PREFIX = 'com.sable.mobile.vault.';
export type Settings = {
  ageConfirmedAt?: string;
  under18?: boolean;
  countryCode?: string;
  privacyConsentVersion?: string;
  cueCompleted: boolean;
  questionnaireProfile?: QuestionnaireProfile;
  /** Questionnaire v2. Custom "Other" text stays inside this local record. */
  preferenceProfile?: PreferenceProfile;
  compiledProfile?: SableProfile;
  taskHistory?: TaskHistory;
  welcomeCompletedAt?: string;
  safetyNoticeVersion?: string;
  questionnaireIntroSeen?: boolean;
};
export type VaultEntry = {
  id: string;
  sessionId: string;
  createdAt: string;
  mode: Mode;
  text: string;
  entryType?: 'embedded_writing';
  taskType?: string;
  taskId?: string;
  sequenceId?: string;
};
export type LocalSession = {
  id: string;
  startedAt: string;
  completedAt?: string;
  mode: Mode;
  completed: Record<TaskSlot, boolean>;
  tasks: Task[];
};
const defaults: Settings = { cueCompleted: false };
export async function getSettings(): Promise<Settings> {
  const db = await database();
  const [r] = await db.executeSql('SELECT key,value FROM settings');
  const out = { ...defaults } as Record<string, unknown>;
  for (let i = 0; i < r.rows.length; i++) {
    const row = r.rows.item(i);
    out[row.key] = JSON.parse(row.value);
  }
  return out as Settings;
}
export async function setSetting(
  key: keyof Settings,
  value: unknown,
): Promise<void> {
  const db = await database();
  await db.executeSql(
    'INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)',
    [key, JSON.stringify(value)],
  );
}
export async function recordOpen(): Promise<void> {
  const db = await database();
  await db.executeSql('INSERT INTO open_events (id,opened_at) VALUES (?,?)', [
    await newId('open'),
    new Date().toISOString(),
  ]);
}
const parseTasks = (value: unknown): Task[] => {
  if (typeof value !== 'string') return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};
const localSession = (x: Record<string, never>): LocalSession => ({
  id: x.id,
  startedAt: x.started_at,
  completedAt: x.completed_at ?? undefined,
  mode: x.mode,
  completed: {
    interrupt: !!x.interrupt_completed,
    process: !!x.process_completed,
    act: !!x.act_completed,
  },
  tasks: parseTasks(x.tasks_json),
});
export async function createSession(session: Session): Promise<void> {
  const db = await database();
  await db.executeSql(
    'INSERT INTO sessions (id,started_at,mode,task_set_id,tasks_json) VALUES (?,?,?,?,?)',
    [
      session.id,
      session.startedAt,
      session.mode,
      session.taskSetId,
      JSON.stringify(session.tasks),
    ],
  );
}
export async function updateSessionTask(
  sessionId: string,
  slot: TaskSlot,
  completed: boolean,
): Promise<void> {
  const column: Record<TaskSlot, string> = {
    interrupt: 'interrupt_completed',
    process: 'process_completed',
    act: 'act_completed',
  };
  const db = await database();
  const session = await getSession(sessionId);
  const tasks =
    session?.tasks.map(task =>
      task.slot === slot ? { ...task, completed } : task,
    ) ?? [];
  await db.executeSql(
    `UPDATE sessions SET ${column[slot]}=?,tasks_json=? WHERE id=?`,
    [+completed, JSON.stringify(tasks), sessionId],
  );
}
export async function replaceSessionTask(
  sessionId: string,
  slot: TaskSlot,
  task: Task,
): Promise<void> {
  const db = await database();
  const session = await getSession(sessionId);
  const tasks =
    session?.tasks.map(item => (item.slot === slot ? task : item)) ?? [];
  await db.executeSql('UPDATE sessions SET tasks_json=? WHERE id=?', [
    JSON.stringify(tasks),
    sessionId,
  ]);
}
export async function finishSession(session: Session): Promise<void> {
  const db = await database();
  const tasks = session.tasks.map(task => ({
    ...task,
    completed: session.completed[task.slot],
  }));
  await db.executeSql(
    'UPDATE sessions SET completed_at=?,interrupt_completed=?,process_completed=?,act_completed=?,tasks_json=? WHERE id=?',
    [
      new Date().toISOString(),
      +session.completed.interrupt,
      +session.completed.process,
      +session.completed.act,
      JSON.stringify(tasks),
      session.id,
    ],
  );
}
export async function listSessions(): Promise<LocalSession[]> {
  const db = await database();
  const [r] = await db.executeSql(
    'SELECT id,started_at,completed_at,mode,interrupt_completed,process_completed,act_completed,tasks_json FROM sessions ORDER BY started_at DESC',
  );
  const rows: LocalSession[] = [];
  for (let i = 0; i < r.rows.length; i++)
    rows.push(localSession(r.rows.item(i)));
  return rows;
}
export async function getSession(
  id: string,
): Promise<LocalSession | undefined> {
  const db = await database();
  const [r] = await db.executeSql(
    'SELECT id,started_at,completed_at,mode,interrupt_completed,process_completed,act_completed,tasks_json FROM sessions WHERE id=?',
    [id],
  );
  return r.rows.length ? localSession(r.rows.item(0)) : undefined;
}
export async function saveVaultEntry(
  session: Session,
  text: string,
): Promise<VaultEntry> {
  const entry = {
    id: await newId('vault'),
    sessionId: session.id,
    createdAt: new Date().toISOString(),
    mode: session.mode,
    text,
  };
  await saveEncryptedVaultEntry({
    id: entry.id,
    sessionId: entry.sessionId,
    createdAt: entry.createdAt,
    mode: entry.mode,
    text: entry.text,
    entryType: 'embedded_writing',
    taskType: 'legacy_writing',
  });
  return entry;
}

export async function saveEncryptedVaultEntry(entry: VaultEntry): Promise<void> {
  const service = `${VAULT_SERVICE_PREFIX}${entry.id}`;
  await Keychain.setGenericPassword('vault', entry.text, {
    service,
    accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  const db = await database();
  try {
    await db.executeSql(
      'INSERT OR REPLACE INTO vault_v2 (id,entry_type,task_type,created_at,task_id,sequence_id,secure_service) VALUES (?,?,?,?,?,?,?)',
      [
        entry.id,
        entry.entryType ?? 'embedded_writing',
        entry.taskType ?? 'practical_note',
        entry.createdAt,
        entry.taskId ?? null,
        entry.sequenceId ?? entry.sessionId,
        service,
      ],
    );
  } catch (error) {
    await Keychain.resetGenericPassword({service});
    throw error;
  }
}

export async function migrateLegacyVaultEntries(): Promise<void> {
  const db = await database();
  const [legacy] = await db.executeSql(
    'SELECT id,session_id,created_at,mode,text FROM vault ORDER BY created_at',
  );
  for (let i = 0; i < legacy.rows.length; i++) {
    const item = legacy.rows.item(i);
    try {
      await saveEncryptedVaultEntry({
        id: item.id,
        sessionId: item.session_id,
        createdAt: item.created_at,
        mode: item.mode,
        text: item.text,
        entryType: 'embedded_writing',
        taskType: 'legacy_writing',
      });
      await db.executeSql('DELETE FROM vault WHERE id=?', [item.id]);
    } catch {
      // Keep the legacy row if secure migration is unavailable; never discard content.
    }
  }
}
export async function listVault(): Promise<VaultEntry[]> {
  const db = await database();
  const [secureResult] = await db.executeSql(
    'SELECT id,entry_type,task_type,created_at,task_id,sequence_id,secure_service FROM vault_v2 ORDER BY created_at DESC',
  );
  const secureRows: VaultEntry[] = [];
  for (let i = 0; i < secureResult.rows.length; i++) {
    const item = secureResult.rows.item(i);
    const value = await Keychain.getGenericPassword({service: item.secure_service});
    if (!value) continue;
    secureRows.push({
      id: item.id,
      sessionId: item.sequence_id ?? '',
      createdAt: item.created_at,
      mode: 'other',
      text: value.password,
      entryType: 'embedded_writing',
      taskType: item.task_type,
      taskId: item.task_id ?? undefined,
      sequenceId: item.sequence_id ?? undefined,
    });
  }
  const [r] = await db.executeSql(
    'SELECT id,session_id,created_at,mode,text FROM vault ORDER BY created_at DESC',
  );
  const rows: VaultEntry[] = [];
  for (let i = 0; i < r.rows.length; i++) {
    const x = r.rows.item(i);
    rows.push({
      id: x.id,
      sessionId: x.session_id,
      createdAt: x.created_at,
      mode: x.mode,
      text: x.text,
    });
  }
  return [...secureRows, ...rows].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}
export async function deleteVaultEntry(id: string): Promise<void> {
  const db = await database();
  const [secure] = await db.executeSql(
    'SELECT secure_service FROM vault_v2 WHERE id=?',
    [id],
  );
  if (secure.rows.length) {
    await Keychain.resetGenericPassword({
      service: secure.rows.item(0).secure_service,
    });
    await db.executeSql('DELETE FROM vault_v2 WHERE id=?', [id]);
  }
  await db.executeSql('DELETE FROM vault WHERE id=?', [id]);
}
export async function deleteVault(): Promise<void> {
  const db = await database();
  const [secure] = await db.executeSql('SELECT secure_service FROM vault_v2');
  for (let i = 0; i < secure.rows.length; i++) {
    await Keychain.resetGenericPassword({
      service: secure.rows.item(i).secure_service,
    });
  }
  await db.executeSql('DELETE FROM vault_v2');
  await db.executeSql('DELETE FROM vault');
}
export async function deleteAllLocalData(): Promise<void> {
  await deleteVault();
  const db = await database();
  await db.transaction(async tx => {
    for (const table of [
      'sessions',
      'open_events',
      'active_timer',
      'kept_plan',
      'active_sequence',
      'profile_plan_records',
      'profile_plan_visits',
      'profile_task_completions',
      'profile_task_rejections',
      'profile_activity_state',
      'settings',
    ])
      await tx.executeSql(`DELETE FROM ${table}`);
  });
}
export async function sessionStarts(): Promise<string[]> {
  const db = await database();
  const [r] = await db.executeSql(
    'SELECT started_at FROM sessions ORDER BY started_at',
  );
  const values: string[] = [];
  for (let i = 0; i < r.rows.length; i++)
    values.push(r.rows.item(i).started_at);
  return values;
}
export async function openDates(): Promise<string[]> {
  const db = await database();
  const [r] = await db.executeSql('SELECT opened_at FROM open_events');
  const values: string[] = [];
  for (let i = 0; i < r.rows.length; i++) values.push(r.rows.item(i).opened_at);
  return values;
}
export async function saveTimer(
  taskId: string,
  durationSeconds: number,
): Promise<void> {
  const db = await database();
  await db.executeSql(
    'INSERT OR REPLACE INTO active_timer (task_id,started_at,duration_seconds) VALUES (?,?,?)',
    [taskId, Date.now(), durationSeconds],
  );
}
export async function loadTimer(
  taskId: string,
): Promise<
  { taskId: string; startedAt: number; durationSeconds: number } | undefined
> {
  const db = await database();
  const [r] = await db.executeSql(
    'SELECT * FROM active_timer WHERE task_id=?',
    [taskId],
  );
  if (!r.rows.length) return;
  const x = r.rows.item(0);
  return {
    taskId: x.task_id,
    startedAt: x.started_at,
    durationSeconds: x.duration_seconds,
  };
}
export async function clearTimer(taskId: string): Promise<void> {
  const db = await database();
  await db.executeSql('DELETE FROM active_timer WHERE task_id=?', [taskId]);
}
export async function keepPlan(plan: KeptPlan): Promise<void> {
  if (!isValidKeptPlan(plan)) throw new Error('invalid_plan');
  const db = await database();
  await db.transaction(async tx => {
    await tx.executeSql(
      'INSERT OR REPLACE INTO kept_plan (singleton_id,payload_json) VALUES (1,?)',
      [JSON.stringify(plan)],
    );
  });
}
export async function getKeptPlan(): Promise<KeptPlan | undefined> {
  const db = await database();
  const [r] = await db.executeSql(
    'SELECT payload_json FROM kept_plan WHERE singleton_id=1',
  );
  if (!r.rows.length) return;
  const value = r.rows.item(0).payload_json;
  try {
    const parsed = JSON.parse(value);
    if (isValidKeptPlan(parsed)) return parsed;
  } catch {}
  await removeKeptPlan();
  return;
}
export async function removeKeptPlan(): Promise<void> {
  const db = await database();
  await db.executeSql('DELETE FROM kept_plan WHERE singleton_id=1');
}
export const completedCount = (done: Record<TaskSlot, boolean>) =>
  Object.values(done).filter(Boolean).length;

export async function getQuestionnaireProfile(): Promise<
  QuestionnaireProfile | undefined
> {
  return (await getSettings()).questionnaireProfile;
}

export async function saveQuestionnaireProfile(
  profile: QuestionnaireProfile,
): Promise<void> {
  await setSetting('questionnaireProfile', profile);
}

/**
 * Reads the v2 preference profile.
 *
 * Returns null rather than throwing when nothing usable is stored, because
 * every caller treats "no profile" as "show the user everything". A v1
 * questionnaire is migrated on first read and the result is persisted once, so
 * nobody is forced to retake the questionnaire.
 */
export async function getPreferenceProfile(): Promise<PreferenceProfile | null> {
  try {
    const settings = await getSettings();
    const stored = sanitizePreferenceProfile(settings.preferenceProfile);
    if (stored) return stored;
    if (!settings.questionnaireProfile) return null;
    const migrated = migrateQuestionnaireProfileToV2(settings.questionnaireProfile);
    await setSetting('preferenceProfile', migrated).catch(() => {});
    return migrated;
  } catch {
    return null;
  }
}

export async function savePreferenceProfile(
  profile: PreferenceProfile,
): Promise<void> {
  await setSetting('preferenceProfile', profile);
}

export async function getCompiledProfile(): Promise<SableProfile | undefined> {
  return (await getSettings()).compiledProfile;
}

export async function saveCompiledProfile(profile: SableProfile): Promise<void> {
  await setSetting('compiledProfile', profile);
}

export async function getTaskHistory(): Promise<TaskHistory> {
  const stored = (await getSettings()).taskHistory;
  return stored
    ? {
        ...EMPTY_TASK_HISTORY,
        ...stored,
        recentTasks: stored.recentTasks ?? [],
      }
    : EMPTY_TASK_HISTORY;
}

const bounded = (items: string[], maximum: number) =>
  [...new Set(items)].slice(-maximum);

export async function saveTaskHistory(history: TaskHistory): Promise<void> {
  await setSetting('taskHistory', {
    recentTasks: history.recentTasks.slice(-15),
    recentActionIds: bounded(history.recentActionIds, 20),
    recentMechanismIds: bounded(history.recentMechanismIds, 15),
    recentTaskFamilyIds: bounded(history.recentTaskFamilyIds, 15),
    recentSequenceSignatures: bounded(history.recentSequenceSignatures, 10),
    dislikedActionIds: bounded(history.dislikedActionIds, 200),
  });
}

export async function saveActiveSequence(sequence: SavedSequence): Promise<void> {
  const db = await database();
  await db.executeSql(
    'INSERT OR REPLACE INTO active_sequence (singleton_id,payload_json) VALUES (1,?)',
    [JSON.stringify(sequence)],
  );
}

export async function getActiveSequence(): Promise<SavedSequence | undefined> {
  const db = await database();
  const [result] = await db.executeSql(
    'SELECT payload_json FROM active_sequence WHERE singleton_id=1',
  );
  if (!result.rows.length) return;
  try {
    const value = JSON.parse(result.rows.item(0).payload_json) as SavedSequence;
    if (value.version === 1 && value.tasks.length === 3) {
      const generatedAt = value.generatedAt ?? value.savedAt;
      const expiryBase = Date.parse(generatedAt);
      return {
        ...value,
        positiveLine: value.positiveLine ?? '',
        positiveLineSource: value.positiveLineSource ?? 'fallback',
        positiveLineGeneratedAt: value.positiveLineGeneratedAt ?? generatedAt,
        modelVersion: value.modelVersion ?? 'legacy_saved_sequence',
        originalInput: value.originalInput ?? '',
        selectedMoment: value.selectedMoment ?? 'other',
        additionalContext: value.additionalContext ?? {},
        planStatus: value.planStatus ?? 'active',
        expiresAt:
          value.expiresAt ??
          (Number.isFinite(expiryBase)
            ? new Date(expiryBase + 60 * 60 * 1000).toISOString()
            : null),
        tasks: value.tasks.map(task => ({
          ...task,
          matchedPreferenceIds: task.matchedPreferenceIds ?? [],
          taskStatus:
            task.taskStatus ?? (task.completed ? 'completed' : 'pending'),
        })),
      };
    }
  } catch {}
  await clearActiveSequence();
  return;
}

export async function clearActiveSequence(): Promise<void> {
  const db = await database();
  await db.executeSql('DELETE FROM active_sequence WHERE singleton_id=1');
}
