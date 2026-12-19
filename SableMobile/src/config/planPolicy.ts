export const PLAN_FRESH_DURATION_SECONDS = 2 * 60 * 60;
export const PLAN_HARD_EXPIRY_SECONDS = 24 * 60 * 60;
export const PLAN_SCHEMA_VERSION = 1 as const;
export const MAX_ACTIVE_PLANS = 1 as const;

export type PlanPolicy = {
  schemaVersion: typeof PLAN_SCHEMA_VERSION;
  freshDurationSeconds: number;
  hardExpirySeconds: number;
  maxActivePlans: typeof MAX_ACTIVE_PLANS;
};

export const LOCAL_PLAN_POLICY: PlanPolicy = {
  schemaVersion: PLAN_SCHEMA_VERSION,
  freshDurationSeconds: PLAN_FRESH_DURATION_SECONDS,
  hardExpirySeconds: PLAN_HARD_EXPIRY_SECONDS,
  maxActivePlans: MAX_ACTIVE_PLANS,
};

export function resolvePlanPolicy(value: unknown): PlanPolicy {
  if (!value || typeof value !== 'object') return LOCAL_PLAN_POLICY;
  const policy = value as Record<string, unknown>;
  const schemaVersion = policy.schema_version ?? policy.schemaVersion;
  const freshDurationSeconds =
    policy.fresh_duration_seconds ?? policy.freshDurationSeconds;
  const hardExpirySeconds =
    policy.hard_expiry_seconds ?? policy.hardExpirySeconds;
  const maxActivePlans = policy.max_active_plans ?? policy.maxActivePlans;
  if (
    schemaVersion !== PLAN_SCHEMA_VERSION ||
    !Number.isInteger(freshDurationSeconds) ||
    !Number.isInteger(hardExpirySeconds) ||
    freshDurationSeconds !== PLAN_FRESH_DURATION_SECONDS ||
    hardExpirySeconds !== PLAN_HARD_EXPIRY_SECONDS ||
    maxActivePlans !== MAX_ACTIVE_PLANS
  )
    return LOCAL_PLAN_POLICY;
  return {
    schemaVersion,
    freshDurationSeconds,
    hardExpirySeconds,
    maxActivePlans,
  } as PlanPolicy;
}
