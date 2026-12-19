/**
 * Questionnaire v2 preference profile.
 *
 * Every value stored here is a stable snake_case ID. Display strings and emojis
 * live in the questionnaire config and never reach storage, the model payload,
 * or analytics.
 */

export const QUESTIONNAIRE_VERSION = 'v2' as const;

export type DailyLifeId =
  | 'full_time_work'
  | 'part_time_work'
  | 'study'
  | 'job_search'
  | 'freelance'
  | 'caregiving'
  | 'other';

export type StudyLifeId =
  | 'school'
  | 'college_or_university'
  | 'online_study'
  | 'research'
  | 'other';

export type HobbyId =
  | 'walking'
  | 'exercise'
  | 'music'
  | 'reading'
  | 'gaming'
  | 'cooking'
  | 'coding'
  | 'drawing'
  | 'photography'
  | 'sports'
  | 'movies'
  | 'outdoors'
  | 'socializing'
  | 'pets'
  | 'building'
  | 'other';

export type ExerciseDetailId = 'gym' | 'home_workout' | 'running' | 'stretching';
export type MusicDetailId =
  | 'familiar_songs'
  | 'playlists'
  | 'singing'
  | 'playing_instrument';
export type GamingDetailId =
  | 'mobile_games'
  | 'console_games'
  | 'pc_games'
  | 'puzzle_games';
export type SportsDetailId = 'playing' | 'watching' | 'training';
export type BuildingDetailId =
  | 'crafts'
  | 'repairing_things'
  | 'models'
  | 'small_projects';

export type BoredomPatternId =
  | 'repeated_tasks'
  | 'idle_waiting'
  | 'passive_tasks'
  | 'slow_tasks'
  | 'too_easy'
  | 'too_difficult'
  | 'pointless_tasks'
  | 'no_choice';

export type MovementComfortId =
  | 'sitting'
  | 'standing'
  | 'stretching'
  | 'no_movement';

export type NaturalTaskStyleId =
  | 'writing'
  | 'organizing'
  | 'problem_solving'
  | 'quick_movement'
  | 'self_care'
  | 'cleaning'
  | 'planning'
  | 'breathing'
  | 'spiritual_activities';

export type SpiritualActivityId =
  | 'prayer'
  | 'sacred_reading'
  | 'spiritual_audio'
  | 'worship'
  | 'sacred_places'
  | 'other';

export type PrivacyLimitId = 'no_calls' | 'no_messages' | 'keep_tasks_private';

export type SocialSettingId =
  | 'no_contact'
  | 'meetups'
  | 'parties'
  | 'public_presence'
  | 'other';

export type HobbyDetails = {
  exercise?: ExerciseDetailId[];
  music?: MusicDetailId[];
  gaming?: GamingDetailId[];
  sports?: SportsDetailId[];
  building?: BuildingDetailId[];
};

/** Free text the user typed for an "Other" option. Treated as sensitive. */
export type ProfileCustomValues = {
  dailyLifeOther?: string;
  studyLifeOther?: string;
  hobbyOther?: string;
  spiritualOther?: string;
  socialOther?: string;
};

export type PreferenceProfile = {
  dailyLife: DailyLifeId[];
  studyLife?: StudyLifeId | null;

  hobbies: HobbyId[];
  hobbyDetails: HobbyDetails;

  boredomPatterns: BoredomPatternId[];
  movementComfort: MovementComfortId[];
  naturalTaskStyles: NaturalTaskStyleId[];
  spiritualActivities?: SpiritualActivityId[];

  privacyLimits: PrivacyLimitId[];
  socialSettings: SocialSettingId[];

  customValues?: ProfileCustomValues;

  questionnaireVersion: typeof QUESTIONNAIRE_VERSION;
  updatedAt: string;
  /** Null until the user reaches the end of the flow. Skipping leaves it null. */
  completedAt?: string | null;
  /** Section IDs the user explicitly skipped, so the summary can stay quiet. */
  skippedSections?: string[];
};

export const EMPTY_PREFERENCE_PROFILE = (
  now: Date = new Date(),
): PreferenceProfile => ({
  dailyLife: [],
  studyLife: null,
  hobbies: [],
  hobbyDetails: {},
  boredomPatterns: [],
  movementComfort: [],
  naturalTaskStyles: [],
  spiritualActivities: [],
  privacyLimits: [],
  socialSettings: [],
  customValues: {},
  questionnaireVersion: QUESTIONNAIRE_VERSION,
  updatedAt: now.toISOString(),
  completedAt: null,
  skippedSections: [],
});

/** Daily-life values the product treats as work-based for context resolution. */
export const WORK_BASED_DAILY_LIFE_IDS: DailyLifeId[] = [
  'full_time_work',
  'part_time_work',
  'freelance',
];

/**
 * Caregiving is intentionally absent above: the profile model has no field that
 * explicitly marks caregiving as work-based, and the spec only allows it when
 * such a marker exists. Job search counts only for the next responsibility.
 */
export const WORK_RESPONSIBILITY_DAILY_LIFE_IDS: DailyLifeId[] = [
  ...WORK_BASED_DAILY_LIFE_IDS,
  'job_search',
];

/** Study values that place the user on a physical campus with classmates. */
export const CAMPUS_STUDY_LIFE_IDS: StudyLifeId[] = [
  'school',
  'college_or_university',
];
