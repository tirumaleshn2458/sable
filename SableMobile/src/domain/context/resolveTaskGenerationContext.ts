import {
  LOCATION_CAPABILITIES,
  MOVEMENT_CAPABILITIES,
  PASSIVE_CAPABILITIES,
  TaskCapabilityId,
  TRAVEL_UNSAFE_CAPABILITIES,
  UNKNOWN_LOCATION_CAPABILITIES,
  VISIBLE_CAPABILITIES,
} from '../plan/capabilities';
import {
  HardConstraints,
  ResolvedTaskGenerationContext,
} from '../plan/plan.types';
import {
  HobbyId,
  NaturalTaskStyleId,
  PreferenceProfile,
} from '../profile/preferenceProfile.types';
import {AdditionalContext, LocationId} from './additionalContext.types';

/**
 * The connection engine.
 *
 * Turns a saved profile plus this session's Additional Context into one
 * deterministic structure the generator, the validator and the offline fallback
 * all read. Signal priority runs highest to lowest: safety, travel, persistent
 * privacy, current privacy, no-contact, movement, location, people, next
 * responsibility, boredom, task styles, hobbies.
 *
 * Hard constraints subtract capabilities last, so no positive preference can
 * reintroduce something a limit removed.
 */

export type TaskGenerationContextInput = {
  profile: PreferenceProfile | null;
  additionalContext: AdditionalContext;
  userSelectedMode?: string;
  /**
   * Accepted for call-site symmetry with the generation request. The raw text
   * is deliberately not copied into the resolved context: it travels only
   * through the existing approved generation path.
   */
  userInput?: string;
};

const HOBBY_CAPABILITIES: Partial<Record<HobbyId, TaskCapabilityId[]>> = {
  walking: ['short_walk', 'move_to_quieter_place'],
  exercise: ['stretching', 'exercise_transition'],
  music: ['familiar_music', 'headphone_music'],
  reading: ['reading'],
  gaming: ['puzzle_game', 'mobile_game'],
  cooking: ['prepare_snack'],
  coding: ['problem_solving_step'],
  drawing: ['creative_step'],
  photography: ['photo_step'],
  sports: ['exercise_transition'],
  movies: ['watch_short'],
  outdoors: ['outdoor_step'],
  socializing: ['social_involvement'],
  pets: ['pet_care'],
  building: ['small_project_step'],
};

const TASK_STYLE_CAPABILITIES: Record<NaturalTaskStyleId, TaskCapabilityId[]> = {
  writing: ['private_writing', 'practical_note'],
  organizing: ['organizing', 'desk_organization'],
  problem_solving: ['problem_solving_step'],
  quick_movement: ['standing_reset', 'short_walk'],
  self_care: ['private_self_care', 'discreet_self_care', 'drink_water', 'wash_face'],
  cleaning: ['cleaning'],
  planning: ['planning_step'],
  breathing: ['breathing', 'quiet_breathing'],
  spiritual_activities: ['spiritual_quiet'],
};

const RESPONSIBILITY_CAPABILITY: Record<string, TaskCapabilityId> = {
  work: 'work_transition',
  study: 'study_transition',
  shopping: 'shopping_transition',
  exercise: 'exercise_transition',
  travel: 'travel_continuation',
  household_task: 'household_transition',
  personal_task: 'personal_task_transition',
  other: 'personal_task_transition',
};

/** Places where a bystander can see what the user is doing. */
const EXPOSED_LOCATIONS: LocationId[] = [
  'work',
  'campus',
  'store',
  'cafe',
  'gym',
  'outside',
];

/**
 * Actions that need no preference behind them: anyone can drink water or sit
 * back. Everything else must be earned by an explicit profile answer, so a plan
 * never invents a hobby the user did not choose.
 */
const UNIVERSAL_CAPABILITIES: TaskCapabilityId[] = [
  'drink_water',
  'wash_face',
  'private_self_care',
  'discreet_self_care',
  'sitting_reset',
  'standing_reset',
  'quiet_breathing',
  'breathing',
  'open_eye_grounding',
  'move_to_quieter_place',
  'pause_safely',
  'phone_away',
];

const unique = <T,>(values: T[]) => [...new Set(values)];

const locationCapabilities = (location: LocationId | null): TaskCapabilityId[] =>
  location
    ? LOCATION_CAPABILITIES[location].suitable
    : UNKNOWN_LOCATION_CAPABILITIES;

const locationAvoids = (location: LocationId | null): TaskCapabilityId[] =>
  location ? LOCATION_CAPABILITIES[location].avoid : [];

export function resolveTaskGenerationContext({
  profile,
  additionalContext,
}: TaskGenerationContextInput): ResolvedTaskGenerationContext {
  const location = additionalContext.location;
  const peopleAround = additionalContext.peopleAround;
  const nextResponsibility = additionalContext.nextResponsibility;

  const privacyLimits = profile?.privacyLimits ?? [];
  const keepPrivate = privacyLimits.includes('keep_tasks_private');
  const movementComfort = profile?.movementComfort ?? [];
  const noMovement = movementComfort.includes('no_movement');

  const hardConstraints: HardConstraints = {
    noCalls: privacyLimits.includes('no_calls'),
    noMessages: privacyLimits.includes('no_messages'),
    noSocialContact: (profile?.socialSettings ?? []).includes('no_contact'),
    // A persistent limit cannot be relaxed by the session answer.
    taskMustBePrivate: keepPrivate || additionalContext.taskMustBePrivate === true,
    noMovement,
    travelSafeOnly: location === 'travel',
  };

  const othersPresent = peopleAround.some(person => person !== 'alone');
  const exposed = location !== null && EXPOSED_LOCATIONS.includes(location);

  const hobbies = profile?.hobbies ?? [];
  const taskStyles = profile?.naturalTaskStyles ?? [];
  const boredomAvoidance = profile?.boredomPatterns ?? [];

  // Start from what this place supports without assuming anything about the
  // person, then let explicit preferences unlock the rest.
  const placeSupports = new Set<TaskCapabilityId>(locationCapabilities(location));
  const allowed = new Set<TaskCapabilityId>(
    UNIVERSAL_CAPABILITIES.filter(value => placeSupports.has(value)),
  );
  const addIfSupported = (values: TaskCapabilityId[]) =>
    values.forEach(value => {
      if (placeSupports.has(value)) allowed.add(value);
    });

  hobbies.forEach(hobby => addIfSupported(HOBBY_CAPABILITIES[hobby] ?? []));
  taskStyles.forEach(style => addIfSupported(TASK_STYLE_CAPABILITIES[style] ?? []));

  if (nextResponsibility) {
    const bridge = RESPONSIBILITY_CAPABILITY[nextResponsibility];
    if (bridge) allowed.add(bridge);
  }

  const blocked = new Set<TaskCapabilityId>([
    'phone_call',
    'message',
    'public_emotional_action',
    ...locationAvoids(location),
  ]);

  // Writing is optional and never mandatory. It survives only when the user
  // chose it, the place supports it, and privacy is not at risk.
  if (
    !taskStyles.includes('writing') ||
    hardConstraints.travelSafeOnly ||
    (hardConstraints.taskMustBePrivate && (exposed || othersPresent))
  ) {
    blocked.add('private_writing');
    blocked.add('practical_note');
  }

  if (hardConstraints.noSocialContact || hardConstraints.taskMustBePrivate) {
    blocked.add('social_involvement');
  }
  if (hardConstraints.taskMustBePrivate || othersPresent) {
    VISIBLE_CAPABILITIES.forEach(value => blocked.add(value));
  }
  if (noMovement) {
    MOVEMENT_CAPABILITIES.forEach(value => blocked.add(value));
  } else if (movementComfort.length) {
    // Only the movements the user confirmed stay available.
    if (!movementComfort.includes('standing')) blocked.add('standing_reset');
    if (!movementComfort.includes('stretching')) blocked.add('stretching');
    if (!movementComfort.includes('standing')) {
      blocked.add('short_walk');
      blocked.add('physical_movement');
    }
  }
  if (hardConstraints.travelSafeOnly) {
    TRAVEL_UNSAFE_CAPABILITIES.forEach(value => blocked.add(value));
  }
  if (boredomAvoidance.includes('passive_tasks')) {
    PASSIVE_CAPABILITIES.forEach(value => blocked.add(value));
  }

  const allowedTaskCapabilities = [...allowed]
    .filter(value => !blocked.has(value))
    .sort();

  const relevantPreferenceIds = unique([
    ...(profile?.dailyLife ?? []).map(id => `daily_life.${id}`),
    ...(profile?.studyLife ? [`study_life.${profile.studyLife}`] : []),
    ...hobbies.map(id => `hobby.${id}`),
    ...Object.entries(profile?.hobbyDetails ?? {}).flatMap(([hobby, details]) =>
      (details ?? []).map(detail => `hobby_detail.${hobby}.${detail}`),
    ),
    ...taskStyles.map(id => `natural_task_style.${id}`),
    ...(profile?.spiritualActivities ?? []).map(id => `spiritual_activity.${id}`),
    ...movementComfort.map(id => `movement.${id}`),
    ...boredomAvoidance.map(id => `boredom.${id}`),
    ...privacyLimits.map(id => `privacy_limit.${id}`),
    ...(profile?.socialSettings ?? []).map(id => `social_setting.${id}`),
  ]).sort();

  const relevantContextIds = unique([
    ...(location ? [`location.${location}`] : []),
    ...peopleAround.map(id => `people.${id}`),
    ...(nextResponsibility ? [`next_responsibility.${nextResponsibility}`] : []),
    ...(hardConstraints.taskMustBePrivate
      ? ['task_privacy.private']
      : additionalContext.taskMustBePrivate === false
        ? ['task_privacy.visible']
        : []),
  ]).sort();

  return {
    location,
    peopleAround,
    nextResponsibility,
    hardConstraints,
    allowedMovement: noMovement ? [] : movementComfort,
    preferredHobbies: hobbies,
    preferredTaskStyles: taskStyles,
    boredomAvoidance,
    allowedTaskCapabilities,
    blockedTaskCapabilities: [...blocked].sort(),
    relevantPreferenceIds,
    relevantContextIds,
  };
}
