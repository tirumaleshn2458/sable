import {GeneratedPlan, ResolvedTaskGenerationContext} from '../plan/plan.types';

/**
 * Analytics for the questionnaire and plan flow.
 *
 * Values are stable IDs, counts, and booleans only. The scrubber drops anything
 * that looks like prose, so raw user input, Vault text, custom "Other" text,
 * emojis and display labels cannot leave the device through this path even if a
 * caller passes them by mistake.
 */

export type AnalyticsEventName =
  | 'questionnaire_started'
  | 'questionnaire_skipped'
  | 'questionnaire_completed'
  | 'questionnaire_section_updated'
  | 'additional_context_opened'
  | 'additional_context_answered'
  | 'plan_generated'
  | 'task_checked';

export type AnalyticsValue = string | number | boolean | string[];
export type AnalyticsPayload = Record<string, AnalyticsValue>;

export type AnalyticsEvent = {
  name: AnalyticsEventName;
  payload: AnalyticsPayload;
};

/** Stable IDs only: lower snake_case, dots for namespacing. */
const STABLE_ID = /^[a-z0-9_]+(\.[a-z0-9_]+)*$/;

const isStableId = (value: string) => STABLE_ID.test(value);

const scrubValue = (value: unknown): AnalyticsValue | undefined => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string') return isStableId(value) ? value : undefined;
  if (Array.isArray(value)) {
    const items = value.filter(
      (item): item is string => typeof item === 'string' && isStableId(item),
    );
    return items;
  }
  return undefined;
};

/** Removes every field that is not a stable ID, count, or flag. */
export function scrubAnalyticsPayload(payload: Record<string, unknown>): AnalyticsPayload {
  const clean: AnalyticsPayload = {};
  Object.entries(payload).forEach(([key, value]) => {
    const scrubbed = scrubValue(value);
    if (scrubbed !== undefined) clean[key] = scrubbed;
  });
  return clean;
}

export const analyticsEvent = (
  name: AnalyticsEventName,
  payload: Record<string, unknown> = {},
): AnalyticsEvent => ({name, payload: scrubAnalyticsPayload(payload)});

export const questionnaireSectionUpdated = (
  sectionId: string,
  selectedIds: string[],
) =>
  analyticsEvent('questionnaire_section_updated', {
    section_id: sectionId,
    selected_count: selectedIds.length,
    selected_ids: selectedIds,
  });

export const additionalContextAnswered = (
  questionId: string,
  selectedIds: string[],
) =>
  analyticsEvent('additional_context_answered', {
    question_id: questionId,
    selected_ids: selectedIds,
  });

export const planGenerated = (
  plan: GeneratedPlan,
  context: ResolvedTaskGenerationContext,
) =>
  analyticsEvent('plan_generated', {
    plan_source: plan.source,
    slots: plan.tasks.map(task => task.slot),
    location: context.location ?? 'unset',
    next_responsibility: context.nextResponsibility ?? 'unset',
    task_must_be_private: context.hardConstraints.taskMustBePrivate,
    travel_safe_only: context.hardConstraints.travelSafeOnly,
    matched_preference_ids: plan.tasks.flatMap(task => task.matchedPreferenceIds),
    matched_context_ids: plan.tasks.flatMap(task => task.matchedContextIds),
    avoided_preference_ids: plan.tasks.flatMap(task => task.avoidedPreferenceIds),
  });

export const taskChecked = (task: GeneratedPlan['tasks'][number], completed: boolean) =>
  analyticsEvent('task_checked', {
    slot: task.slot,
    completed,
    matched_preference_ids: task.matchedPreferenceIds,
    matched_context_ids: task.matchedContextIds,
    avoided_preference_ids: task.avoidedPreferenceIds,
    supports_next_responsibility: task.supportsNextResponsibility,
  });
