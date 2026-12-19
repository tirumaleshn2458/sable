export type QuestionEffect = 'authorize' | 'block' | 'rank';
export type QuestionMode = 'single' | 'multi';

export type QuestionnaireFollowUp = {
  id: string;
  label: string;
  emoji?: string;
  optionIds: string[];
};

export type QuestionnaireOption = {
  id: string;
  label: string;
  emoji?: string;
  followUp?: QuestionnaireFollowUp;
  allowsOtherText?: boolean;
};

export type QuestionnaireQuestion = {
  id: string;
  label: string;
  emoji?: string;
  helperText?: string;
  mode: QuestionMode;
  effect: QuestionEffect;
  options: QuestionnaireOption[];
  progressPosition: number;
  required: boolean;
  validate: (answer: QuestionnaireAnswer) => string | null;
};

export type QuestionnaireAnswer = {
  selectedOptionIds: string[];
  selectedFollowUpIds: string[];
  otherText?: string;
};

export type QuestionnaireProfile = {
  version: number;
  currentQuestionIndex: number;
  completedAt: string | null;
  updatedAt: string;
  answers: Record<string, QuestionnaireAnswer>;
};

export type SelectedVariable = {
  id: string;
  meaning: string;
};

export type SableProfile = {
  version: number;
  completedAt: string | null;
  updatedAt: string;
  answers: Record<string, string[]>;
  backgroundContext: string[];
  optionalPreferences: string[];
  hardLimits: string[];
  selectedPositivePreferences?: SelectedVariable[];
  selectedContext?: SelectedVariable[];
  selectedExclusionIds?: string[];
  authorizedMechanismIds: string[];
  blockedIds: string[];
  rankingPreferenceIds: string[];
  personalWritingAuthorizationIds: string[];
  personalWritingBlocked: boolean;
  responsibilityWritingAllowed: boolean;
  preferredWritingSurface: 'paper' | 'typing' | 'either' | 'none';
  preferredDuration: {
    minimumSeconds: number;
    maximumSeconds: number;
  };
};

export const EMPTY_QUESTIONNAIRE_PROFILE = (): QuestionnaireProfile => ({
  version: 1,
  currentQuestionIndex: 0,
  completedAt: null,
  updatedAt: new Date().toISOString(),
  answers: {},
});
