import {
  BoredomPatternId,
  BuildingDetailId,
  DailyLifeId,
  ExerciseDetailId,
  GamingDetailId,
  HobbyId,
  MovementComfortId,
  MusicDetailId,
  NaturalTaskStyleId,
  PreferenceProfile,
  PrivacyLimitId,
  ProfileCustomValues,
  SocialSettingId,
  SpiritualActivityId,
  SportsDetailId,
  StudyLifeId,
} from './preferenceProfile.types';

/**
 * Display layer for questionnaire v2.
 *
 * Emojis and labels live here only. Nothing in this file is ever stored,
 * sent to the model, or written to analytics: callers persist option IDs and
 * look labels up for rendering.
 */

export type V2QuestionId =
  | 'daily_life'
  | 'study_life'
  | 'hobbies'
  | 'exercise_preferences'
  | 'music_preferences'
  | 'gaming_preferences'
  | 'sports_preferences'
  | 'building_preferences'
  | 'boredom_patterns'
  | 'movement_comfort'
  | 'natural_task_styles'
  | 'spiritual_activities'
  | 'privacy_limits'
  | 'social_settings';

export type V2SectionId =
  | 'daily_life'
  | 'hobbies'
  | 'boredom'
  | 'movement'
  | 'task_styles'
  | 'privacy'
  | 'social';

export type V2Option = {
  id: string;
  label: string;
  emoji: string;
  /** Opens a short free-text field. Text stays local and out of analytics. */
  allowsOtherText?: boolean;
  /** Selecting this clears every other option in the same question. */
  exclusive?: boolean;
};

export type V2Question = {
  id: V2QuestionId;
  sectionId: V2SectionId;
  title: string;
  emoji: string;
  mode: 'single' | 'multi';
  helperText?: string;
  options: V2Option[];
  customValueKey?: keyof ProfileCustomValues;
  /** Follow-ups render only when their parent selection is present. */
  visibleWhen?: (profile: PreferenceProfile) => boolean;
  read: (profile: PreferenceProfile) => string[];
  write: (profile: PreferenceProfile, selected: string[]) => PreferenceProfile;
};

export type V2Section = {
  id: V2SectionId;
  title: string;
  emoji: string;
};

export const QUESTIONNAIRE_V2_SECTIONS: V2Section[] = [
  {id: 'daily_life', title: 'Daily life', emoji: '💼'},
  {id: 'hobbies', title: 'What you enjoy', emoji: '🎨'},
  {id: 'boredom', title: 'What bores you', emoji: '🥱'},
  {id: 'movement', title: 'Movement', emoji: '🧍'},
  {id: 'task_styles', title: 'Natural tasks', emoji: '✨'},
  {id: 'privacy', title: 'Privacy limits', emoji: '🔒'},
  {id: 'social', title: 'Social settings', emoji: '👥'},
];

const option = (
  id: string,
  emoji: string,
  label: string,
  extra: Partial<V2Option> = {},
): V2Option => ({id, emoji, label, ...extra});

const detailWriter =
  <Key extends keyof PreferenceProfile['hobbyDetails']>(key: Key) =>
  (profile: PreferenceProfile, selected: string[]): PreferenceProfile => ({
    ...profile,
    hobbyDetails: {
      ...profile.hobbyDetails,
      [key]: selected as PreferenceProfile['hobbyDetails'][Key],
    },
  });

const hasHobby = (profile: PreferenceProfile, hobby: HobbyId) =>
  profile.hobbies.includes(hobby);

export const QUESTIONNAIRE_V2_QUESTIONS: V2Question[] = [
  {
    id: 'daily_life',
    sectionId: 'daily_life',
    title: 'What best describes your daily life?',
    emoji: '💼',
    mode: 'multi',
    helperText: 'Choose everything that applies.',
    customValueKey: 'dailyLifeOther',
    options: [
      option('full_time_work', '💼', 'Full-time work'),
      option('part_time_work', '🕒', 'Part-time work'),
      option('study', '🎓', 'Study'),
      option('job_search', '🔎', 'Job search'),
      option('freelance', '💻', 'Freelance'),
      option('caregiving', '🤲', 'Caregiving'),
      option('other', '✍️', 'Other', {allowsOtherText: true}),
    ],
    read: profile => profile.dailyLife,
    write: (profile, selected) => ({
      ...profile,
      dailyLife: selected as DailyLifeId[],
    }),
  },
  {
    id: 'study_life',
    sectionId: 'daily_life',
    title: 'What best describes your study life?',
    emoji: '🎓',
    mode: 'single',
    customValueKey: 'studyLifeOther',
    options: [
      option('school', '🏫', 'School'),
      option('college_or_university', '🎓', 'College or university'),
      option('online_study', '💻', 'Online study'),
      option('research', '🔬', 'Research'),
      option('other', '✍️', 'Other', {allowsOtherText: true}),
    ],
    visibleWhen: profile => profile.dailyLife.includes('study'),
    read: profile => (profile.studyLife ? [profile.studyLife] : []),
    write: (profile, selected) => ({
      ...profile,
      studyLife: (selected[0] as StudyLifeId | undefined) ?? null,
    }),
  },
  {
    id: 'hobbies',
    sectionId: 'hobbies',
    title: 'What do you enjoy doing?',
    emoji: '🎨',
    mode: 'multi',
    customValueKey: 'hobbyOther',
    options: [
      option('walking', '🚶', 'Walking'),
      option('exercise', '🏋️', 'Exercise'),
      option('music', '🎵', 'Music'),
      option('reading', '📖', 'Reading'),
      option('gaming', '🎮', 'Gaming'),
      option('cooking', '🍳', 'Cooking'),
      option('coding', '💻', 'Coding'),
      option('drawing', '✏️', 'Drawing'),
      option('photography', '📷', 'Photography'),
      option('sports', '🏅', 'Sports'),
      option('movies', '🎬', 'Movies'),
      option('outdoors', '🌿', 'Outdoors'),
      option('socializing', '👥', 'Socializing'),
      option('pets', '🐾', 'Pets'),
      option('building', '🛠️', 'Building'),
      option('other', '✍️', 'Other', {allowsOtherText: true}),
    ],
    read: profile => profile.hobbies,
    write: (profile, selected) => ({
      ...profile,
      hobbies: selected as HobbyId[],
    }),
  },
  {
    id: 'exercise_preferences',
    sectionId: 'hobbies',
    title: 'What kind of exercise do you enjoy?',
    emoji: '🏋️',
    mode: 'multi',
    options: [
      option('gym', '🏋️', 'Gym'),
      option('home_workout', '🏠', 'Home workout'),
      option('running', '🏃', 'Running'),
      option('stretching', '🤸', 'Stretching'),
    ],
    visibleWhen: profile => hasHobby(profile, 'exercise'),
    read: profile => profile.hobbyDetails.exercise ?? [],
    write: detailWriter('exercise') as V2Question['write'],
  },
  {
    id: 'music_preferences',
    sectionId: 'hobbies',
    title: 'Which music-related activities fit you?',
    emoji: '🎵',
    mode: 'multi',
    options: [
      option('familiar_songs', '🎶', 'Familiar songs'),
      option('playlists', '🎧', 'Playlists'),
      option('singing', '🎤', 'Singing'),
      option('playing_instrument', '🎸', 'Playing an instrument'),
    ],
    visibleWhen: profile => hasHobby(profile, 'music'),
    read: profile => profile.hobbyDetails.music ?? [],
    write: detailWriter('music') as V2Question['write'],
  },
  {
    id: 'gaming_preferences',
    sectionId: 'hobbies',
    title: 'Which kinds of gaming fit you?',
    emoji: '🎮',
    mode: 'multi',
    options: [
      option('mobile_games', '📱', 'Mobile games'),
      option('console_games', '🎮', 'Console games'),
      option('pc_games', '🖥️', 'PC games'),
      option('puzzle_games', '🧩', 'Puzzle games'),
    ],
    visibleWhen: profile => hasHobby(profile, 'gaming'),
    read: profile => profile.hobbyDetails.gaming ?? [],
    write: detailWriter('gaming') as V2Question['write'],
  },
  {
    id: 'sports_preferences',
    sectionId: 'hobbies',
    title: 'How do you enjoy sports?',
    emoji: '🏅',
    mode: 'multi',
    options: [
      option('playing', '🏃', 'Playing'),
      option('watching', '👀', 'Watching'),
      option('training', '🎯', 'Training'),
    ],
    visibleWhen: profile => hasHobby(profile, 'sports'),
    read: profile => profile.hobbyDetails.sports ?? [],
    write: detailWriter('sports') as V2Question['write'],
  },
  {
    id: 'building_preferences',
    sectionId: 'hobbies',
    title: 'What kind of hands-on activity fits you?',
    emoji: '🛠️',
    mode: 'multi',
    options: [
      option('crafts', '🧵', 'Crafts'),
      option('repairing_things', '🔧', 'Repairing things'),
      option('models', '🧱', 'Models'),
      option('small_projects', '🪛', 'Small projects'),
    ],
    visibleWhen: profile => hasHobby(profile, 'building'),
    read: profile => profile.hobbyDetails.building ?? [],
    write: detailWriter('building') as V2Question['write'],
  },
  {
    id: 'boredom_patterns',
    sectionId: 'boredom',
    title: 'What makes you bored?',
    emoji: '🥱',
    mode: 'multi',
    helperText: 'Sable avoids what you select here.',
    options: [
      option('repeated_tasks', '🔁', 'Repeated tasks'),
      option('idle_waiting', '⏳', 'Idle waiting'),
      option('passive_tasks', '🪑', 'Passive tasks'),
      option('slow_tasks', '🐢', 'Slow tasks'),
      option('too_easy', '🫥', 'Too easy'),
      option('too_difficult', '🧱', 'Too difficult'),
      option('pointless_tasks', '❔', 'Pointless tasks'),
      option('no_choice', '🔒', 'No choice'),
    ],
    read: profile => profile.boredomPatterns,
    write: (profile, selected) => ({
      ...profile,
      boredomPatterns: selected as BoredomPatternId[],
    }),
  },
  {
    id: 'movement_comfort',
    sectionId: 'movement',
    title: 'What physical actions feel comfortable?',
    emoji: '🧍',
    mode: 'multi',
    options: [
      option('sitting', '🪑', 'Sitting'),
      option('standing', '🧍', 'Standing'),
      option('stretching', '🤸', 'Stretching'),
      option('no_movement', '⏸️', 'No movement', {exclusive: true}),
    ],
    read: profile => profile.movementComfort,
    write: (profile, selected) => ({
      ...profile,
      movementComfort: selected as MovementComfortId[],
    }),
  },
  {
    id: 'natural_task_styles',
    sectionId: 'task_styles',
    title: 'What kinds of tasks feel natural to you?',
    emoji: '✨',
    mode: 'multi',
    options: [
      option('writing', '✍️', 'Writing'),
      option('organizing', '🗂️', 'Organizing'),
      option('problem_solving', '🧩', 'Problem-solving'),
      option('quick_movement', '⚡', 'Quick movement'),
      option('self_care', '🧼', 'Self-care'),
      option('cleaning', '🧹', 'Cleaning'),
      option('planning', '📝', 'Planning'),
      option('breathing', '🌬️', 'Breathing'),
      option('spiritual_activities', '🕯️', 'Spiritual activities'),
    ],
    read: profile => profile.naturalTaskStyles,
    write: (profile, selected) => ({
      ...profile,
      naturalTaskStyles: selected as NaturalTaskStyleId[],
    }),
  },
  {
    id: 'spiritual_activities',
    sectionId: 'task_styles',
    title: 'Which spiritual activities fit you?',
    emoji: '🕯️',
    mode: 'multi',
    customValueKey: 'spiritualOther',
    options: [
      option('prayer', '🙏', 'Prayer'),
      option('sacred_reading', '📖', 'Holy books or sacred reading'),
      option('spiritual_audio', '🎧', 'Spiritual audio'),
      option('worship', '🛐', 'Worship'),
      option('sacred_places', '🕍', 'Sacred places'),
      option('other', '✍️', 'Other', {allowsOtherText: true}),
    ],
    visibleWhen: profile =>
      profile.naturalTaskStyles.includes('spiritual_activities'),
    read: profile => profile.spiritualActivities ?? [],
    write: (profile, selected) => ({
      ...profile,
      spiritualActivities: selected as SpiritualActivityId[],
    }),
  },
  {
    id: 'privacy_limits',
    sectionId: 'privacy',
    title: 'What privacy limits should Sable respect?',
    emoji: '🔒',
    mode: 'multi',
    helperText: 'These always override every other preference.',
    options: [
      option('no_calls', '📵', 'No calls'),
      option('no_messages', '💬', 'No messages'),
      option('keep_tasks_private', '🔒', 'Keep tasks private'),
    ],
    read: profile => profile.privacyLimits,
    write: (profile, selected) => ({
      ...profile,
      privacyLimits: selected as PrivacyLimitId[],
    }),
  },
  {
    id: 'social_settings',
    sectionId: 'social',
    title: 'What kind of social settings feel comfortable?',
    emoji: '👥',
    mode: 'multi',
    customValueKey: 'socialOther',
    options: [
      option('no_contact', '🚫', 'No contact', {exclusive: true}),
      option('meetups', '☕', 'Meetups'),
      option('parties', '🎉', 'Parties'),
      option('public_presence', '🏙️', 'Public presence'),
      option('other', '✍️', 'Other', {allowsOtherText: true}),
    ],
    read: profile => profile.socialSettings,
    write: (profile, selected) => ({
      ...profile,
      socialSettings: selected as SocialSettingId[],
    }),
  },
];

export const questionV2ById = (id: V2QuestionId) =>
  QUESTIONNAIRE_V2_QUESTIONS.find(item => item.id === id);

/** Questions the user should actually see for the profile they have so far. */
export const visibleQuestions = (profile: PreferenceProfile): V2Question[] =>
  QUESTIONNAIRE_V2_QUESTIONS.filter(
    question => !question.visibleWhen || question.visibleWhen(profile),
  );

export const optionLabel = (questionId: V2QuestionId, optionId: string) =>
  questionV2ById(questionId)?.options.find(item => item.id === optionId)?.label;

export const optionEmoji = (questionId: V2QuestionId, optionId: string) =>
  questionV2ById(questionId)?.options.find(item => item.id === optionId)?.emoji;

/** Every valid ID for a question, used by validation and migration guards. */
export const optionIdsFor = (questionId: V2QuestionId): string[] =>
  questionV2ById(questionId)?.options.map(item => item.id) ?? [];

export type ExerciseDetail = ExerciseDetailId;
export type MusicDetail = MusicDetailId;
export type GamingDetail = GamingDetailId;
export type SportsDetail = SportsDetailId;
export type BuildingDetail = BuildingDetailId;
