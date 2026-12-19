import {
  open,
  NitroSQLiteConnection,
  QueryResultRow,
  SQLiteValue,
} from 'react-native-nitro-sqlite';

type Rows = { length: number; item(index: number): Record<string, never> };
type Result = { rows: Rows };
type Executor = {
  executeAsync<Row extends QueryResultRow = QueryResultRow>(
    query: string,
    params?: SQLiteValue[],
  ): Promise<{
    rows: { length: number; item(index: number): Row | undefined };
  }>;
  transaction?<T>(work: (tx: Executor) => Promise<T>): Promise<T>;
};
export type SableDatabase = {
  executeSql(query: string, params?: SQLiteValue[]): Promise<[Result]>;
  transaction<T>(work: (tx: SableDatabase) => Promise<T>): Promise<T>;
};
let connection: NitroSQLiteConnection | undefined;
const adapt = (executor: Executor): SableDatabase => ({
  async executeSql(query, params = []) {
    const result = await executor.executeAsync(query, params);
    return [
      {
        rows: {
          length: result.rows.length,
          item: index =>
            (result.rows.item(index) ?? {}) as Record<string, never>,
        },
      },
    ];
  },
  async transaction(work) {
    if (executor.transaction)
      return executor.transaction(tx => work(adapt(tx)));
    return work(adapt(executor));
  },
});
export async function database(): Promise<SableDatabase> {
  connection ??= open({ name: 'sable.db' });
  return adapt(connection);
}
export async function migrate(): Promise<void> {
  const db = await database();
  await db.transaction(async tx => {
    await tx.executeSql(
      'CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)',
    );
    await tx.executeSql(
      "CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY NOT NULL, started_at TEXT NOT NULL, completed_at TEXT, mode TEXT NOT NULL, task_set_id TEXT NOT NULL, interrupt_completed INTEGER NOT NULL DEFAULT 0, process_completed INTEGER NOT NULL DEFAULT 0, act_completed INTEGER NOT NULL DEFAULT 0, tasks_json TEXT NOT NULL DEFAULT '[]')",
    );
    const [columns] = await tx.executeSql('PRAGMA table_info(sessions)');
    let hasTasks = false;
    for (let i = 0; i < columns.rows.length; i++) {
      const row = columns.rows.item(i) as unknown as { name?: string };
      if (row.name === 'tasks_json') hasTasks = true;
    }
    if (!hasTasks)
      await tx.executeSql(
        "ALTER TABLE sessions ADD COLUMN tasks_json TEXT NOT NULL DEFAULT '[]'",
      );
    await tx.executeSql(
      'CREATE TABLE IF NOT EXISTS vault (id TEXT PRIMARY KEY NOT NULL, session_id TEXT NOT NULL, created_at TEXT NOT NULL, mode TEXT NOT NULL, text TEXT NOT NULL)',
    );
    await tx.executeSql(
      'CREATE TABLE IF NOT EXISTS open_events (id TEXT PRIMARY KEY NOT NULL, opened_at TEXT NOT NULL)',
    );
    await tx.executeSql(
      'CREATE TABLE IF NOT EXISTS active_timer (task_id TEXT PRIMARY KEY NOT NULL, started_at INTEGER NOT NULL, duration_seconds INTEGER NOT NULL)',
    );
    await tx.executeSql(
      'CREATE TABLE IF NOT EXISTS kept_plan (singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1), payload_json TEXT NOT NULL)',
    );
    await tx.executeSql(
      'CREATE TABLE IF NOT EXISTS active_sequence (singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1), payload_json TEXT NOT NULL)',
    );
    await tx.executeSql(
      'CREATE TABLE IF NOT EXISTS vault_v2 (id TEXT PRIMARY KEY NOT NULL, entry_type TEXT NOT NULL, task_type TEXT NOT NULL, created_at TEXT NOT NULL, task_id TEXT, sequence_id TEXT, secure_service TEXT NOT NULL)',
    );
    await tx.executeSql(
      'CREATE TABLE IF NOT EXISTS profile_plan_records (plan_id TEXT PRIMARY KEY NOT NULL, started_at TEXT NOT NULL, completed_at TEXT)',
    );
    await tx.executeSql(
      'CREATE TABLE IF NOT EXISTS profile_plan_visits (id TEXT PRIMARY KEY NOT NULL, plan_id TEXT NOT NULL, visit_type TEXT NOT NULL, visited_at TEXT NOT NULL)',
    );
    await tx.executeSql(
      'CREATE INDEX IF NOT EXISTS profile_plan_visits_date ON profile_plan_visits (visited_at)',
    );
    await tx.executeSql(
      'CREATE TABLE IF NOT EXISTS profile_task_completions (plan_id TEXT NOT NULL, action_id TEXT NOT NULL, task_family_id TEXT NOT NULL, completed_at TEXT NOT NULL, PRIMARY KEY (plan_id, action_id))',
    );
    await tx.executeSql(
      'CREATE TABLE IF NOT EXISTS profile_task_rejections (plan_id TEXT NOT NULL, action_id TEXT NOT NULL, rejected_at TEXT NOT NULL, PRIMARY KEY (plan_id, action_id))',
    );
    await tx.executeSql(
      'CREATE TABLE IF NOT EXISTS profile_activity_state (singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1), last_interaction_at TEXT NOT NULL)',
    );
    // Version 6 introduces the server-authoritative Sable sequence JSON shape.
    // Existing tables and rows remain intact; legacy payloads are normalized
    // lazily when read so no questionnaire, Vault, or history data is dropped.
    //
    // Version 7 adds the questionnaire v2 preference profile. It lives in the
    // existing settings table under `preferenceProfile`, so no schema change is
    // needed: the v1 questionnaire is migrated lazily on first read and both
    // records are kept, letting the app work for users who never retake it.
    await tx.executeSql('PRAGMA user_version = 7');
  });
}
export async function newId(prefix: string): Promise<string> {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
