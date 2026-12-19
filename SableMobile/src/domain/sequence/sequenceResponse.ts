import {
  GenerateSequenceResponse,
  SavedSequence,
} from './sequence.types';

export type TasksSequenceResponse = Extract<
  GenerateSequenceResponse,
  {status: 'tasks'}
>;

export const newClientRequestId = () =>
  `sable-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;

export function savedSequenceFromResponse(
  response: TasksSequenceResponse,
  previous?: SavedSequence,
): SavedSequence {
  const now = new Date().toISOString();
  return {
    version: 1,
    activityPlanId: previous?.activityPlanId ?? response.sequenceId,
    sessionId: response.sessionId,
    sequenceId: response.sequenceId,
    sequenceSignature: response.sequenceSignature,
    positiveLine: response.positiveLine,
    positiveLineSource: response.positiveLineSource,
    positiveLineGeneratedAt: response.positiveLineGeneratedAt,
    modelVersion: response.modelVersion,
    regenerationToken: response.regenerationToken,
    generationSource: response.generationSource,
    promptVersion: response.promptVersion,
    generatedAt: response.generatedAt,
    originalInput: response.originalInput ?? previous?.originalInput ?? '',
    selectedMoment: response.selectedMoment ?? previous?.selectedMoment ?? 'other',
    additionalContext:
      response.additionalContext ?? previous?.additionalContext ?? {},
    note: response.note ?? null,
    planStatus: response.planStatus ?? previous?.planStatus ?? 'generated',
    expiresAt: response.expiresAt ?? null,
    firstOpenedAt: response.firstOpenedAt ?? null,
    lastOpenedAt: response.lastOpenedAt ?? null,
    uiState: previous?.uiState,
    savedAt: previous?.savedAt ?? response.generatedAt ?? now,
    updatedAt: now,
    tasks: response.tasks.map(task => ({
      ...task,
      completed: task.taskStatus === 'completed',
      completedAt: task.completedAt ?? null,
    })),
  };
}

export const isUnexpiredCurrentPlan = (sequence: SavedSequence) => {
  if (!['generated', 'active'].includes(sequence.planStatus)) return false;
  if (!sequence.expiresAt || sequence.planStatus === 'active') return true;
  return Date.parse(sequence.expiresAt) > Date.now();
};
