export type LocalCrisisResult = { concern: boolean; matchedRuleIds: string[] };
export type CrisisReason = 'local-match' | 'remote-concern' | 'remote-failure' | 'driving-hold';
export type SafetyDecision = { concern: false; source: 'local' | 'remote' | 'offline' } | { concern: true; reason: CrisisReason };
