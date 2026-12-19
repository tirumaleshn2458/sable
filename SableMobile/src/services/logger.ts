import {AnalyticsEvent} from '../domain/analytics/analyticsEvents';

type SafeFields = Record<string, string | number | boolean | undefined>;
export const logger = {
  info(event: string, fields?: SafeFields) { if (__DEV__) console.info(`[sable] ${event}`, fields ?? ''); },
  error(event: string, fields?: SafeFields) { if (__DEV__) console.error(`[sable] ${event}`, fields ?? ''); },
  /**
   * Analytics sink. The payload is already scrubbed to stable IDs, counts and
   * flags by `analyticsEvents`; arrays are flattened so the field shape stays
   * scalar. Raw input, Vault text and custom "Other" text never reach here.
   */
  analytics(event: AnalyticsEvent) {
    const fields: SafeFields = {};
    Object.entries(event.payload).forEach(([key, value]) => {
      fields[key] = Array.isArray(value) ? value.join(',') : value;
    });
    if (__DEV__) console.info(`[sable] ${event.name}`, fields);
  },
};
