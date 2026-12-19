import {
  GenerateSequenceRequest,
  Privacy,
  ResponsibilityType,
  TaskHistory,
  TransportState,
} from './sequence.types';

const uniqueStrings = (value: unknown, maximum: number) =>
  Array.isArray(value)
    ? [
        ...new Set(
          value.filter((item): item is string => typeof item === 'string'),
        ),
      ].slice(-maximum)
    : [];

const boundedText = (value: unknown, maximum: number) =>
  typeof value === 'string' ? value.trim().slice(0, maximum) : '';

const nullableText = (value: unknown, maximum: number) => {
  const clean = boundedText(value, maximum);
  return clean || null;
};

const exactRequiredText = (value: unknown, maximum: number) =>
  typeof value === 'string' ? value.slice(0, maximum) : '';

const selectedVariables = (value: unknown, maximum: number) => {
  if (!Array.isArray(value)) return [];
  const byId = new Map<string, {id: string; meaning: string}>();
  value.forEach(item => {
    if (!item || typeof item !== 'object') return;
    const candidate = item as {id?: unknown; meaning?: unknown};
    const id = boundedText(candidate.id, 100);
    const meaning = boundedText(candidate.meaning, 160);
    if (id && meaning) byId.set(id, {id, meaning});
  });
  return [...byId.values()].slice(-maximum);
};

const boundedInteger = (
  value: unknown,
  fallback: number,
  minimum: number,
  maximum: number,
) => {
  const numeric = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(maximum, Math.max(minimum, Math.round(numeric)));
};

export const normalizeTaskHistory = (value: TaskHistory): TaskHistory => ({
  recentTasks: Array.isArray(value?.recentTasks)
    ? value.recentTasks
        .filter(item => item && typeof item.instruction === 'string')
        .map(item => ({
          instruction: boundedText(item.instruction, 260),
          mechanism: item.mechanism
            ? boundedText(item.mechanism, 80)
            : undefined,
          taskFamily: item.taskFamily
            ? boundedText(item.taskFamily, 80)
            : undefined,
        }))
        .filter(item => item.instruction.length >= 4)
        .slice(-15)
    : [],
  recentActionIds: uniqueStrings(value?.recentActionIds, 20),
  recentMechanismIds: uniqueStrings(value?.recentMechanismIds, 15),
  recentTaskFamilyIds: uniqueStrings(value?.recentTaskFamilyIds, 15),
  recentSequenceSignatures: uniqueStrings(value?.recentSequenceSignatures, 10),
  dislikedActionIds: uniqueStrings(value?.dislikedActionIds, 200),
});

const privacyValues: Privacy[] = ['private', 'public'];
const transportValues: TransportState[] = ['none', 'waiting', 'moving', 'stopped'];
const writingSurfaces = ['paper', 'typing', 'either', 'none'] as const;
const responsibilityTypes: ResponsibilityType[] = [
  'work',
  'study',
  'shopping',
  'exercise',
  'travel',
  'household_task',
  'personal_task',
  'other_responsibility',
];

type ResolvedContextPayload = NonNullable<
  GenerateSequenceRequest['resolvedContext']
>;

/** Keeps the resolved context to stable IDs and booleans before it is sent. */
const normalizeResolvedContext = (
  value: ResolvedContextPayload,
): ResolvedContextPayload => ({
  location: nullableText(value.location, 40),
  people_around: uniqueStrings(value.people_around, 10),
  next_responsibility: nullableText(value.next_responsibility, 40),
  hard_constraints: {
    no_calls: value.hard_constraints?.no_calls === true,
    no_messages: value.hard_constraints?.no_messages === true,
    no_social_contact: value.hard_constraints?.no_social_contact === true,
    task_must_be_private: value.hard_constraints?.task_must_be_private === true,
    no_movement: value.hard_constraints?.no_movement === true,
    travel_safe_only: value.hard_constraints?.travel_safe_only === true,
  },
  allowed_movement: uniqueStrings(value.allowed_movement, 10),
  preferred_hobbies: uniqueStrings(value.preferred_hobbies, 20),
  preferred_task_styles: uniqueStrings(value.preferred_task_styles, 20),
  boredom_avoidance: uniqueStrings(value.boredom_avoidance, 10),
  allowed_task_capabilities: uniqueStrings(value.allowed_task_capabilities, 40),
  blocked_task_capabilities: uniqueStrings(value.blocked_task_capabilities, 40),
});

export function normalizeSequenceRequest(
  value: GenerateSequenceRequest,
): GenerateSequenceRequest {
  const profile = value.compiledProfile;
  const duration = profile?.preferredDuration;
  const maximumSeconds = boundedInteger(duration?.maximumSeconds, 1200, 30, 3600);
  const minimumSeconds = Math.min(
    maximumSeconds,
    boundedInteger(duration?.minimumSeconds, 0, 0, 1200),
  );
  const writingSurface = writingSurfaces.includes(profile?.preferredWritingSurface)
    ? profile.preferredWritingSurface
    : 'none';
  const next = value.nextResponsibility;
  const responsibilityType = next && responsibilityTypes.includes(next.type)
    ? next.type
    : undefined;

  return {
    clientRequestId: boundedText(value.clientRequestId, 100),
    crisisTypeId: boundedText(value.crisisTypeId, 80),
    painText: exactRequiredText(value.painText, 500),
    locationId: nullableText(value.locationId, 80),
    customLocationLabel: value.customLocationLabel
      ? boundedText(value.customLocationLabel, 60)
      : undefined,
    socialSettingId: nullableText(value.socialSettingId, 80),
    privacy: value.privacy && privacyValues.includes(value.privacy) ? value.privacy : null,
    transportState: transportValues.includes(value.transportState)
      ? value.transportState
      : 'none',
    followUpContext: nullableText(value.followUpContext, 120),
    responsibilitySelectionId: nullableText(
      value.responsibilitySelectionId,
      80,
    ),
    nextResponsibility: next && responsibilityType
      ? {
          type: responsibilityType,
          description: nullableText(next.description, 120),
        }
      : undefined,
    confirmedAffordanceIds: uniqueStrings(value.confirmedAffordanceIds, 20),
    runtimeFactIds: uniqueStrings(value.runtimeFactIds, 20),
    resolvedContext: value.resolvedContext
      ? normalizeResolvedContext(value.resolvedContext)
      : undefined,
    compiledProfile: {
      version: boundedInteger(profile?.version, 1, 1, Number.MAX_SAFE_INTEGER),
      backgroundContext: uniqueStrings(profile?.backgroundContext, 100),
      optionalPreferences: uniqueStrings(profile?.optionalPreferences, 100),
      hardLimits: uniqueStrings(profile?.hardLimits, 100),
      selectedPositivePreferences: selectedVariables(
        profile?.selectedPositivePreferences,
        100,
      ),
      selectedContext: selectedVariables(profile?.selectedContext, 30),
      selectedExclusionIds: uniqueStrings(profile?.selectedExclusionIds, 100),
      personalWritingAuthorizationIds: uniqueStrings(
        profile?.personalWritingAuthorizationIds,
        20,
      ),
      personalWritingBlocked: profile?.personalWritingBlocked === true,
      responsibilityWritingAllowed: profile?.responsibilityWritingAllowed !== false,
      preferredWritingSurface: writingSurface,
      preferredDuration: {minimumSeconds, maximumSeconds},
    },
    boundedHistory: normalizeTaskHistory(value.boundedHistory),
  };
}
