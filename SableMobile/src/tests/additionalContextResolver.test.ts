import {
  EMPTY_ADDITIONAL_CONTEXT,
} from '../domain/context/additionalContext.types';
import {
  selectTaskPrivacy,
  togglePersonAround,
} from '../domain/context/additionalContextSelection';
import {resolveAdditionalContextOptions} from '../domain/context/resolveAdditionalContextOptions';
import {
  EMPTY_PREFERENCE_PROFILE,
  PreferenceProfile,
} from '../domain/profile/preferenceProfile.types';
import {toggleQuestionnaireOption} from '../domain/profile/questionnaireV2Selection';

const build = (...steps: Array<[string, string]>): PreferenceProfile =>
  steps.reduce(
    (profile, [questionId, optionId]) =>
      toggleQuestionnaireOption(profile, questionId as never, optionId),
    EMPTY_PREFERENCE_PROFILE(),
  );

const ids = (options: Array<{id: string}>) => options.map(option => option.id);

describe('additional context option resolver', () => {
  it('resolves the part-time work plus college profile exactly', () => {
    const profile = build(
      ['daily_life', 'part_time_work'],
      ['daily_life', 'study'],
      ['study_life', 'college_or_university'],
    );
    const options = resolveAdditionalContextOptions(profile);

    expect(ids(options.location)).toEqual([
      'home',
      'work',
      'campus',
      'store',
      'cafe',
      'travel',
      'outside',
      'other',
    ]);
    expect(ids(options.peopleAround)).toEqual([
      'alone',
      'friend',
      'family',
      'coworkers',
      'classmates',
      'people_nearby',
      'other',
    ]);
    expect(ids(options.nextResponsibility)).toEqual([
      'work',
      'study',
      'travel',
      'shopping',
      'household_task',
      'personal_task',
      'other',
    ]);
  });

  it('shows Gym as a location only when exercise and gym are both selected', () => {
    const exerciseOnly = build(['hobbies', 'exercise']);
    expect(ids(resolveAdditionalContextOptions(exerciseOnly).location)).not.toContain(
      'gym',
    );

    const withGym = build(
      ['hobbies', 'exercise'],
      ['exercise_preferences', 'gym'],
    );
    const options = resolveAdditionalContextOptions(withGym);
    expect(ids(options.location)).toEqual([
      'home',
      'store',
      'cafe',
      'gym',
      'travel',
      'outside',
      'other',
    ]);
  });

  it('never lets Outdoors alone imply an exercise responsibility', () => {
    const outdoors = build(['hobbies', 'outdoors']);
    expect(
      ids(resolveAdditionalContextOptions(outdoors).nextResponsibility),
    ).not.toContain('exercise');

    const music = build(['hobbies', 'music']);
    expect(
      ids(resolveAdditionalContextOptions(music).nextResponsibility),
    ).not.toContain('exercise');

    const publicPresence = build(['social_settings', 'public_presence']);
    expect(
      ids(resolveAdditionalContextOptions(publicPresence).nextResponsibility),
    ).not.toContain('exercise');
  });

  it('offers exercise when walking or sports is selected', () => {
    const walking = build(['hobbies', 'walking']);
    expect(
      ids(resolveAdditionalContextOptions(walking).nextResponsibility),
    ).toContain('exercise');

    const sports = build(['hobbies', 'sports']);
    expect(
      ids(resolveAdditionalContextOptions(sports).nextResponsibility),
    ).toContain('exercise');
  });

  it('shows every option when there is no profile at all', () => {
    const options = resolveAdditionalContextOptions(null);
    expect(ids(options.location)).toEqual([
      'home',
      'work',
      'campus',
      'store',
      'cafe',
      'gym',
      'travel',
      'outside',
      'other',
    ]);
    expect(ids(options.peopleAround)).toEqual([
      'alone',
      'friend',
      'family',
      'coworkers',
      'classmates',
      'people_nearby',
      'other',
    ]);
    expect(ids(options.nextResponsibility)).toEqual([
      'work',
      'study',
      'travel',
      'shopping',
      'exercise',
      'household_task',
      'personal_task',
      'other',
    ]);
    expect(options.taskPrivacy.skipped).toBe(false);
  });

  it('falls back to every option when the stored profile is unusable', () => {
    // sanitizePreferenceProfile returns null for a failed or invalid load, and
    // the resolver must treat that as "show everything", never an empty list.
    const options = resolveAdditionalContextOptions(null);
    expect(options.location.length).toBeGreaterThan(0);
    expect(options.peopleAround.length).toBeGreaterThan(0);
    expect(options.nextResponsibility.length).toBeGreaterThan(0);
  });

  it('skips the privacy question and locks it on when tasks must stay private', () => {
    const profile = build(['privacy_limits', 'keep_tasks_private']);
    const options = resolveAdditionalContextOptions(profile);
    expect(options.taskPrivacy.skipped).toBe(true);
    expect(options.taskPrivacy.forcedPrivate).toBe(true);
    expect(options.taskPrivacy.options).toEqual([]);

    // The session answer cannot relax the persistent limit.
    const context = selectTaskPrivacy(
      EMPTY_ADDITIONAL_CONTEXT(),
      'visible',
      profile,
    );
    expect(context.taskMustBePrivate).toBe(true);
  });

  it('keeps Alone exclusive among the people around', () => {
    const withPeople = togglePersonAround(
      togglePersonAround(EMPTY_ADDITIONAL_CONTEXT(), 'friend'),
      'family',
    );
    expect(withPeople.peopleAround).toEqual(['friend', 'family']);

    const alone = togglePersonAround(withPeople, 'alone');
    expect(alone.peopleAround).toEqual(['alone']);

    expect(togglePersonAround(alone, 'coworkers').peopleAround).toEqual([
      'coworkers',
    ]);
  });

  it('never preselects an option just because it is visible', () => {
    const context = EMPTY_ADDITIONAL_CONTEXT();
    expect(context.location).toBeNull();
    expect(context.peopleAround).toEqual([]);
    expect(context.nextResponsibility).toBeNull();
    expect(context.taskMustBePrivate).toBeNull();
  });
});
