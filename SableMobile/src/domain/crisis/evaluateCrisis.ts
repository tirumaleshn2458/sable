import {localCrisisCheck} from './localCrisisCheck';
import {SafetyDecision} from './crisis.types';

export type RemoteCheck = (text: string, signal: AbortSignal) => Promise<{concern: boolean}>;

export async function evaluateCrisis(args: {text: string; online: boolean; remoteCheck: RemoteCheck}): Promise<SafetyDecision> {
  const local = localCrisisCheck(args.text);
  if (local.concern) return {concern: true, reason: 'local-match'};
  if (!args.online) return {concern: false, source: 'offline'};
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const result = await args.remoteCheck(args.text, controller.signal);
    if (typeof result?.concern !== 'boolean') return {concern: true, reason: 'remote-failure'};
    return result.concern ? {concern: true, reason: 'remote-concern'} : {concern: false, source: 'remote'};
  } catch {
    return {concern: true, reason: 'remote-failure'};
  } finally { clearTimeout(timeout); }
}
