import {
  EMPTY_PREFERENCE_PROFILE,
  PreferenceProfile,
} from '../domain/profile/preferenceProfile.types';
import {
  QUESTIONNAIRE_V2_QUESTIONS,
  visibleQuestions,
} from '../domain/profile/questionnaireV2Config';
import {
  markQuestionnaireCompleted,
  setQuestionnaireCustomValue,
  toggleQuestionnaireOption,
} from '../domain/profile/questionnaireV2Selection';
import {
  migrateQuestionnaireProfileToV2,
  sanitizePreferenceProfile,
} from '../domain/profile/profileMigration';
import {buildProfileSummary} from '../domain/profile/profileSummary';
import {EMPTY_QUESTIONNAIRE_PROFILE} from '../domain/questionnaire/questionnaire.types';

const build = (...steps: Array<[string, string]>): PreferenceProfile =>
  steps.reduce(
    (profile, [questionId, optionId]) =>
      toggleQuestionnaireOption(profile, questionId as never, optionId),
    EMPTY_PREFERENCE_PROFILE(),
  );

describe('questionnaire v2 answers', () => {
  it('lets daily life hold both part-time work and study', () => {
    const profile = build(
      ['daily_life', 'part_time_work'],
      ['daily_life', 'study'],
    );
    expect(profile.dailyLife).toEqual(['part_time_work', 'study']);
  });

  it('treats no movement as exclusive in both directions', () => {
    const seated = build(
      ['movement_comfort', 'sitting'],
      ['movement_comfort', 'standing'],
    );
    const locked = toggleQuestionnaireOption(
      seated,
      'movement_comfort',
      'no_movement',
    );
    expect(locked.movementComfort).toEqual(['no_movement']);

    const reopened = toggleQuestionnaireOption(
      locked,
      'movement_comfort',
      'stretching',
    );
    expect(reopened.movementComfort).toEqual(['stretching']);
  });

  it('treats no contact as exclusive in both directions', () => {
    const social = build(
      ['social_settings', 'meetups'],
      ['social_settings', 'parties'],
    );
    const locked = toggleQuestionnaireOption(
      social,
      'social_settings',
      'no_contact',
    );
    expect(locked.socialSettings).toEqual(['no_contact']);
    expect(
      toggleQuestionnaireOption(locked, 'social_settings', 'meetups')
        .socialSettings,
    ).toEqual(['meetups']);
  });

  it('shows follow-ups only while their parent option is selected', () => {
    const empty = EMPTY_PREFERENCE_PROFILE();
    const visibleIds = visibleQuestions(empty).map(question => question.id);
    expect(visibleIds).not.toContain('study_life');
    expect(visibleIds).not.toContain('exercise_preferences');
    expect(visibleIds).not.toContain('spiritual_activities');

    const studying = build(['daily_life', 'study'], ['hobbies', 'exercise']);
    const nowVisible = visibleQuestions(studying).map(question => question.id);
    expect(nowVisible).toContain('study_life');
    expect(nowVisible).toContain('exercise_preferences');
    expect(nowVisible).not.toContain('music_preferences');
  });

  it('clears hidden follow-up values when the parent option is removed', () => {
    const withGym = build(
      ['daily_life', 'study'],
      ['study_life', 'college_or_university'],
      ['hobbies', 'exercise'],
      ['exercise_preferences', 'gym'],
      ['natural_task_styles', 'spiritual_activities'],
      ['spiritual_activities', 'prayer'],
    );
    expect(withGym.hobbyDetails.exercise).toEqual(['gym']);
    expect(withGym.studyLife).toBe('college_or_university');
    expect(withGym.spiritualActivities).toEqual(['prayer']);

    const withoutParents = [
      ['daily_life', 'study'],
      ['hobbies', 'exercise'],
      ['natural_task_styles', 'spiritual_activities'],
    ].reduce(
      (profile, [questionId, optionId]) =>
        toggleQuestionnaireOption(profile, questionId as never, optionId),
      withGym,
    );

    expect(withoutParents.studyLife).toBeNull();
    expect(withoutParents.hobbyDetails.exercise).toBeUndefined();
    expect(withoutParents.spiritualActivities).toEqual([]);
  });

  it('keeps emojis in the config and out of the stored profile', () => {
    const emoji = /\p{Extended_Pictographic}/u;
    QUESTIONNAIRE_V2_QUESTIONS.forEach(question => {
      expect(emoji.test(question.emoji)).toBe(true);
      expect(emoji.test(question.title)).toBe(false);
      question.options.forEach(option => {
        expect(emoji.test(option.emoji)).toBe(true);
        expect(emoji.test(option.id)).toBe(false);
        expect(option.id).toMatch(/^[a-z0-9_]+$/);
      });
    });

    const profile = build(
      ['hobbies', 'music'],
      ['natural_task_styles', 'self_care'],
    );
    expect(emoji.test(JSON.stringify(profile))).toBe(false);

    // The summary is the display layer, so emojis appear only there.
    const summary = buildProfileSummary(profile);
    expect(summary.some(section => emoji.test(section.emoji))).toBe(true);
  });

  it('keeps boredom answers as avoidance signals and unselected options neutral', () => {
    const profile = build(['boredom_patterns', 'passive_tasks']);
    expect(profile.boredomPatterns).toEqual(['passive_tasks']);
    // Nothing else becomes true or false because of that choice.
    expect(profile.naturalTaskStyles).toEqual([]);
    expect(profile.hobbies).toEqual([]);
    expect(profile.movementComfort).toEqual([]);
  });

  it('keeps custom text local and drops it when the option is deselected', () => {
    const withOther = setQuestionnaireCustomValue(
      build(['daily_life', 'other']),
      'daily_life',
      'Night shifts',
    );
    expect(withOther.customValues?.dailyLifeOther).toBe('Night shifts');

    const removed = toggleQuestionnaireOption(withOther, 'daily_life', 'other');
    expect(removed.customValues?.dailyLifeOther).toBeUndefined();
  });

  it('records completion without any score or percentage', () => {
    const completed = markQuestionnaireCompleted(build(['hobbies', 'reading']));
    expect(completed.completedAt).toEqual(expect.any(String));
    expect(Object.keys(completed)).not.toContain('score');
    expect(Object.keys(completed)).not.toContain('completionPercentage');
  });
});

describe('questionnaire v2 migration', () => {
  it('carries over values that map exactly and leaves the rest unset', () => {
    const v1 = {
      ...EMPTY_QUESTIONNAIRE_PROFILE(),
      answers: {
        daily_role: {
          selectedOptionIds: ['daily_role:studying'],
          selectedFollowUpIds: ['daily_role:studying:college'],
        },
        natural_activities: {
          selectedOptionIds: ['natural_activities:music'],
          selectedFollowUpIds: ['natural_activities:music:familiar_music'],
        },
        privacy_fit: {
          selectedOptionIds: ['privacy_fit:no_messages'],
          selectedFollowUpIds: [],
        },
        // Nothing in v2 matches this, so it must not be guessed into a value.
        task_length: {
          selectedOptionIds: ['task_length:five_minutes'],
          selectedFollowUpIds: [],
        },
      },
    };

    const migrated = migrateQuestionnaireProfileToV2(v1);
    expect(migrated.questionnaireVersion).toBe('v2');
    expect(migrated.dailyLife).toEqual(['study']);
    expect(migrated.studyLife).toBe('college_or_university');
    expect(migrated.hobbies).toEqual(['music']);
    expect(migrated.hobbyDetails.music).toEqual(['familiar_songs']);
    expect(migrated.privacyLimits).toEqual(['no_messages']);
    expect(migrated.movementComfort).toEqual([]);
    expect(migrated.boredomPatterns).toEqual([]);
  });

  it('never crashes on missing or unknown stored values', () => {
    expect(migrateQuestionnaireProfileToV2(undefined).dailyLife).toEqual([]);
    expect(sanitizePreferenceProfile(null)).toBeNull();
    expect(sanitizePreferenceProfile({questionnaireVersion: 'v1'})).toBeNull();
    expect(sanitizePreferenceProfile('broken')).toBeNull();

    const cleaned = sanitizePreferenceProfile({
      ...EMPTY_PREFERENCE_PROFILE(),
      hobbies: ['music', 'not_a_hobby', 42],
      movementComfort: 'sitting',
    });
    expect(cleaned?.hobbies).toEqual(['music']);
    expect(cleaned?.movementComfort).toEqual([]);
  });
});
