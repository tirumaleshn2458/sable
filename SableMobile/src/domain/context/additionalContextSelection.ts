import {PreferenceProfile} from '../profile/preferenceProfile.types';
import {
  AdditionalContext,
  AdditionalContextCustomValues,
  LocationId,
  NextResponsibilityId,
  PeopleAroundId,
  TaskPrivacyId,
} from './additionalContext.types';

/**
 * Session-only selection rules for Additional Context. These never write to the
 * saved preference profile.
 */

export const selectLocation = (
  context: AdditionalContext,
  id: LocationId,
): AdditionalContext => {
  const location = context.location === id ? null : id;
  const custom = {...(context.customValues ?? {})};
  if (location !== 'other') delete custom.locationOther;
  return {...context, location, customValues: custom};
};

export const togglePersonAround = (
  context: AdditionalContext,
  id: PeopleAroundId,
): AdditionalContext => {
  const selected = context.peopleAround.includes(id);
  let peopleAround: PeopleAroundId[];
  if (selected) {
    peopleAround = context.peopleAround.filter(item => item !== id);
  } else if (id === 'alone') {
    peopleAround = ['alone'];
  } else {
    peopleAround = [...context.peopleAround.filter(item => item !== 'alone'), id];
  }
  const custom = {...(context.customValues ?? {})};
  if (!peopleAround.includes('other')) delete custom.peopleOther;
  return {...context, peopleAround, customValues: custom};
};

export const selectNextResponsibility = (
  context: AdditionalContext,
  id: NextResponsibilityId,
): AdditionalContext => {
  const nextResponsibility = context.nextResponsibility === id ? null : id;
  const custom = {...(context.customValues ?? {})};
  if (nextResponsibility !== 'other') delete custom.responsibilityOther;
  return {...context, nextResponsibility, customValues: custom};
};

/**
 * A persistent "keep tasks private" limit always wins: the session answer is
 * ignored rather than allowed to relax it.
 */
export const selectTaskPrivacy = (
  context: AdditionalContext,
  id: TaskPrivacyId,
  profile: PreferenceProfile | null,
): AdditionalContext => {
  if (profile?.privacyLimits.includes('keep_tasks_private')) {
    return {...context, taskMustBePrivate: true};
  }
  return {...context, taskMustBePrivate: id === 'private'};
};

export const applyProfilePrivacy = (
  context: AdditionalContext,
  profile: PreferenceProfile | null,
): AdditionalContext =>
  profile?.privacyLimits.includes('keep_tasks_private')
    ? {...context, taskMustBePrivate: true}
    : context;

export const setAdditionalContextCustomValue = (
  context: AdditionalContext,
  key: keyof AdditionalContextCustomValues,
  text: string,
): AdditionalContext => {
  const custom = {...(context.customValues ?? {})};
  const clean = text.slice(0, 80);
  if (clean) custom[key] = clean;
  else delete custom[key];
  return {...context, customValues: custom};
};

export const hasAnyAdditionalContext = (context: AdditionalContext) =>
  context.location !== null ||
  context.peopleAround.length > 0 ||
  context.nextResponsibility !== null ||
  context.taskMustBePrivate !== null;
