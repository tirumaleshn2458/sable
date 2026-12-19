import {RemoteCheck} from '../domain/crisis/evaluateCrisis';
import {config} from './config';

export const remoteCrisisCheck: RemoteCheck = async (text, signal) => {
  if (!config.apiBaseUrl) return {concern: false};
  const response = await fetch(`${config.apiBaseUrl}/check`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({text}), signal});
  if (!response.ok) throw new Error('Safety service unavailable');
  const data: unknown = await response.json();
  if (!data || typeof data !== 'object' || typeof (data as {concern?: unknown}).concern !== 'boolean') throw new Error('Invalid safety response');
  return {concern: (data as {concern: boolean}).concern};
};
