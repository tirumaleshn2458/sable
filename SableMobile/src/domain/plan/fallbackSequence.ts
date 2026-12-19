import {
  SavedSequence,
  STAGE_FOR_SLOT,
} from '../sequence/sequence.types';
import {buildFallbackPlan} from './fallbackPlan';
import {GeneratedPlan, ResolvedTaskGenerationContext} from './plan.types';

/**
 * Renders an offline fallback plan into the saved-sequence shape the plan
 * screen already knows how to display. Used when generation fails, the device
 * is offline, or the model output does not survive validation.
 */

const CAPABILITY_FAMILY: Record<string, string> = {
  wash_face: 'basic_care_reminder',
  drink_water: 'basic_care_reminder',
  private_self_care: 'basic_care_reminder',
  discreet_self_care: 'basic_care_reminder',
  sitting_reset: 'physical_comfort',
  standing_reset: 'short_movement',
  quiet_breathing: 'physical_comfort',
  breathing: 'physical_comfort',
  open_eye_grounding: 'physical_comfort',
  phone_away: 'environment_change',
  organizing: 'organizing',
  desk_organization: 'organizing',
  cleaning: 'household_task',
  private_writing: 'practical_personal_writing',
  practical_note: 'practical_personal_writing',
  familiar_music: 'music',
  headphone_music: 'music',
  puzzle_game: 'gaming',
  mobile_game: 'gaming',
  problem_solving_step: 'focus_mode',
  planning_step: 'organizing',
  reading: 'reading',
  spiritual_quiet: 'physical_comfort',
  pet_care: 'basic_care_reminder',
  prepare_snack: 'household_task',
  short_walk: 'location_transition',
  stretching: 'physical_relief',
  move_to_quieter_place: 'environment_change',
  study_transition: 'studying',
  work_transition: 'work_document',
  shopping_transition: 'shopping',
  exercise_transition: 'workout',
  travel_continuation: 'travel_continuation',
  household_transition: 'household_task',
  personal_task_transition: 'appointment_preparation',
};

export function savedSequenceFromFallbackPlan({
  context,
  crisisTypeId,
  originalInput,
  additionalContext,
  plan,
  now = new Date(),
}: {
  context: ResolvedTaskGenerationContext;
  crisisTypeId: string;
  originalInput: string;
  additionalContext: Record<string, unknown>;
  plan?: GeneratedPlan;
  now?: Date;
}): SavedSequence {
  const resolved = plan ?? buildFallbackPlan(context);
  const timestamp = now.toISOString();
  const id = `offline-${now.getTime().toString(36)}`;
  return {
    version: 1,
    sessionId: id,
    sequenceId: id,
    sequenceSignature: resolved.tasks
      .map(task => task.capabilityId ?? task.slot)
      .join('|'),
    positiveLine: resolved.note,
    positiveLineSource: 'fallback',
    positiveLineGeneratedAt: timestamp,
    modelVersion: 'offline_fallback_v2',
    generationSource: 'offline',
    promptVersion: 'sable-fallback-v2',
    generatedAt: timestamp,
    originalInput,
    selectedMoment: crisisTypeId,
    additionalContext,
    note: resolved.note,
    planStatus: 'generated',
    expiresAt: null,
    firstOpenedAt: null,
    lastOpenedAt: null,
    savedAt: timestamp,
    updatedAt: timestamp,
    tasks: resolved.tasks.map((task, index) => ({
      actionId: `${id}-${task.slot}`,
      stage: STAGE_FOR_SLOT[task.slot],
      slot: task.slot,
      title: task.title,
      instruction: task.instruction,
      doneWhen: task.title,
      taskFamilyId: CAPABILITY_FAMILY[task.capabilityId ?? ''] ?? 'physical_comfort',
      estimatedDurationSeconds: 120,
      matchedPreferenceIds: task.matchedPreferenceIds,
      matchedContextIds: task.matchedContextIds,
      avoidedPreferenceIds: task.avoidedPreferenceIds,
      supportsNextResponsibility: task.supportsNextResponsibility,
      writing: {
        mode: task.capabilityId === 'private_writing' ? 'digital_only' : 'none',
        typeId: task.capabilityId === 'private_writing' ? 'one_sentence' : null,
        scope: task.capabilityId === 'private_writing' ? 'personal' : 'none',
        purpose: task.capabilityId === 'private_writing' ? 'practical' : 'none',
        inputConfigId:
          task.capabilityId === 'private_writing' ? 'one_sentence_v1' : null,
      },
      observableCompletion: true as const,
      taskStatus: 'pending' as const,
      generatedAt: timestamp,
      completedAt: null,
      taskOrder: index + 1,
      completed: false,
    })),
  };
}
