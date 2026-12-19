import {
  CAMPUS_STUDY_LIFE_IDS,
  PreferenceProfile,
  WORK_BASED_DAILY_LIFE_IDS,
  WORK_RESPONSIBILITY_DAILY_LIFE_IDS,
} from '../profile/preferenceProfile.types';
import {
  AdditionalContextQuestionId,
  LocationId,
  NextResponsibilityId,
  PeopleAroundId,
  TaskPrivacyId,
} from './additionalContext.types';

/**
 * Deterministic Additional Context option resolver.
 *
 * Pure and UI-independent: it decides which options exist for a profile, never
 * which ones are selected. When no usable profile exists every option appears,
 * so a skipped questionnaire or a failed profile load can never strand the user
 * with an empty list.
 */

export type ResolvedOption<Id extends string = string> = {
  id: Id;
  label: string;
  emoji: string;
  allowsOtherText?: boolean;
  /** Selecting this clears every other value in the same question. */
  exclusive?: boolean;
};

export type ResolvedTaskPrivacyQuestion = {
  /** True when a persistent privacy limit already answers this question. */
  skipped: boolean;
  forcedPrivate: boolean;
  options: ResolvedOption<TaskPrivacyId>[];
};

export type ResolvedAdditionalContextOptions = {
  location: ResolvedOption<LocationId>[];
  peopleAround: ResolvedOption<PeopleAroundId>[];
  nextResponsibility: ResolvedOption<NextResponsibilityId>[];
  taskPrivacy: ResolvedTaskPrivacyQuestion;
};

const LOCATION_OPTIONS: Record<LocationId, ResolvedOption<LocationId>> = {
  home: {id: 'home', emoji: '🏠', label: 'Home'},
  work: {id: 'work', emoji: '💼', label: 'Work'},
  campus: {id: 'campus', emoji: '🎓', label: 'Campus'},
  store: {id: 'store', emoji: '🛍️', label: 'Store'},
  cafe: {id: 'cafe', emoji: '☕', label: 'Café'},
  gym: {id: 'gym', emoji: '🏋️', label: 'Gym'},
  travel: {id: 'travel', emoji: '🚗', label: 'Travel'},
  outside: {id: 'outside', emoji: '🌤️', label: 'Outside'},
  other: {id: 'other', emoji: '✍️', label: 'Other', allowsOtherText: true},
};

const PEOPLE_OPTIONS: Record<PeopleAroundId, ResolvedOption<PeopleAroundId>> = {
  alone: {id: 'alone', emoji: '👤', label: 'Alone', exclusive: true},
  friend: {id: 'friend', emoji: '🧑‍🤝‍🧑', label: 'Friend'},
  family: {id: 'family', emoji: '🏠', label: 'Family'},
  coworkers: {id: 'coworkers', emoji: '💼', label: 'Coworkers'},
  classmates: {id: 'classmates', emoji: '🎓', label: 'Classmates'},
  people_nearby: {id: 'people_nearby', emoji: '👥', label: 'People nearby'},
  other: {id: 'other', emoji: '✍️', label: 'Other', allowsOtherText: true},
};

const RESPONSIBILITY_OPTIONS: Record<
  NextResponsibilityId,
  ResolvedOption<NextResponsibilityId>
> = {
  work: {id: 'work', emoji: '💼', label: 'Work'},
  study: {id: 'study', emoji: '🎓', label: 'Study'},
  travel: {id: 'travel', emoji: '🚗', label: 'Travel'},
  shopping: {id: 'shopping', emoji: '🛍️', label: 'Shopping'},
  exercise: {id: 'exercise', emoji: '🏋️', label: 'Exercise'},
  household_task: {id: 'household_task', emoji: '🏠', label: 'Household task'},
  personal_task: {id: 'personal_task', emoji: '👤', label: 'Personal task'},
  other: {id: 'other', emoji: '✍️', label: 'Other', allowsOtherText: true},
};

const TASK_PRIVACY_OPTIONS: ResolvedOption<TaskPrivacyId>[] = [
  {id: 'private', emoji: '🔒', label: 'Yes, keep it private'},
  {id: 'visible', emoji: '👀', label: 'No, others can see it'},
];

/** Stable display order. Conditional entries drop out when unavailable. */
const LOCATION_ORDER: LocationId[] = [
  'home',
  'work',
  'campus',
  'store',
  'cafe',
  'gym',
  'travel',
  'outside',
  'other',
];

const PEOPLE_ORDER: PeopleAroundId[] = [
  'alone',
  'friend',
  'family',
  'coworkers',
  'classmates',
  'people_nearby',
  'other',
];

const RESPONSIBILITY_ORDER: NextResponsibilityId[] = [
  'work',
  'study',
  'travel',
  'shopping',
  'exercise',
  'household_task',
  'personal_task',
  'other',
];

export const isWorkBasedProfile = (profile: PreferenceProfile) =>
  profile.dailyLife.some(id => WORK_BASED_DAILY_LIFE_IDS.includes(id));

export const hasWorkResponsibility = (profile: PreferenceProfile) =>
  profile.dailyLife.some(id => WORK_RESPONSIBILITY_DAILY_LIFE_IDS.includes(id));

export const isOnCampus = (profile: PreferenceProfile) =>
  profile.dailyLife.includes('study') &&
  !!profile.studyLife &&
  CAMPUS_STUDY_LIFE_IDS.includes(profile.studyLife);

export const usesGym = (profile: PreferenceProfile) =>
  profile.hobbies.includes('exercise') &&
  (profile.hobbyDetails.exercise ?? []).includes('gym');

/**
 * Exercise as a responsibility needs an actual exercise signal. Outdoors,
 * music, or public presence must never imply it.
 */
export const hasExerciseSignal = (profile: PreferenceProfile) =>
  profile.hobbies.some(id => id === 'exercise' || id === 'walking' || id === 'sports') ||
  (profile.hobbyDetails.exercise ?? []).length > 0;

const pick = <Id extends string>(
  order: Id[],
  table: Record<Id, ResolvedOption<Id>>,
  available: (id: Id) => boolean,
): ResolvedOption<Id>[] =>
  order.filter(available).map(id => table[id]);

export function resolveAdditionalContextOptions(
  profile: PreferenceProfile | null,
): ResolvedAdditionalContextOptions {
  const work = profile ? isWorkBasedProfile(profile) : true;
  const campus = profile ? isOnCampus(profile) : true;
  const gym = profile ? usesGym(profile) : true;
  const workResponsibility = profile ? hasWorkResponsibility(profile) : true;
  const study = profile ? profile.dailyLife.includes('study') : true;
  const exercise = profile ? hasExerciseSignal(profile) : true;

  const forcedPrivate = profile
    ? profile.privacyLimits.includes('keep_tasks_private')
    : false;

  return {
    location: pick(LOCATION_ORDER, LOCATION_OPTIONS, id => {
      if (id === 'work') return work;
      if (id === 'campus') return campus;
      if (id === 'gym') return gym;
      return true;
    }),
    peopleAround: pick(PEOPLE_ORDER, PEOPLE_OPTIONS, id => {
      if (id === 'coworkers') return work;
      if (id === 'classmates') return campus;
      return true;
    }),
    nextResponsibility: pick(RESPONSIBILITY_ORDER, RESPONSIBILITY_OPTIONS, id => {
      if (id === 'work') return workResponsibility;
      if (id === 'study') return study;
      if (id === 'exercise') return exercise;
      return true;
    }),
    taskPrivacy: {
      skipped: forcedPrivate,
      forcedPrivate,
      options: forcedPrivate ? [] : TASK_PRIVACY_OPTIONS,
    },
  };
}

export const ADDITIONAL_CONTEXT_TITLES: Record<
  AdditionalContextQuestionId,
  {emoji: string; title: string}
> = {
  current_location: {emoji: '📍', title: 'Where are you right now?'},
  people_around: {emoji: '👥', title: 'Who is around you right now?'},
  next_responsibility: {emoji: '🎯', title: 'What do you need to get back to?'},
  task_privacy: {emoji: '🔒', title: 'Should the task be private?'},
};

export const locationLabel = (id: LocationId) => LOCATION_OPTIONS[id]?.label;
export const peopleLabel = (id: PeopleAroundId) => PEOPLE_OPTIONS[id]?.label;
export const responsibilityLabel = (id: NextResponsibilityId) =>
  RESPONSIBILITY_OPTIONS[id]?.label;
