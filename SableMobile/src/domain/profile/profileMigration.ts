import {QuestionnaireProfile} from '../questionnaire/questionnaire.types';
import {
  BoredomPatternId,
  BuildingDetailId,
  DailyLifeId,
  EMPTY_PREFERENCE_PROFILE,
  ExerciseDetailId,
  GamingDetailId,
  HobbyId,
  MovementComfortId,
  MusicDetailId,
  NaturalTaskStyleId,
  PreferenceProfile,
  PrivacyLimitId,
  QUESTIONNAIRE_VERSION,
  SocialSettingId,
  SpiritualActivityId,
  SportsDetailId,
  StudyLifeId,
} from './preferenceProfile.types';
import {optionIdsFor} from './questionnaireV2Config';
import {pruneProfile} from './questionnaireV2Selection';

/**
 * Migration and validation for the v2 preference profile.
 *
 * Only values that map exactly are carried over from the v1 questionnaire.
 * Anything ambiguous is left unset rather than guessed, and a profile that
 * cannot be trusted resolves to null so callers fall back to showing
 * everything instead of showing an empty list.
 */

const DAILY_LIFE: Record<string, DailyLifeId> = {
  'daily_role:full_time': 'full_time_work',
  'daily_role:part_time': 'part_time_work',
  'daily_role:studying': 'study',
  'daily_role:job_seeking': 'job_search',
  'daily_role:freelance': 'freelance',
  'daily_role:caregiving': 'caregiving',
  'daily_role:other': 'other',
};

const STUDY_LIFE: Record<string, StudyLifeId> = {
  'daily_role:studying:school': 'school',
  'daily_role:studying:college': 'college_or_university',
  'daily_role:studying:online_study': 'online_study',
  'daily_role:studying:research': 'research',
};

const HOBBIES: Record<string, HobbyId> = {
  'natural_activities:walking': 'walking',
  'natural_activities:exercise': 'exercise',
  'natural_activities:music': 'music',
  'natural_activities:reading': 'reading',
  'natural_activities:gaming': 'gaming',
  'natural_activities:cooking': 'cooking',
  'natural_activities:coding': 'coding',
  'natural_activities:drawing': 'drawing',
  'natural_activities:photography': 'photography',
  'natural_activities:sports': 'sports',
  'natural_activities:outdoors': 'outdoors',
  'natural_activities:socializing': 'socializing',
  'natural_activities:pets': 'pets',
  'natural_activities:building': 'building',
  'natural_activities:other': 'other',
};

const EXERCISE_DETAILS: Record<string, ExerciseDetailId> = {
  'natural_activities:exercise:gym_workout': 'gym',
  'natural_activities:exercise:home_workout': 'home_workout',
  'natural_activities:exercise:running': 'running',
  'natural_activities:exercise:stretching': 'stretching',
};

const MUSIC_DETAILS: Record<string, MusicDetailId> = {
  'natural_activities:music:familiar_music': 'familiar_songs',
  'natural_activities:music:playlists': 'playlists',
  'natural_activities:music:singing': 'singing',
  'natural_activities:music:instruments': 'playing_instrument',
  'entertainment_fit:music:familiar_songs': 'familiar_songs',
  'entertainment_fit:music:playlists': 'playlists',
};

const GAMING_DETAILS: Record<string, GamingDetailId> = {
  'natural_activities:gaming:mobile': 'mobile_games',
  'natural_activities:gaming:console': 'console_games',
  'natural_activities:gaming:pc': 'pc_games',
  'natural_activities:gaming:puzzles': 'puzzle_games',
  'entertainment_fit:gaming:mobile': 'mobile_games',
  'entertainment_fit:gaming:console': 'console_games',
  'entertainment_fit:gaming:pc': 'pc_games',
  'entertainment_fit:gaming:puzzle_games': 'puzzle_games',
};

const SPORTS_DETAILS: Record<string, SportsDetailId> = {
  'natural_activities:sports:playing': 'playing',
  'natural_activities:sports:watching': 'watching',
  'natural_activities:sports:training': 'training',
};

const BUILDING_DETAILS: Record<string, BuildingDetailId> = {
  'natural_activities:building:crafts': 'crafts',
  'natural_activities:building:repairing': 'repairing_things',
  'natural_activities:building:models': 'models',
  'natural_activities:building:hands_on_projects': 'small_projects',
};

const MOVEMENT: Record<string, MovementComfortId> = {
  'movement_fit:seated_actions': 'sitting',
  'movement_fit:standing': 'standing',
  'movement_fit:stretching': 'stretching',
};

const TASK_STYLES: Record<string, NaturalTaskStyleId> = {
  'task_style:writing': 'writing',
  'task_style:organizing': 'organizing',
  'task_style:problem_solving': 'problem_solving',
  'task_style:spiritual': 'spiritual_activities',
  'natural_activities:prayer': 'spiritual_activities',
};

const SPIRITUAL: Record<string, SpiritualActivityId> = {
  'spiritual_fit:prayer': 'prayer',
  'spiritual_fit:sacred_reading': 'sacred_reading',
  'spiritual_fit:spiritual_audio': 'spiritual_audio',
  'spiritual_fit:worship': 'worship',
  'natural_activities:prayer:silent_prayer': 'prayer',
  'natural_activities:prayer:spoken_prayer': 'prayer',
  'natural_activities:prayer:sacred_reading': 'sacred_reading',
};

const PRIVACY: Record<string, PrivacyLimitId> = {
  'privacy_fit:no_calls': 'no_calls',
  'privacy_fit:no_messages': 'no_messages',
  'privacy_fit:fully_private': 'keep_tasks_private',
  'privacy_fit:discreet_only': 'keep_tasks_private',
  'hard_limits:calls': 'no_calls',
  'hard_limits:messages': 'no_messages',
};

const SOCIAL: Record<string, SocialSettingId> = {
  'social_fit:no_people': 'no_contact',
  'social_fit:normal_talk': 'meetups',
  'social_fit:shared_activity': 'meetups',
  'social_fit:public_presence': 'public_presence',
  'social_fit:other': 'other',
};

const BOREDOM: Record<string, BoredomPatternId> = {
  'engagement_limits:repetition': 'repeated_tasks',
  'engagement_limits:slow_progress': 'slow_tasks',
  'engagement_limits:too_easy': 'too_easy',
  'engagement_limits:too_difficult': 'too_difficult',
  'engagement_limits:feels_pointless': 'pointless_tasks',
  'engagement_limits:no_clear_result': 'pointless_tasks',
  'hard_limits:waiting': 'idle_waiting',
};

const unique = <T,>(values: T[]) => [...new Set(values)];

const mapAll = <T,>(ids: string[], table: Record<string, T>): T[] =>
  unique(ids.flatMap(id => (table[id] ? [table[id]] : [])));

const allSelectedIds = (source: QuestionnaireProfile): string[] =>
  Object.values(source.answers ?? {}).flatMap(answer => [
    ...(answer?.selectedOptionIds ?? []),
    ...(answer?.selectedFollowUpIds ?? []),
  ]);

/**
 * Builds a v2 profile from a v1 questionnaire. Users are never forced to retake
 * the questionnaire: whatever mapped cleanly is kept and the rest stays blank.
 */
export function migrateQuestionnaireProfileToV2(
  source: QuestionnaireProfile | undefined,
  now: Date = new Date(),
): PreferenceProfile {
  const base = EMPTY_PREFERENCE_PROFILE(now);
  if (!source?.answers) return base;
  const ids = allSelectedIds(source);
  const noSpiritual = ids.includes('spiritual_fit:no_spiritual');

  const taskStyles = mapAll(ids, TASK_STYLES).filter(
    style => !(noSpiritual && style === 'spiritual_activities'),
  );

  return pruneProfile({
    ...base,
    dailyLife: mapAll(ids, DAILY_LIFE),
    studyLife: mapAll(ids, STUDY_LIFE)[0] ?? null,
    hobbies: mapAll(ids, HOBBIES),
    hobbyDetails: {
      exercise: mapAll(ids, EXERCISE_DETAILS),
      music: mapAll(ids, MUSIC_DETAILS),
      gaming: mapAll(ids, GAMING_DETAILS),
      sports: mapAll(ids, SPORTS_DETAILS),
      building: mapAll(ids, BUILDING_DETAILS),
    },
    boredomPatterns: mapAll(ids, BOREDOM),
    movementComfort: mapAll(ids, MOVEMENT),
    naturalTaskStyles: taskStyles,
    spiritualActivities: noSpiritual ? [] : mapAll(ids, SPIRITUAL),
    privacyLimits: mapAll(ids, PRIVACY),
    socialSettings: mapAll(ids, SOCIAL),
    completedAt: source.completedAt ?? null,
    updatedAt: now.toISOString(),
  });
}

const knownIds = (questionId: Parameters<typeof optionIdsFor>[0]) =>
  new Set(optionIdsFor(questionId));

const keepKnown = <T extends string>(
  value: unknown,
  questionId: Parameters<typeof optionIdsFor>[0],
): T[] => {
  if (!Array.isArray(value)) return [];
  const allowed = knownIds(questionId);
  return unique(
    value.filter(
      (item): item is T => typeof item === 'string' && allowed.has(item),
    ),
  );
};

const keepKnownSingle = <T extends string>(
  value: unknown,
  questionId: Parameters<typeof optionIdsFor>[0],
): T | null =>
  typeof value === 'string' && knownIds(questionId).has(value)
    ? (value as T)
    : null;

const customText = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, 80) : undefined;

/**
 * Returns a profile safe to resolve options from, or null when the stored value
 * is missing, the wrong version, or structurally unusable. Callers treat null
 * as "no profile" and show every option.
 */
export function sanitizePreferenceProfile(
  value: unknown,
): PreferenceProfile | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Partial<PreferenceProfile> & Record<string, unknown>;
  if (raw.questionnaireVersion !== QUESTIONNAIRE_VERSION) return null;

  const details = (
    raw.hobbyDetails && typeof raw.hobbyDetails === 'object'
      ? raw.hobbyDetails
      : {}
  ) as Record<string, unknown>;
  const custom = (
    raw.customValues && typeof raw.customValues === 'object'
      ? raw.customValues
      : {}
  ) as Record<string, unknown>;

  return pruneProfile({
    dailyLife: keepKnown<DailyLifeId>(raw.dailyLife, 'daily_life'),
    studyLife: keepKnownSingle<StudyLifeId>(raw.studyLife, 'study_life'),
    hobbies: keepKnown<HobbyId>(raw.hobbies, 'hobbies'),
    hobbyDetails: {
      exercise: keepKnown<ExerciseDetailId>(
        details.exercise,
        'exercise_preferences',
      ),
      music: keepKnown<MusicDetailId>(details.music, 'music_preferences'),
      gaming: keepKnown<GamingDetailId>(details.gaming, 'gaming_preferences'),
      sports: keepKnown<SportsDetailId>(details.sports, 'sports_preferences'),
      building: keepKnown<BuildingDetailId>(
        details.building,
        'building_preferences',
      ),
    },
    boredomPatterns: keepKnown<BoredomPatternId>(
      raw.boredomPatterns,
      'boredom_patterns',
    ),
    movementComfort: keepKnown<MovementComfortId>(
      raw.movementComfort,
      'movement_comfort',
    ),
    naturalTaskStyles: keepKnown<NaturalTaskStyleId>(
      raw.naturalTaskStyles,
      'natural_task_styles',
    ),
    spiritualActivities: keepKnown<SpiritualActivityId>(
      raw.spiritualActivities,
      'spiritual_activities',
    ),
    privacyLimits: keepKnown<PrivacyLimitId>(raw.privacyLimits, 'privacy_limits'),
    socialSettings: keepKnown<SocialSettingId>(
      raw.socialSettings,
      'social_settings',
    ),
    customValues: {
      dailyLifeOther: customText(custom.dailyLifeOther),
      studyLifeOther: customText(custom.studyLifeOther),
      hobbyOther: customText(custom.hobbyOther),
      spiritualOther: customText(custom.spiritualOther),
      socialOther: customText(custom.socialOther),
    },
    questionnaireVersion: QUESTIONNAIRE_VERSION,
    updatedAt:
      typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    completedAt: typeof raw.completedAt === 'string' ? raw.completedAt : null,
    skippedSections: Array.isArray(raw.skippedSections)
      ? raw.skippedSections.filter(
          (item): item is string => typeof item === 'string',
        )
      : [],
  });
}
