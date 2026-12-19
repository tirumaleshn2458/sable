import {
  labelForOptionId,
  QUESTIONNAIRE_QUESTIONS,
} from './questionnaireConfig';
import {
  QuestionnaireProfile,
  SableProfile,
} from './questionnaire.types';

const CANONICAL_EFFECTS: Record<string, string> = {
  'natural_activities:walking:short_walks': 'movement_short_walk',
  'natural_activities:walking:long_walks': 'movement_long_walk',
  'natural_activities:walking:indoor_walks': 'movement_indoor_walk',
  'natural_activities:exercise:stretching': 'movement_stretching',
  'natural_activities:exercise:light_exercise': 'movement_light_exercise',
  'natural_activities:exercise:gym_workout': 'movement_full_exercise',
  'natural_activities:music:listening': 'music_listening',
  'natural_activities:music:familiar_music': 'music_familiar',
  'natural_activities:reading:short_reading': 'reading_short',
  'natural_activities:gaming:mobile': 'gaming_mobile',
  'natural_activities:gaming:puzzles': 'gaming_puzzle',
  'natural_activities:cooking:quick_meals': 'cooking_quick_meals',
  'natural_activities:coding:problem_solving': 'coding_problem_solving',
  'natural_activities:drawing:sketching': 'drawing_sketching',
  'natural_activities:pets:feeding': 'pets_feeding',
  'natural_activities:prayer:silent_prayer': 'spiritual_silent_prayer',
  'movement_fit:stretching': 'movement_stretching',
  'movement_fit:short_walks': 'movement_short_walk',
  'movement_fit:long_walks': 'movement_long_walk',
  'movement_fit:light_exercise': 'movement_light_exercise',
  'movement_fit:full_exercise': 'movement_full_exercise',
  'entertainment_fit:music:familiar_songs': 'music_familiar',
  'entertainment_fit:gaming:mobile': 'gaming_mobile',
  'entertainment_fit:gaming:puzzle_games': 'gaming_puzzle',
  'spiritual_fit:prayer:silent_prayer': 'spiritual_silent_prayer',
  'spiritual_fit:quiet_sitting': 'spiritual_quiet_sitting',
  'writing_fit:one_sentence': 'writing_one_sentence',
  'hard_limits:writing:all_writing': 'writing_all',
  'hard_limits:writing:emotional_writing': 'writing_emotional',
  'hard_limits:writing:typing': 'writing_typing',
  'hard_limits:writing:handwriting': 'writing_handwriting',
  'hard_limits:movement:standing': 'movement_standing',
  'hard_limits:movement:walking': 'movement_walking',
  'hard_limits:movement:stretching': 'movement_stretching',
  'hard_limits:movement:exercise': 'movement_exercise',
  'hard_limits:audio:music': 'audio_music',
  'hard_limits:audio:all_audio': 'audio_all',
  'hard_limits:people:all_people': 'people_all',
  'hard_limits:spiritual_tasks': 'spiritual_all',
  'hard_limits:extra_screens': 'extra_screens',
  'hard_limits:waiting': 'waiting',
  'hard_limits:cooking': 'cooking',
  'hard_limits:cleaning': 'cleaning',
  'hard_limits:setup:preparation': 'setup_preparation',
  'hard_limits:setup:multiple_steps': 'setup_multiple_steps',
  'privacy_fit:no_typing': 'privacy_no_typing',
  'privacy_fit:no_audio': 'audio_all',
  'privacy_fit:no_calls': 'calls',
  'privacy_fit:no_messages': 'messages',
};

const WRITING_TYPES: Record<string, string> = {
  'writing_fit:one_sentence': 'one_sentence',
  'writing_fit:short_bullets': 'short_bullets',
  'writing_fit:checklist': 'checklist',
  'writing_fit:practical_note': 'practical_note',
  'writing_fit:unsent_message': 'unsent_message',
  'writing_fit:short_reflection': 'short_reflection',
};

const DURATIONS: Record<string, {minimumSeconds: number; maximumSeconds: number}> = {
  'task_length:under_minute': {minimumSeconds: 20, maximumSeconds: 60},
  'task_length:two_minutes': {minimumSeconds: 60, maximumSeconds: 120},
  'task_length:five_minutes': {minimumSeconds: 120, maximumSeconds: 300},
  'task_length:ten_minutes': {minimumSeconds: 300, maximumSeconds: 600},
  'task_length:fifteen_minutes': {minimumSeconds: 300, maximumSeconds: 900},
  'task_length:twenty_minutes': {minimumSeconds: 300, maximumSeconds: 1200},
  'task_length:one_item': {minimumSeconds: 0, maximumSeconds: 300},
  'task_length:no_timer': {minimumSeconds: 0, maximumSeconds: 1200},
  'task_length:flexible': {minimumSeconds: 0, maximumSeconds: 1200},
};

const uniqueSorted = (values: string[]) => [...new Set(values)].sort();

const BACKGROUND_QUESTION_IDS = new Set([
  'daily_role',
  'usual_setting',
  'routine_changes',
]);

const PREFERENCE_SENTENCES: Record<string, string> = {
  movement_short_walk: 'The user is comfortable taking a short walk.',
  movement_long_walk: 'The user is comfortable taking a longer walk.',
  movement_indoor_walk: 'The user is comfortable walking indoors.',
  movement_stretching: 'The user sometimes finds stretching helpful.',
  movement_light_exercise: 'The user is comfortable with light exercise.',
  movement_full_exercise: 'The user is comfortable with a full workout.',
  music_listening: 'The user sometimes finds listening to music helpful.',
  music_familiar:
    'The user sometimes finds listening to familiar music helpful.',
  reading_short: 'The user sometimes finds short reading helpful.',
  gaming_mobile: 'The user sometimes enjoys mobile games.',
  gaming_puzzle: 'The user sometimes enjoys puzzle games.',
  cooking_quick_meals: 'The user is comfortable making a quick meal.',
  coding_problem_solving:
    'The user sometimes enjoys coding or problem-solving.',
  drawing_sketching: 'The user sometimes enjoys sketching.',
  pets_feeding: 'The user is comfortable doing a normal pet-care task.',
  spiritual_silent_prayer: 'The user is comfortable with silent prayer.',
  spiritual_quiet_sitting: 'The user is comfortable with quiet sitting.',
};

const HARD_LIMIT_SENTENCES: Record<string, string> = {
  writing_all: 'Do not suggest writing.',
  writing_emotional: 'Do not suggest emotional writing.',
  writing_typing: 'Do not suggest typing.',
  writing_handwriting: 'Do not suggest handwriting.',
  movement_standing: 'Do not suggest standing.',
  movement_walking: 'Do not suggest walking.',
  movement_stretching: 'Do not suggest stretching.',
  movement_exercise: 'Do not suggest exercise or a workout.',
  audio_music: 'Do not suggest music.',
  audio_all: 'Do not suggest audio activities.',
  people_all: 'Do not suggest involving another person.',
  spiritual_all: 'Do not suggest spiritual activities.',
  extra_screens: 'Do not suggest additional screen or phone activities.',
  waiting: 'Do not suggest waiting as a task.',
  cooking: 'Do not suggest cooking.',
  cleaning: 'Do not suggest cleaning.',
  setup_preparation:
    'Do not suggest tasks that require preparation or setup.',
  setup_multiple_steps: 'Do not suggest tasks with multiple setup steps.',
  privacy_no_typing: 'Do not suggest typing in the current setting.',
  calls: 'Do not suggest phone calls.',
  messages: 'Do not suggest messaging another person.',
  'privacy_fit:fully_private': 'Only suggest tasks that can be done privately.',
  'privacy_fit:discreet_only': 'Only suggest discreet tasks.',
  'privacy_fit:silent_only': 'Only suggest silent tasks.',
  'privacy_fit:shared_space': 'Only suggest tasks suitable for a shared space.',
};

const NEGATIVE_PREFERENCE_SENTENCES: Record<string, string> = {
  'writing_fit:no_writing': 'Do not suggest writing.',
  'spiritual_fit:no_spiritual': 'Do not suggest spiritual activities.',
  'entertainment_fit:no_entertainment':
    'Do not suggest entertainment as a task.',
  'social_fit:no_people': 'Do not suggest involving another person.',
};

const cleanLabel = (value: string) =>
  value.trim().replace(/\s+/g, ' ').replace(/[.]+$/g, '');

const chosenSpecificValues = (
  questionId: string,
  selectedOptionIds: string[],
  selectedFollowUpIds: string[],
) => {
  const question = QUESTIONNAIRE_QUESTIONS.find(item => item.id === questionId);
  if (!question) return [...selectedOptionIds, ...selectedFollowUpIds];
  const parentWithFollowUp = new Set(
    question.options
      .filter(option =>
        option.followUp?.optionIds.some(id => selectedFollowUpIds.includes(id)),
      )
      .map(option => option.id),
  );
  return [
    ...selectedOptionIds.filter(id => !parentWithFollowUp.has(id)),
    ...selectedFollowUpIds,
  ];
};

const readablePreference = (canonical: string, optionId: string) =>
  PREFERENCE_SENTENCES[canonical] ??
  `The user sometimes finds ${cleanLabel(
    labelForOptionId(optionId),
  ).toLowerCase()} acceptable or helpful.`;

const readableLimit = (canonical: string, optionId: string) =>
  HARD_LIMIT_SENTENCES[canonical] ??
  `Do not suggest ${cleanLabel(labelForOptionId(optionId)).toLowerCase()}.`;

const authorizationIsBlocked = (authorization: string, blocked: string[]) => {
  const values = new Set(blocked);
  if (values.has(authorization)) return true;
  if (
    values.has('movement_walking') &&
    ['movement_short_walk', 'movement_long_walk', 'movement_indoor_walk'].includes(
      authorization,
    )
  )
    return true;
  if (
    values.has('movement_exercise') &&
    ['movement_light_exercise', 'movement_full_exercise'].includes(authorization)
  )
    return true;
  if (
    (values.has('audio_all') || values.has('audio_music')) &&
    authorization.startsWith('music_')
  )
    return true;
  if (values.has('extra_screens') && authorization.startsWith('gaming_'))
    return true;
  if (values.has('writing_all') && authorization.startsWith('writing_'))
    return true;
  if (values.has('spiritual_all') && authorization.startsWith('spiritual_'))
    return true;
  return false;
};

export function compileSableProfile(
  source: QuestionnaireProfile,
): SableProfile {
  const authorized: string[] = [];
  const blocked: string[] = [];
  const ranked: string[] = [];
  const flattenedAnswers: Record<string, string[]> = {};
  const backgroundContext: string[] = [];
  const optionalPreferences: string[] = [];
  const hardLimits: string[] = [];
  const selectedPositivePreferences: Array<{id: string; meaning: string}> = [];
  const selectedContext: Array<{id: string; meaning: string}> = [];

  for (const question of QUESTIONNAIRE_QUESTIONS) {
    const answer = source.answers[question.id];
    const values = uniqueSorted([
      ...(answer?.selectedOptionIds ?? []),
      ...(answer?.selectedFollowUpIds ?? []),
    ]);
    flattenedAnswers[question.id] = values;
    const target =
      question.effect === 'authorize'
        ? authorized
        : question.effect === 'block'
        ? blocked
        : ranked;
    for (const value of values) target.push(CANONICAL_EFFECTS[value] ?? value);

    const readableValues = chosenSpecificValues(
      question.id,
      answer?.selectedOptionIds ?? [],
      answer?.selectedFollowUpIds ?? [],
    );
    for (const value of readableValues) {
      const canonical = CANONICAL_EFFECTS[value] ?? value;
      const label = cleanLabel(labelForOptionId(value)).toLowerCase();
      if (question.effect === 'block') {
        if (value === 'privacy_fit:flexible_privacy') {
          optionalPreferences.push(
            'The user is flexible about privacy when a task naturally fits.',
          );
        } else {
          hardLimits.push(readableLimit(canonical, value));
        }
      } else if (NEGATIVE_PREFERENCE_SENTENCES[value]) {
        hardLimits.push(NEGATIVE_PREFERENCE_SENTENCES[value]);
      } else if (BACKGROUND_QUESTION_IDS.has(question.id)) {
        const meaning =
          question.id === 'usual_setting'
            ? `The user is often in ${label} during the day.`
            : question.id === 'daily_role'
              ? `The user's daily life includes ${label}.`
              : `The user's routine is described as ${label}.`;
        backgroundContext.push(meaning);
        selectedContext.push({id: canonical, meaning});
      } else {
        const meaning = readablePreference(canonical, value);
        optionalPreferences.push(meaning);
        if (question.id !== 'task_length') {
          selectedPositivePreferences.push({id: canonical, meaning});
        }
      }
    }
    if (answer?.otherText?.trim()) {
      const other = cleanLabel(answer.otherText).slice(0, 80);
      if (question.effect === 'block') {
        hardLimits.push(`Do not suggest ${other.toLowerCase()}.`);
      } else if (BACKGROUND_QUESTION_IDS.has(question.id)) {
        const meaning = `The user added this background context: ${other}.`;
        backgroundContext.push(meaning);
        selectedContext.push({id: `${question.id}:other`, meaning});
      } else {
        const meaning = `The user added this optional preference: ${other}.`;
        optionalPreferences.push(meaning);
        if (question.id !== 'task_length') {
          selectedPositivePreferences.push({id: `${question.id}:other`, meaning});
        }
      }
    }
  }

  const writingAnswer = flattenedAnswers.writing_fit ?? [];
  const noWriting =
    writingAnswer.includes('writing_fit:no_writing') ||
    blocked.includes('writing_all');
  const noSpiritual = (flattenedAnswers.spiritual_fit ?? []).includes(
    'spiritual_fit:no_spiritual',
  );
  const noEntertainment = (flattenedAnswers.entertainment_fit ?? []).includes(
    'entertainment_fit:no_entertainment',
  );
  if (noWriting) blocked.push('writing_all');
  if (noSpiritual) blocked.push('spiritual_all');
  if (noEntertainment) blocked.push('entertainment_none');

  let preferredWritingSurface: SableProfile['preferredWritingSurface'] =
    'none';
  if (!noWriting) {
    if (writingAnswer.includes('writing_fit:typing_only'))
      preferredWritingSurface = 'typing';
    else if (writingAnswer.includes('writing_fit:handwriting_only'))
      preferredWritingSurface = 'paper';
    else if (writingAnswer.includes('writing_fit:either'))
      preferredWritingSurface = 'either';
    else if (writingAnswer.some(id => WRITING_TYPES[id]))
      preferredWritingSurface = 'either';
  }
  const personalWritingAuthorizationIds = noWriting
    ? []
    : uniqueSorted(
        writingAnswer.flatMap(value =>
          WRITING_TYPES[value] ? [WRITING_TYPES[value]] : [],
        ),
      );
  const durationId = flattenedAnswers.task_length?.[0];
  const preferredDuration =
    (durationId && DURATIONS[durationId]) || DURATIONS['task_length:flexible'];

  const authorizedMechanismIds = uniqueSorted(authorized).filter(value => {
    if (noSpiritual && value.startsWith('spiritual_')) return false;
    if (noEntertainment && /^(music_|gaming_)/.test(value)) return false;
    if (authorizationIsBlocked(value, blocked)) return false;
    return true;
  });
  const usablePositivePreferences = [...new Map(
    selectedPositivePreferences
      .filter(item => !authorizationIsBlocked(item.id, blocked))
      .filter(item => !(noSpiritual && item.id.startsWith('spiritual_')))
      .filter(item => !(noEntertainment && /^(music_|gaming_)/.test(item.id)))
      .map(item => [item.id, item]),
  ).values()].sort((left, right) => left.id.localeCompare(right.id));
  const uniqueContext = [...new Map(
    selectedContext.map(item => [item.id, item]),
  ).values()].sort((left, right) => left.id.localeCompare(right.id));

  return {
    version: 2,
    completedAt: source.completedAt,
    updatedAt: source.updatedAt,
    answers: flattenedAnswers,
    backgroundContext: uniqueSorted(backgroundContext),
    optionalPreferences: uniqueSorted(optionalPreferences),
    hardLimits: uniqueSorted(hardLimits),
    selectedPositivePreferences: usablePositivePreferences,
    selectedContext: uniqueContext,
    selectedExclusionIds: uniqueSorted(blocked),
    authorizedMechanismIds,
    blockedIds: uniqueSorted(blocked),
    rankingPreferenceIds: uniqueSorted(ranked),
    personalWritingAuthorizationIds,
    personalWritingBlocked: noWriting,
    responsibilityWritingAllowed: true,
    preferredWritingSurface,
    preferredDuration,
  };
}
