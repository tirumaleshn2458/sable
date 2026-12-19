import {PreferenceProfile} from './preferenceProfile.types';
import {
  QUESTIONNAIRE_V2_QUESTIONS,
  QUESTIONNAIRE_V2_SECTIONS,
  V2SectionId,
} from './questionnaireV2Config';

/**
 * Display summary for the profile screen: grouped by section, emoji labels, no
 * internal IDs, no completion score, no percentage, no gamification.
 */

export type ProfileSummaryValue = {
  emoji: string;
  label: string;
};

export type ProfileSummarySection = {
  sectionId: V2SectionId;
  emoji: string;
  title: string;
  values: ProfileSummaryValue[];
  /** True when nothing was answered, so the UI can say so plainly. */
  empty: boolean;
};

export function buildProfileSummary(
  profile: PreferenceProfile,
): ProfileSummarySection[] {
  return QUESTIONNAIRE_V2_SECTIONS.map(section => {
    const values: ProfileSummaryValue[] = [];

    QUESTIONNAIRE_V2_QUESTIONS.filter(
      question => question.sectionId === section.id,
    ).forEach(question => {
      if (question.visibleWhen && !question.visibleWhen(profile)) return;
      const selected = question.read(profile);
      selected.forEach(id => {
        const option = question.options.find(item => item.id === id);
        if (!option) return;
        const custom = question.customValueKey
          ? profile.customValues?.[question.customValueKey]
          : undefined;
        values.push({
          emoji: option.emoji,
          label: option.id === 'other' && custom ? custom : option.label,
        });
      });
    });

    return {
      sectionId: section.id,
      emoji: section.emoji,
      title: section.title,
      values,
      empty: values.length === 0,
    };
  });
}

/** True when the profile has nothing Sable can personalise with yet. */
export const isProfileEmpty = (profile: PreferenceProfile) =>
  buildProfileSummary(profile).every(section => section.empty);
