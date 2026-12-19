import {
  BoredomPatternId,
  MovementComfortId,
  NaturalTaskStyleId,
} from '../profile/preferenceProfile.types';
import {
  LocationId,
  NextResponsibilityId,
  PeopleAroundId,
} from '../context/additionalContext.types';
import {TaskCapabilityId} from './capabilities';

/**
 * The three connected slots. Order is fixed and every plan carries all three:
 * settle the moment, redirect attention, then return to life.
 */
export const PLAN_SLOTS = [
  'settle_now',
  'redirect_attention',
  'return_to_life',
] as const;

export type PlanSlotId = (typeof PLAN_SLOTS)[number];

export type HardConstraints = {
  noCalls: boolean;
  noMessages: boolean;
  noSocialContact: boolean;
  taskMustBePrivate: boolean;
  noMovement: boolean;
  travelSafeOnly: boolean;
};

export type ResolvedTaskGenerationContext = {
  location: LocationId | null;
  peopleAround: PeopleAroundId[];
  nextResponsibility: NextResponsibilityId | null;

  hardConstraints: HardConstraints;

  allowedMovement: MovementComfortId[];
  preferredHobbies: string[];
  preferredTaskStyles: NaturalTaskStyleId[];
  boredomAvoidance: BoredomPatternId[];

  allowedTaskCapabilities: TaskCapabilityId[];
  blockedTaskCapabilities: TaskCapabilityId[];

  relevantPreferenceIds: string[];
  relevantContextIds: string[];
};

export type PlanTask = {
  slot: PlanSlotId;
  title: string;
  instruction: string;
  matchedContextIds: string[];
  matchedPreferenceIds: string[];
  avoidedPreferenceIds: string[];
  supportsNextResponsibility: boolean;
  /** Present on fallback plans and used for repeat detection. */
  capabilityId?: TaskCapabilityId;
};

export type GeneratedPlan = {
  note: string;
  tasks: PlanTask[];
  source: 'model' | 'fallback';
};
