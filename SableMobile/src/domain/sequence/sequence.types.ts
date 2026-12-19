import {SableProfile} from '../questionnaire/questionnaire.types';
import {PlanSlotId} from '../plan/plan.types';
import {PlanGenerationRequest} from '../plan/generationRequest';

export type SequenceStage = 'reset' | 'shift' | 'forward';

/** Stage kept for the catalog pipeline; slot is the connected plan contract. */
export const SLOT_FOR_STAGE: Record<SequenceStage, PlanSlotId> = {
  reset: 'settle_now',
  shift: 'redirect_attention',
  forward: 'return_to_life',
};

export const STAGE_FOR_SLOT: Record<PlanSlotId, SequenceStage> = {
  settle_now: 'reset',
  redirect_attention: 'shift',
  return_to_life: 'forward',
};
export type Privacy = 'private' | 'public';
export type TransportState = 'none' | 'waiting' | 'moving' | 'stopped';
export type SafetyLevel = 'clear' | 'concern' | 'urgent';
export type SafetyReason =
  | 'possible_current_self_harm'
  | 'possible_current_suicide_intent'
  | 'possible_active_attempt'
  | 'possible_overdose'
  | 'possible_medical_emergency'
  | 'possible_immediate_violence'
  | 'possible_abuse_happening_now'
  | 'currently_driving'
  | 'unknown_immediate_danger';
export type SafetyAssessment = {
  level: SafetyLevel;
  reason: SafetyReason | null;
};
export type GenerationSource = 'direct_openai' | 'mock' | 'offline';
export type SavedGenerationSource =
  | GenerationSource
  | 'direct_gpt'
  | 'offline_catalog';
export type ResponsibilityType =
  | 'work'
  | 'study'
  | 'shopping'
  | 'exercise'
  | 'travel'
  | 'household_task'
  | 'personal_task'
  | 'other_responsibility';

export type RecentTask = {
  instruction: string;
  mechanism?: string;
  taskFamily?: string;
};

export type TaskHistory = {
  recentTasks: RecentTask[];
  recentActionIds: string[];
  recentMechanismIds: string[];
  recentTaskFamilyIds: string[];
  recentSequenceSignatures: string[];
  dislikedActionIds: string[];
};

export const EMPTY_TASK_HISTORY: TaskHistory = {
  recentTasks: [],
  recentActionIds: [],
  recentMechanismIds: [],
  recentTaskFamilyIds: [],
  recentSequenceSignatures: [],
  dislikedActionIds: [],
};

export type WritingMetadata = {
  mode:
    | 'none'
    | 'paper_optional_digital'
    | 'digital_only'
    | 'handwriting_only'
    | 'external';
  typeId: string | null;
  scope: 'none' | 'personal' | 'responsibility';
  purpose:
    | 'none'
    | 'practical'
    | 'academic'
    | 'creative'
    | 'reflection'
    | 'unsent_message';
  inputConfigId: string | null;
};

export type RenderedTask = {
  actionId: string;
  stage: SequenceStage;
  /** Connected plan slot. Present from questionnaire v2 onward. */
  slot?: PlanSlotId;
  instruction: string;
  title?: string;
  doneWhen: string;
  /** Present only when reading a catalog-era saved plan. */
  mechanismId?: string;
  taskFamilyId: string;
  estimatedDurationSeconds: number;
  matchedPreferenceIds: string[];
  matchedContextIds?: string[];
  avoidedPreferenceIds?: string[];
  supportsNextResponsibility?: boolean;
  writing: WritingMetadata;
  observableCompletion: true;
  taskStatus?: 'pending' | 'completed' | 'rejected';
  generatedAt?: string | null;
  completedAt?: string | null;
  rejectedAt?: string | null;
  taskOrder?: number | null;
  replacementForActionId?: string | null;
};

export type CurrentContext = {
  locationId: string | null;
  customLocationLabel?: string;
  socialSettingId: string | null;
  privacy: Privacy | null;
  transportState: TransportState;
  followUpContext?: string | null;
  responsibilitySelectionId?: string | null;
  nextResponsibility?: {
    type: ResponsibilityType;
    description: string | null;
  };
  confirmedAffordanceIds: string[];
  runtimeFactIds: string[];
};

export type GenerateSequenceRequest = {
  clientRequestId: string;
  crisisTypeId: string;
  painText: string;
  locationId: string | null;
  customLocationLabel?: string;
  socialSettingId: string | null;
  privacy: Privacy | null;
  transportState: TransportState;
  followUpContext?: string | null;
  responsibilitySelectionId?: string | null;
  nextResponsibility?: {
    type: ResponsibilityType;
    description: string | null;
  };
  confirmedAffordanceIds: string[];
  runtimeFactIds: string[];
  /** Questionnaire v2 connection engine output. IDs only, never raw text. */
  resolvedContext?: PlanGenerationRequest['resolved_context'];
  compiledProfile: {
    version: number;
    backgroundContext: string[];
    optionalPreferences: string[];
    hardLimits: string[];
    selectedPositivePreferences: Array<{id: string; meaning: string}>;
    selectedContext: Array<{id: string; meaning: string}>;
    selectedExclusionIds: string[];
    personalWritingAuthorizationIds: string[];
    personalWritingBlocked: boolean;
    responsibilityWritingAllowed: boolean;
    preferredWritingSurface: SableProfile['preferredWritingSurface'];
    preferredDuration: SableProfile['preferredDuration'];
  };
  boundedHistory: TaskHistory;
};

export type GenerateSequenceResponse =
  | {
      status: 'tasks';
      safety: SafetyAssessment;
      sessionId: string;
      sequenceId: string;
      sequenceSignature: string;
      positiveLine: string;
      positiveLineSource: 'model' | 'fallback';
      positiveLineGeneratedAt: string;
      modelVersion: string;
      tasks: RenderedTask[];
      regenerationToken?: string;
      generationSource: GenerationSource;
      promptVersion: string;
      generatedAt: string;
      originalInput?: string | null;
      selectedMoment?: string | null;
      additionalContext?: Record<string, unknown>;
      note?: string | null;
      planStatus?: PlanStatus;
      expiresAt?: string | null;
      firstOpenedAt?: string | null;
      lastOpenedAt?: string | null;
    }
  | {status: 'safety_hold'; safety: SafetyAssessment; reasonCode: string}
  | {
      status: 'failure';
      safety: SafetyAssessment;
      reasonCode: string;
      message: string;
    };

export type SavedSequence = {
  version: 1;
  activityPlanId?: string;
  sessionId: string;
  sequenceId: string;
  sequenceSignature: string;
  positiveLine: string;
  positiveLineSource: 'model' | 'fallback';
  positiveLineGeneratedAt: string;
  modelVersion: string;
  regenerationToken?: string;
  generationSource?: SavedGenerationSource;
  promptVersion?: string;
  generatedAt?: string;
  originalInput: string;
  selectedMoment: string;
  additionalContext: Record<string, unknown>;
  note?: string | null;
  planStatus: PlanStatus;
  expiresAt?: string | null;
  firstOpenedAt?: string | null;
  lastOpenedAt?: string | null;
  uiState?: {
    inputExpanded?: boolean;
    scrollOffset?: number;
  };
  savedAt: string;
  updatedAt: string;
  tasks: Array<RenderedTask & {completed: boolean; completedAt: string | null}>;
};

export type PlanStatus =
  | 'generated'
  | 'active'
  | 'saved'
  | 'closed'
  | 'superseded'
  | 'expired';

export type PreferenceEffectiveness = {
  preferenceId: string;
  meaning: string;
  suggestedCount: number;
  completedCount: number;
  rejectedCount: number;
};

export type TaskFeedbackReason =
  | 'unavailable'
  | 'too_awkward'
  | 'too_repetitive'
  | 'too_difficult'
  | 'not_useful'
  | 'other';
