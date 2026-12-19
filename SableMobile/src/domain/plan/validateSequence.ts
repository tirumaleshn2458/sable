import {SavedSequence, SLOT_FOR_STAGE} from '../sequence/sequence.types';
import {ResolvedTaskGenerationContext} from './plan.types';
import {PlanValidation, validateGeneratedPlan} from './planValidation';

/**
 * Last safety net before a server plan reaches the screen.
 *
 * The backend already enforces the full plan contract — slot order, matched
 * IDs, task quality, and the responsibility bridge — against vocabularies this
 * client does not own. Re-judging those here only produced false rejections, so
 * this check keeps to what genuinely protects the user: a plan that suggests a
 * call, a message, social contact, a visible action, movement, or an
 * attention-heavy task while travelling never renders. Anything it rejects
 * falls back to the offline plan instead.
 */
export function validateSequenceAgainstContext(
  sequence: SavedSequence,
  context: ResolvedTaskGenerationContext,
): PlanValidation {
  return validateGeneratedPlan(
    {
      note: sequence.note ?? sequence.positiveLine ?? '',
      tasks: sequence.tasks.map(task => ({
        slot: task.slot ?? SLOT_FOR_STAGE[task.stage],
        title: task.title ?? task.doneWhen,
        instruction: task.instruction,
        matched_context_ids: task.matchedContextIds ?? [],
        matched_preference_ids: task.matchedPreferenceIds ?? [],
        avoided_preference_ids: task.avoidedPreferenceIds ?? [],
        supports_next_responsibility: task.supportsNextResponsibility === true,
      })),
    },
    context,
    {scope: 'safety', strictIds: false},
  );
}
