import {compileSableProfile} from '../domain/questionnaire/compileProfile';
import {
  QUESTIONNAIRE_QUESTIONS,
  emojiForOptionId,
} from '../domain/questionnaire/questionnaireConfig';
import {
  EMPTY_QUESTIONNAIRE_PROFILE,
  QuestionnaireProfile,
} from '../domain/questionnaire/questionnaire.types';

const profileWith = (
  answers: QuestionnaireProfile['answers'],
): QuestionnaireProfile => ({
  ...EMPTY_QUESTIONNAIRE_PROFILE(),
  completedAt: '2026-08-03T00:00:00.000Z',
  updatedAt: '2026-08-03T00:00:00.000Z',
  answers,
});

const answer = (...ids: string[]) => ({
  selectedOptionIds: ids.filter(id => id.split(':').length === 2),
  selectedFollowUpIds: ids.filter(id => id.split(':').length > 2),
});

test('conditional follow-ups are configured only on their parent option', () => {
  const activities = QUESTIONNAIRE_QUESTIONS.find(
    item => item.id === 'natural_activities',
  )!;
  const walking = activities.options.find(item => item.label === 'Walking')!;
  const other = activities.options.find(item => item.label === 'Other')!;
  expect(walking.followUp?.optionIds).toContain(
    'natural_activities:walking:short_walks',
  );
  expect(other.followUp).toBeUndefined();
});

test('every questionnaire preference section is optional and may be skipped', () => {
  expect(QUESTIONNAIRE_QUESTIONS.every(item => item.required === false)).toBe(true);
  for (const question of QUESTIONNAIRE_QUESTIONS) {
    expect(
      question.validate({selectedOptionIds: [], selectedFollowUpIds: []}),
    ).toBeNull();
  }
  const compiled = compileSableProfile(profileWith({}));
  expect(compiled.backgroundContext).toEqual([]);
  expect(compiled.optionalPreferences).toEqual([]);
  expect(compiled.hardLimits).toEqual([]);
});

test('hard limits override positive preferences deterministically', () => {
  const source = profileWith({
    natural_activities: answer(
      'natural_activities:walking',
      'natural_activities:walking:short_walks',
    ),
    hard_limits: answer(
      'hard_limits:movement',
      'hard_limits:movement:walking',
    ),
  });
  const first = compileSableProfile(source);
  const second = compileSableProfile(source);
  expect(first).toEqual(second);
  expect(first.blockedIds).toContain('movement_walking');
  expect(first.authorizedMechanismIds).not.toContain('movement_short_walk');
  expect(first.optionalPreferences).toContain(
    'The user is comfortable taking a short walk.',
  );
  expect(first.hardLimits).toContain('Do not suggest walking.');
});

test('No spiritual and No writing are negative overrides', () => {
  const compiled = compileSableProfile(
    profileWith({
      spiritual_fit: answer('spiritual_fit:no_spiritual'),
      writing_fit: answer('writing_fit:no_writing'),
    }),
  );
  expect(compiled.blockedIds).toContain('spiritual_all');
  expect(compiled.personalWritingBlocked).toBe(true);
  expect(compiled.personalWritingAuthorizationIds).toEqual([]);
  expect(compiled.responsibilityWritingAllowed).toBe(true);
  expect(compiled.hardLimits).toEqual(
    expect.arrayContaining([
      'Do not suggest spiritual activities.',
      'Do not suggest writing.',
    ]),
  );
});

test('music requires selection and task style never authorizes it', () => {
  const taskStyleOnly = compileSableProfile(
    profileWith({task_style: answer('task_style:entertaining')}),
  );
  expect(taskStyleOnly.authorizedMechanismIds).not.toContain('music_familiar');

  const selected = compileSableProfile(
    profileWith({
      entertainment_fit: answer(
        'entertainment_fit:music',
        'entertainment_fit:music:familiar_songs',
      ),
    }),
  );
  expect(selected.authorizedMechanismIds).toContain('music_familiar');
  expect(selected.selectedPositivePreferences).toEqual([
    {
      id: 'music_familiar',
      meaning: 'The user sometimes finds listening to familiar music helpful.',
    },
  ]);
  expect(JSON.stringify(selected)).not.toContain('🎵');
});

test('emoji metadata is visual only and is resolved independently of stable IDs', () => {
  const activities = QUESTIONNAIRE_QUESTIONS.find(
    item => item.id === 'natural_activities',
  )!;
  expect(activities.emoji).toBe('✨');
  expect(activities.options.find(item => item.label === 'Music')?.emoji).toBe('🎵');
  expect(emojiForOptionId('natural_activities:music:familiar_music')).toBe('🎵');
  expect(activities.options.find(item => item.label === 'Other')?.emoji).toBeUndefined();
});

test('writing surface and duration compile to canonical values', () => {
  const compiled = compileSableProfile(
    profileWith({
      writing_fit: answer('writing_fit:one_sentence', 'writing_fit:typing_only'),
      task_length: answer('task_length:five_minutes'),
    }),
  );
  expect(compiled.preferredWritingSurface).toBe('typing');
  expect(compiled.personalWritingAuthorizationIds).toEqual(['one_sentence']);
  expect(compiled.preferredDuration).toEqual({
    minimumSeconds: 120,
    maximumSeconds: 300,
  });
});
