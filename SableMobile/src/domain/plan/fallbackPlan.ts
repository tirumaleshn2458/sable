import {TaskCapabilityId} from './capabilities';
import {
  GeneratedPlan,
  PlanSlotId,
  PlanTask,
  ResolvedTaskGenerationContext,
} from './plan.types';
import {MechanismId, primaryMechanism} from './planValidation';

/**
 * Offline fallback resolver.
 *
 * Reads the same resolved context as the model path, so two different profiles
 * in two different places never receive the same three tasks. Nothing here
 * touches the network; this is what runs when generation fails validation, the
 * provider errors, or the device is offline.
 */

type FallbackEntry = {
  capability: TaskCapabilityId;
  title: string;
  instruction: string;
  /** Candidate preference IDs, filtered against what the profile really has. */
  preferenceIds?: string[];
  /** Extra requirement beyond the capability being allowed. */
  requires?: (context: ResolvedTaskGenerationContext) => boolean;
};

const SETTLE_POOL: FallbackEntry[] = [
  {
    capability: 'phone_away',
    title: 'Eyes on the road',
    instruction:
      'Keep your eyes on the road and put the phone away until you are safely stopped.',
    requires: context => context.hardConstraints.travelSafeOnly,
  },
  {
    capability: 'wash_face',
    title: 'Cold water',
    instruction: 'Wash your face, then drink some water.',
    preferenceIds: ['natural_task_style.self_care'],
  },
  {
    capability: 'drink_water',
    title: 'One slow drink',
    instruction: 'Drink some water slowly, one sip at a time.',
    preferenceIds: ['natural_task_style.self_care'],
  },
  {
    capability: 'sitting_reset',
    title: 'Both feet down',
    instruction: 'Sit back and put both feet flat on the floor for ten seconds.',
    preferenceIds: ['movement.sitting'],
  },
  {
    capability: 'standing_reset',
    title: 'Stand and drop',
    instruction: 'Stand up and let your shoulders drop away from your ears.',
    preferenceIds: ['movement.standing', 'natural_task_style.quick_movement'],
  },
  {
    capability: 'quiet_breathing',
    title: 'One long breath out',
    instruction: 'Breathe out slowly through your mouth, twice.',
    preferenceIds: ['natural_task_style.breathing'],
  },
  {
    capability: 'open_eye_grounding',
    title: 'Three things here',
    instruction: 'Keep your eyes open and name three things you can see from here.',
  },
];

const REDIRECT_POOL: FallbackEntry[] = [
  {
    capability: 'open_eye_grounding',
    title: 'The road ahead',
    instruction: 'Keep your attention on the road and name three things ahead of you.',
    requires: context => context.hardConstraints.travelSafeOnly,
  },
  {
    capability: 'organizing',
    title: 'Clear one surface',
    instruction: 'Clear one small area of the surface in front of you.',
    preferenceIds: ['natural_task_style.organizing'],
  },
  {
    capability: 'desk_organization',
    title: 'Clear your desk',
    instruction: 'Clear one small area of your desk.',
    preferenceIds: ['natural_task_style.organizing'],
  },
  {
    capability: 'private_writing',
    title: 'One sentence out',
    instruction:
      'Write one sentence you need out of your head, then save it without sending it.',
    preferenceIds: ['natural_task_style.writing'],
  },
  {
    capability: 'familiar_music',
    title: 'One familiar song',
    instruction: 'Play one song you already know well from start to finish.',
    preferenceIds: ['hobby.music', 'hobby_detail.music.familiar_songs'],
  },
  {
    capability: 'headphone_music',
    title: 'One familiar song',
    instruction: 'Play one song you already know well through your headphones.',
    preferenceIds: ['hobby.music', 'hobby_detail.music.playlists'],
  },
  {
    capability: 'puzzle_game',
    title: 'One puzzle round',
    instruction: 'Complete one round of a puzzle you already have on this phone.',
    preferenceIds: ['hobby.gaming', 'hobby_detail.gaming.puzzle_games'],
  },
  {
    capability: 'problem_solving_step',
    title: 'One small problem',
    instruction: 'Pick one small problem in front of you and solve its first part.',
    preferenceIds: ['natural_task_style.problem_solving', 'hobby.coding'],
  },
  {
    capability: 'planning_step',
    title: 'The next three',
    instruction: 'List the next three things your day needs, in order.',
    preferenceIds: ['natural_task_style.planning'],
  },
  {
    capability: 'cleaning',
    title: 'One surface',
    instruction: 'Wipe down one surface you use every day.',
    preferenceIds: ['natural_task_style.cleaning'],
  },
  {
    capability: 'reading',
    title: 'One page',
    instruction: 'Read one page of something you already have with you.',
    preferenceIds: ['hobby.reading'],
  },
  {
    capability: 'spiritual_quiet',
    title: 'One quiet minute',
    instruction: 'Take one quiet minute for a short prayer.',
    preferenceIds: [
      'natural_task_style.spiritual_activities',
      'spiritual_activity.prayer',
    ],
  },
  {
    capability: 'pet_care',
    title: 'Two minutes with them',
    instruction: 'Give your pet two minutes of your attention.',
    preferenceIds: ['hobby.pets'],
  },
  {
    capability: 'prepare_snack',
    title: 'Something small',
    instruction: 'Make yourself a small snack you can eat now.',
    preferenceIds: ['hobby.cooking'],
  },
  {
    capability: 'short_walk',
    title: 'One short walk',
    instruction: 'Walk to another room and come back.',
    preferenceIds: ['hobby.walking', 'movement.standing'],
  },
  {
    capability: 'stretching',
    title: 'One stretch',
    instruction: 'Stretch your arms overhead once, slowly.',
    preferenceIds: ['movement.stretching', 'hobby_detail.exercise.stretching'],
  },
  {
    capability: 'move_to_quieter_place',
    title: 'A quieter spot',
    instruction: 'Move to the quietest spot you can reach from here.',
    preferenceIds: ['movement.standing'],
  },
];

const RETURN_ENTRIES: Record<string, FallbackEntry> = {
  study_transition: {
    capability: 'study_transition',
    title: 'One small section',
    instruction: 'Open your study material and finish one small section.',
  },
  work_transition: {
    capability: 'work_transition',
    title: 'The first step',
    instruction: 'Open the next work item and finish its first clear step.',
  },
  shopping_transition: {
    capability: 'shopping_transition',
    title: 'The next item',
    instruction: 'Return to your list and pick up the next item on it.',
  },
  exercise_transition: {
    capability: 'exercise_transition',
    title: 'The first part',
    instruction: 'Start the first safe part of the workout you had planned.',
  },
  travel_continuation: {
    capability: 'travel_continuation',
    title: 'Continue safely',
    instruction:
      'Continue the journey safely and use the phone only once you have stopped.',
  },
  household_transition: {
    capability: 'household_transition',
    title: 'One visible part',
    instruction: 'Begin one visible part of the household task.',
  },
  personal_task_transition: {
    capability: 'personal_task_transition',
    title: 'The smallest step',
    instruction: 'Open what you need and complete the smallest useful step.',
  },
};

const GENERIC_RETURN: FallbackEntry = {
  capability: 'personal_task_transition',
  title: 'The next small thing',
  instruction: 'Choose the next small thing your day needs and start the first step.',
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

const NOTES: Record<string, string> = {
  travel: 'The road comes first. The rest can wait until you have stopped.',
  default: 'This moment can pass without you doing anything you would regret.',
};

const buildTask = (
  slot: PlanSlotId,
  entry: FallbackEntry,
  context: ResolvedTaskGenerationContext,
  supportsNextResponsibility: boolean,
): PlanTask => {
  const knownPreferences = new Set(context.relevantPreferenceIds);
  const knownContext = new Set(context.relevantContextIds);
  const contextIds = [
    ...(context.location && knownContext.has(`location.${context.location}`)
      ? [`location.${context.location}`]
      : []),
    ...(supportsNextResponsibility && context.nextResponsibility
      ? [`next_responsibility.${context.nextResponsibility}`]
      : []),
  ];
  return {
    slot,
    title: entry.title,
    instruction: entry.instruction,
    capabilityId: entry.capability,
    matchedContextIds: contextIds,
    matchedPreferenceIds: (entry.preferenceIds ?? []).filter(id =>
      knownPreferences.has(id),
    ),
    avoidedPreferenceIds:
      slot === 'redirect_attention'
        ? context.boredomAvoidance
            .map(id => `boredom.${id}`)
            .filter(id => knownPreferences.has(id))
        : [],
    supportsNextResponsibility,
  };
};

const pick = (
  pool: FallbackEntry[],
  context: ResolvedTaskGenerationContext,
  usedMechanisms: Set<MechanismId>,
): FallbackEntry | null => {
  const allowed = new Set(context.allowedTaskCapabilities);
  const blocked = new Set(context.blockedTaskCapabilities);
  const candidates = pool.filter(
    entry =>
      !blocked.has(entry.capability) &&
      allowed.has(entry.capability) &&
      (!entry.requires || entry.requires(context)),
  );
  const fresh = candidates.find(entry => {
    const mechanism = primaryMechanism(entry.instruction);
    return !mechanism || !usedMechanisms.has(mechanism);
  });
  return fresh ?? null;
};

/**
 * Always returns three tasks in slot order. Every branch is deterministic, so
 * the same context always produces the same plan.
 */
export function buildFallbackPlan(
  context: ResolvedTaskGenerationContext,
): GeneratedPlan {
  const used = new Set<MechanismId>();
  const tasks: PlanTask[] = [];

  const settle =
    pick(SETTLE_POOL, context, used) ??
    SETTLE_POOL[SETTLE_POOL.length - 1];
  tasks.push(buildTask('settle_now', settle, context, false));
  const settleMechanism = primaryMechanism(settle.instruction);
  if (settleMechanism) used.add(settleMechanism);

  const redirect =
    pick(REDIRECT_POOL, context, used) ??
    (context.hardConstraints.travelSafeOnly ? REDIRECT_POOL[0] : SETTLE_POOL[6]);
  tasks.push(buildTask('redirect_attention', redirect, context, false));
  const redirectMechanism = primaryMechanism(redirect.instruction);
  if (redirectMechanism) used.add(redirectMechanism);

  const responsibilityCapability = context.nextResponsibility
    ? RESPONSIBILITY_CAPABILITY[context.nextResponsibility]
    : undefined;
  const returnEntry = responsibilityCapability
    ? (RETURN_ENTRIES[responsibilityCapability] ?? GENERIC_RETURN)
    : context.hardConstraints.travelSafeOnly
      ? RETURN_ENTRIES.travel_continuation
      : GENERIC_RETURN;
  tasks.push(
    buildTask('return_to_life', returnEntry, context, !!context.nextResponsibility),
  );

  return {
    note: context.hardConstraints.travelSafeOnly ? NOTES.travel : NOTES.default,
    tasks,
    source: 'fallback',
  };
}
