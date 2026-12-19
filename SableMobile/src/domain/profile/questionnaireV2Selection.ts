import {
  HobbyDetails,
  PreferenceProfile,
  ProfileCustomValues,
} from './preferenceProfile.types';
import {
  QUESTIONNAIRE_V2_QUESTIONS,
  V2QuestionId,
  questionV2ById,
} from './questionnaireV2Config';

/**
 * Pure selection rules for questionnaire v2: exclusivity, follow-up pruning and
 * custom text handling. No persistence and no UI concerns live here.
 */

const HOBBY_DETAIL_PARENTS: Array<[keyof HobbyDetails, string]> = [
  ['exercise', 'exercise'],
  ['music', 'music'],
  ['gaming', 'gaming'],
  ['sports', 'sports'],
  ['building', 'building'],
];

const withoutKey = (
  values: ProfileCustomValues | undefined,
  key: keyof ProfileCustomValues,
): ProfileCustomValues => {
  const next = {...(values ?? {})};
  delete next[key];
  return next;
};

/**
 * Drops values whose parent option is no longer selected. Hidden follow-up
 * answers must never leak into the resolved context or a later summary.
 */
export function pruneProfile(profile: PreferenceProfile): PreferenceProfile {
  let custom: ProfileCustomValues = {...(profile.customValues ?? {})};

  const studying = profile.dailyLife.includes('study');
  const studyLife = studying ? (profile.studyLife ?? null) : null;
  if (!studying || studyLife !== 'other') {
    custom = withoutKey(custom, 'studyLifeOther');
  }
  if (!profile.dailyLife.includes('other')) {
    custom = withoutKey(custom, 'dailyLifeOther');
  }
  if (!profile.hobbies.includes('other')) {
    custom = withoutKey(custom, 'hobbyOther');
  }
  if (!profile.socialSettings.includes('other')) {
    custom = withoutKey(custom, 'socialOther');
  }

  const hobbyDetails: HobbyDetails = {};
  HOBBY_DETAIL_PARENTS.forEach(([key, hobby]) => {
    if (!profile.hobbies.includes(hobby as never)) return;
    const values = profile.hobbyDetails[key];
    if (values?.length) {
      hobbyDetails[key] = values as never;
    }
  });

  const spiritualAllowed = profile.naturalTaskStyles.includes(
    'spiritual_activities',
  );
  const spiritualActivities = spiritualAllowed
    ? (profile.spiritualActivities ?? [])
    : [];
  if (!spiritualActivities.includes('other')) {
    custom = withoutKey(custom, 'spiritualOther');
  }

  return {
    ...profile,
    studyLife,
    hobbyDetails,
    spiritualActivities,
    customValues: custom,
  };
}

const applyExclusivity = (
  questionId: V2QuestionId,
  current: string[],
  optionId: string,
) => {
  const question = questionV2ById(questionId);
  if (!question) return current;
  const picked = question.options.find(item => item.id === optionId);
  const selecting = !current.includes(optionId);

  if (question.mode === 'single') {
    return selecting ? [optionId] : [];
  }
  if (!selecting) {
    return current.filter(item => item !== optionId);
  }
  if (picked?.exclusive) {
    return [optionId];
  }
  const exclusiveIds = question.options
    .filter(item => item.exclusive)
    .map(item => item.id);
  return [...current.filter(item => !exclusiveIds.includes(item)), optionId];
};

export function toggleQuestionnaireOption(
  profile: PreferenceProfile,
  questionId: V2QuestionId,
  optionId: string,
  now: Date = new Date(),
): PreferenceProfile {
  const question = questionV2ById(questionId);
  if (!question) return profile;
  const next = applyExclusivity(questionId, question.read(profile), optionId);
  return pruneProfile({
    ...question.write(profile, next),
    updatedAt: now.toISOString(),
  });
}

export function setQuestionnaireCustomValue(
  profile: PreferenceProfile,
  questionId: V2QuestionId,
  text: string,
  now: Date = new Date(),
): PreferenceProfile {
  const key = questionV2ById(questionId)?.customValueKey;
  if (!key) return profile;
  const clean = text.slice(0, 80);
  return {
    ...profile,
    customValues: clean
      ? {...(profile.customValues ?? {}), [key]: clean}
      : withoutKey(profile.customValues, key),
    updatedAt: now.toISOString(),
  };
}

export const isOptionSelected = (
  profile: PreferenceProfile,
  questionId: V2QuestionId,
  optionId: string,
) => (questionV2ById(questionId)?.read(profile) ?? []).includes(optionId);

/** True when the user has given Sable something to work with. */
export const hasAnyAnswer = (profile: PreferenceProfile) =>
  QUESTIONNAIRE_V2_QUESTIONS.some(question => question.read(profile).length > 0);

export function markSectionSkipped(
  profile: PreferenceProfile,
  sectionId: string,
  now: Date = new Date(),
): PreferenceProfile {
  const skipped = new Set(profile.skippedSections ?? []);
  skipped.add(sectionId);
  return {...profile, skippedSections: [...skipped], updatedAt: now.toISOString()};
}

export function markQuestionnaireCompleted(
  profile: PreferenceProfile,
  now: Date = new Date(),
): PreferenceProfile {
  return {
    ...pruneProfile(profile),
    completedAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}
