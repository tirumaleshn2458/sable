import {LocationId} from '../context/additionalContext.types';

/**
 * Capability vocabulary shared by the context resolver, the model payload, the
 * post-generation validator and the offline fallback.
 *
 * A capability describes what kind of action is realistic right now. It is not
 * a task: the generator still writes the instruction.
 */

export const TASK_CAPABILITIES = [
  // Settling actions
  'private_self_care',
  'discreet_self_care',
  'drink_water',
  'wash_face',
  'change_clothes',
  'breathing',
  'quiet_breathing',
  'open_eye_grounding',
  'sitting_reset',
  'standing_reset',
  'stretching',
  'move_to_quieter_place',
  'short_walk',
  'phone_away',
  'pause_safely',
  // Redirecting actions
  'organizing',
  'desk_organization',
  'cleaning',
  'prepare_snack',
  'private_writing',
  'practical_note',
  'familiar_music',
  'headphone_music',
  'reading',
  'puzzle_game',
  'mobile_game',
  'problem_solving_step',
  'planning_step',
  'creative_step',
  'small_project_step',
  'pet_care',
  'photo_step',
  'outdoor_step',
  'spiritual_quiet',
  'watch_short',
  'social_involvement',
  // Returning actions
  'work_transition',
  'study_transition',
  'shopping_transition',
  'exercise_transition',
  'travel_continuation',
  'household_transition',
  'personal_task_transition',
  // Never-allowed-by-default actions, listed so validation can name them
  'phone_call',
  'message',
  'public_emotional_action',
  'typing',
  'visual_phone_interaction',
  'closed_eyes',
  'physical_movement',
  'singing',
  'loud_audio',
  'lying_down',
] as const;

export type TaskCapabilityId = (typeof TASK_CAPABILITIES)[number];

const CAPABILITY_SET = new Set<string>(TASK_CAPABILITIES);
export const isTaskCapability = (value: string): value is TaskCapabilityId =>
  CAPABILITY_SET.has(value);

/** Capabilities that involve leaving the seat or moving the body. */
export const MOVEMENT_CAPABILITIES: TaskCapabilityId[] = [
  'standing_reset',
  'stretching',
  'short_walk',
  'move_to_quieter_place',
  'physical_movement',
  'cleaning',
  'change_clothes',
  'wash_face',
  'prepare_snack',
  'exercise_transition',
  'household_transition',
  'outdoor_step',
];

/** Capabilities another person can see or overhear. */
export const VISIBLE_CAPABILITIES: TaskCapabilityId[] = [
  'public_emotional_action',
  'singing',
  'loud_audio',
  'social_involvement',
  'lying_down',
  'change_clothes',
];

/** Capabilities that need eyes, hands, or attention on a screen. */
export const TRAVEL_UNSAFE_CAPABILITIES: TaskCapabilityId[] = [
  'typing',
  'private_writing',
  'practical_note',
  'reading',
  'closed_eyes',
  'visual_phone_interaction',
  'physical_movement',
  'puzzle_game',
  'mobile_game',
  'watch_short',
  'stretching',
  'short_walk',
  'standing_reset',
  'cleaning',
  'organizing',
  'desk_organization',
  'prepare_snack',
  'wash_face',
  'change_clothes',
  'photo_step',
  'creative_step',
  'small_project_step',
  'problem_solving_step',
  'planning_step',
  'spiritual_quiet',
];

/** Capabilities that only occupy attention without producing anything. */
export const PASSIVE_CAPABILITIES: TaskCapabilityId[] = [
  'watch_short',
  'headphone_music',
];

export type LocationCapabilityMap = {
  suitable: TaskCapabilityId[];
  avoid: TaskCapabilityId[];
};

/**
 * What each place realistically supports. Profile limits and hard constraints
 * are applied on top of this by the resolver; nothing here is a permission.
 */
export const LOCATION_CAPABILITIES: Record<LocationId, LocationCapabilityMap> = {
  home: {
    suitable: [
      'private_self_care',
      'drink_water',
      'wash_face',
      'change_clothes',
      'cleaning',
      'organizing',
      'prepare_snack',
      'private_writing',
      'practical_note',
      'familiar_music',
      'headphone_music',
      'reading',
      'household_transition',
      'move_to_quieter_place',
      'sitting_reset',
      'standing_reset',
      'stretching',
      'breathing',
      'quiet_breathing',
      'spiritual_quiet',
      'puzzle_game',
      'mobile_game',
      'problem_solving_step',
      'planning_step',
      'creative_step',
      'small_project_step',
      'pet_care',
    ],
    avoid: ['public_emotional_action'],
  },
  work: {
    suitable: [
      'discreet_self_care',
      'drink_water',
      'desk_organization',
      'standing_reset',
      'sitting_reset',
      'quiet_breathing',
      'work_transition',
      'practical_note',
      'planning_step',
      'problem_solving_step',
      'move_to_quieter_place',
    ],
    avoid: [
      'public_emotional_action',
      'lying_down',
      'change_clothes',
      'loud_audio',
      'singing',
      'social_involvement',
      'cleaning',
    ],
  },
  campus: {
    suitable: [
      'sitting_reset',
      'standing_reset',
      'drink_water',
      'organizing',
      'move_to_quieter_place',
      'headphone_music',
      'familiar_music',
      'study_transition',
      'quiet_breathing',
      'reading',
    ],
    avoid: [
      'public_emotional_action',
      'social_involvement',
      'lying_down',
      'singing',
      'loud_audio',
    ],
  },
  store: {
    suitable: [
      'standing_reset',
      'shopping_transition',
      'move_to_quieter_place',
      'pause_safely',
      'drink_water',
      'open_eye_grounding',
    ],
    avoid: [
      'private_writing',
      'public_emotional_action',
      'closed_eyes',
      'breathing',
      'lying_down',
    ],
  },
  cafe: {
    suitable: [
      'sitting_reset',
      'discreet_self_care',
      'drink_water',
      'quiet_breathing',
      'reading',
      'private_writing',
      'headphone_music',
      'familiar_music',
      'organizing',
      'work_transition',
      'study_transition',
    ],
    avoid: [
      'public_emotional_action',
      'singing',
      'loud_audio',
      'social_involvement',
      'lying_down',
    ],
  },
  gym: {
    suitable: [
      'drink_water',
      'stretching',
      'standing_reset',
      'exercise_transition',
      'open_eye_grounding',
      'headphone_music',
      'familiar_music',
    ],
    avoid: [
      'private_writing',
      'public_emotional_action',
      'visual_phone_interaction',
      'lying_down',
    ],
  },
  travel: {
    suitable: [
      'open_eye_grounding',
      'phone_away',
      'pause_safely',
      'travel_continuation',
    ],
    avoid: [...TRAVEL_UNSAFE_CAPABILITIES, 'phone_call', 'message'],
  },
  outside: {
    suitable: [
      'short_walk',
      'standing_reset',
      'sitting_reset',
      'open_eye_grounding',
      'drink_water',
      'move_to_quieter_place',
      'outdoor_step',
      'headphone_music',
      'familiar_music',
    ],
    avoid: ['public_emotional_action', 'lying_down', 'singing'],
  },
  other: {
    // Unknown place: only universally available, low-assumption actions.
    suitable: [
      'sitting_reset',
      'standing_reset',
      'drink_water',
      'quiet_breathing',
      'open_eye_grounding',
      'move_to_quieter_place',
      'personal_task_transition',
    ],
    avoid: ['public_emotional_action', 'lying_down'],
  },
};

/** Used when the user has not told Sable where they are. */
export const UNKNOWN_LOCATION_CAPABILITIES: TaskCapabilityId[] = [
  'sitting_reset',
  'standing_reset',
  'drink_water',
  'quiet_breathing',
  'open_eye_grounding',
  'personal_task_transition',
];
