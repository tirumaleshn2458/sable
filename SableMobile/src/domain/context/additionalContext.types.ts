/**
 * Additional Context describes the current moment only. It is never merged into
 * the saved preference profile and never outlives the generation session.
 */

export type LocationId =
  | 'home'
  | 'work'
  | 'campus'
  | 'store'
  | 'cafe'
  | 'gym'
  | 'travel'
  | 'outside'
  | 'other';

export type PeopleAroundId =
  | 'alone'
  | 'friend'
  | 'family'
  | 'coworkers'
  | 'classmates'
  | 'people_nearby'
  | 'other';

export type NextResponsibilityId =
  | 'work'
  | 'study'
  | 'travel'
  | 'shopping'
  | 'exercise'
  | 'household_task'
  | 'personal_task'
  | 'other';

export type TaskPrivacyId = 'private' | 'visible';

export type AdditionalContextCustomValues = {
  locationOther?: string;
  peopleOther?: string;
  responsibilityOther?: string;
};

export type AdditionalContext = {
  location: LocationId | null;
  peopleAround: PeopleAroundId[];
  nextResponsibility: NextResponsibilityId | null;
  taskMustBePrivate: boolean | null;
  customValues?: AdditionalContextCustomValues;
};

export const EMPTY_ADDITIONAL_CONTEXT = (): AdditionalContext => ({
  location: null,
  peopleAround: [],
  nextResponsibility: null,
  taskMustBePrivate: null,
  customValues: {},
});

export type AdditionalContextQuestionId =
  | 'current_location'
  | 'people_around'
  | 'next_responsibility'
  | 'task_privacy';
