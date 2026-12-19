import {EMPTY_ADDITIONAL_CONTEXT} from '../domain/context/additionalContext.types';
import {resolveTaskGenerationContext} from '../domain/context/resolveTaskGenerationContext';
import {
  buildPlanGenerationRequest,
  containsEmoji,
} from '../domain/plan/generationRequest';
import {
  EMPTY_PREFERENCE_PROFILE,
  PreferenceProfile,
} from '../domain/profile/preferenceProfile.types';
import {
  setQuestionnaireCustomValue,
  toggleQuestionnaireOption,
} from '../domain/profile/questionnaireV2Selection';

const build = (...steps: Array<[string, string]>): PreferenceProfile =>
  steps.reduce(
    (profile, [questionId, optionId]) =>
      toggleQuestionnaireOption(profile, questionId as never, optionId),
    EMPTY_PREFERENCE_PROFILE(),
  );

const resolve = (
  profile: PreferenceProfile | null,
  context: Partial<ReturnType<typeof EMPTY_ADDITIONAL_CONTEXT>> = {},
) =>
  resolveTaskGenerationContext({
    profile,
    additionalContext: {...EMPTY_ADDITIONAL_CONTEXT(), ...context},
  });

describe('task generation context', () => {
  it('maps the documented end-to-end example', () => {
    const profile = build(
      ['daily_life', 'study'],
      ['study_life', 'college_or_university'],
      ['hobbies', 'music'],
      ['music_preferences', 'familiar_songs'],
      ['movement_comfort', 'standing'],
      ['movement_comfort', 'sitting'],
      ['natural_task_styles', 'self_care'],
      ['natural_task_styles', 'organizing'],
      ['boredom_patterns', 'passive_tasks'],
      ['privacy_limits', 'no_messages'],
    );

    const context = resolve(profile, {
      location: 'home',
      peopleAround: ['alone'],
      nextResponsibility: 'study',
      taskMustBePrivate: true,
    });

    expect(context.hardConstraints).toEqual({
      noCalls: false,
      noMessages: true,
      noSocialContact: false,
      taskMustBePrivate: true,
      noMovement: false,
      travelSafeOnly: false,
    });
    expect(context.allowedTaskCapabilities).toEqual(
      expect.arrayContaining([
        'private_self_care',
        'wash_face',
        'familiar_music',
        'organizing',
        'study_transition',
      ]),
    );
    // Passive listening is dropped because passive tasks bore this user.
    expect(context.allowedTaskCapabilities).not.toContain('headphone_music');
    expect(context.relevantContextIds).toEqual([
      'location.home',
      'next_responsibility.study',
      'people.alone',
      'task_privacy.private',
    ]);
    expect(context.relevantPreferenceIds).toEqual(
      expect.arrayContaining([
        'hobby.music',
        'hobby_detail.music.familiar_songs',
        'natural_task_style.self_care',
        'natural_task_style.organizing',
        'boredom.passive_tasks',
        'privacy_limit.no_messages',
      ]),
    );
  });

  it('never invents a hobby the user did not select', () => {
    const context = resolve(build(['natural_task_styles', 'self_care']), {
      location: 'home',
    });
    expect(context.allowedTaskCapabilities).not.toContain('puzzle_game');
    expect(context.allowedTaskCapabilities).not.toContain('familiar_music');
    expect(context.allowedTaskCapabilities).not.toContain('reading');
  });

  it('sets travel safe only and strips attention-heavy capabilities', () => {
    const profile = build(
      ['hobbies', 'music'],
      ['natural_task_styles', 'writing'],
    );
    const context = resolve(profile, {location: 'travel'});

    expect(context.hardConstraints.travelSafeOnly).toBe(true);
    expect(context.allowedTaskCapabilities).not.toContain('private_writing');
    expect(context.allowedTaskCapabilities).not.toContain('reading');
    expect(context.blockedTaskCapabilities).toEqual(
      expect.arrayContaining(['typing', 'closed_eyes', 'visual_phone_interaction']),
    );
    expect(context.allowedTaskCapabilities).toEqual(
      expect.arrayContaining(['open_eye_grounding', 'phone_away']),
    );
  });

  it('lets hard limits win over every positive preference', () => {
    const profile = build(
      ['hobbies', 'socializing'],
      ['hobbies', 'exercise'],
      ['natural_task_styles', 'writing'],
      ['social_settings', 'no_contact'],
      ['movement_comfort', 'no_movement'],
      ['privacy_limits', 'keep_tasks_private'],
      ['privacy_limits', 'no_calls'],
    );
    const context = resolve(profile, {
      location: 'cafe',
      peopleAround: ['people_nearby'],
    });

    expect(context.hardConstraints.noSocialContact).toBe(true);
    expect(context.hardConstraints.noMovement).toBe(true);
    // Keep-tasks-private cannot be relaxed by the session answer.
    expect(context.hardConstraints.taskMustBePrivate).toBe(true);
    expect(context.allowedMovement).toEqual([]);
    expect(context.blockedTaskCapabilities).toEqual(
      expect.arrayContaining([
        'social_involvement',
        'phone_call',
        'stretching',
        'standing_reset',
        // Writing in an exposed place with people nearby stays blocked.
        'private_writing',
      ]),
    );
  });

  it('keeps writing available only when chosen and the place allows it', () => {
    const writer = build(['natural_task_styles', 'writing']);
    const alone = resolve(writer, {
      location: 'home',
      peopleAround: ['alone'],
      taskMustBePrivate: true,
    });
    expect(alone.allowedTaskCapabilities).toContain('private_writing');

    const nonWriter = resolve(build(['hobbies', 'reading']), {
      location: 'home',
      peopleAround: ['alone'],
    });
    expect(nonWriter.allowedTaskCapabilities).not.toContain('private_writing');
  });

  it('treats a gym preference as a preference, not a current location', () => {
    const profile = build(
      ['hobbies', 'exercise'],
      ['exercise_preferences', 'gym'],
    );
    const context = resolve(profile, {location: 'home'});
    expect(context.location).toBe('home');
    expect(context.allowedTaskCapabilities).not.toContain('exercise_transition');
  });

  it('does not involve people just because they are nearby', () => {
    const profile = build(['hobbies', 'socializing']);
    const context = resolve(profile, {
      location: 'work',
      peopleAround: ['coworkers'],
    });
    expect(context.allowedTaskCapabilities).not.toContain('social_involvement');
  });
});

describe('model request payload', () => {
  it('sends stable IDs with no emojis, labels, or custom text', () => {
    const profile = setQuestionnaireCustomValue(
      build(['daily_life', 'other'], ['hobbies', 'music']),
      'daily_life',
      'Night shifts at the hospital',
    );
    const context = resolve(profile, {
      location: 'home',
      peopleAround: ['alone'],
      nextResponsibility: 'personal_task',
    });

    const request = buildPlanGenerationRequest('i_miss_them', 'raw text', context);
    expect(containsEmoji(request)).toBe(false);
    expect(JSON.stringify(request.resolved_context)).not.toContain(
      'Night shifts at the hospital',
    );
    expect(request.resolved_context.location).toBe('home');
    expect(request.resolved_context.people_around).toEqual(['alone']);
    expect(request.resolved_context.next_responsibility).toBe('personal_task');
    expect(request.resolved_context.hard_constraints.travel_safe_only).toBe(false);
    // The user's own words travel in the approved input field only.
    expect(request.input_text).toBe('raw text');
  });
});
