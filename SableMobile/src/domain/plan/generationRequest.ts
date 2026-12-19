import {ResolvedTaskGenerationContext} from './plan.types';

/**
 * Strict model payload.
 *
 * IDs only: no emojis, no display labels, no custom "Other" text, and no
 * profile object dump. The user's own words travel in `input_text` through the
 * existing approved generation and crisis path, and nowhere else.
 */

export type PlanGenerationRequest = {
  mode: string;
  input_text: string;
  resolved_context: {
    location: string | null;
    people_around: string[];
    next_responsibility: string | null;
    hard_constraints: {
      no_calls: boolean;
      no_messages: boolean;
      no_social_contact: boolean;
      task_must_be_private: boolean;
      no_movement: boolean;
      travel_safe_only: boolean;
    };
    allowed_movement: string[];
    preferred_hobbies: string[];
    preferred_task_styles: string[];
    boredom_avoidance: string[];
    allowed_task_capabilities: string[];
    blocked_task_capabilities: string[];
  };
};

export function buildPlanGenerationRequest(
  mode: string,
  inputText: string,
  context: ResolvedTaskGenerationContext,
): PlanGenerationRequest {
  return {
    mode,
    input_text: inputText,
    resolved_context: {
      location: context.location,
      people_around: [...context.peopleAround],
      next_responsibility: context.nextResponsibility,
      hard_constraints: {
        no_calls: context.hardConstraints.noCalls,
        no_messages: context.hardConstraints.noMessages,
        no_social_contact: context.hardConstraints.noSocialContact,
        task_must_be_private: context.hardConstraints.taskMustBePrivate,
        no_movement: context.hardConstraints.noMovement,
        travel_safe_only: context.hardConstraints.travelSafeOnly,
      },
      allowed_movement: [...context.allowedMovement],
      preferred_hobbies: [...context.preferredHobbies],
      preferred_task_styles: [...context.preferredTaskStyles],
      boredom_avoidance: [...context.boredomAvoidance],
      allowed_task_capabilities: [...context.allowedTaskCapabilities],
      blocked_task_capabilities: [...context.blockedTaskCapabilities],
    },
  };
}

const EMOJI_PATTERN = /\p{Extended_Pictographic}/u;

/** Guard used by tests and callers: the payload must stay emoji-free. */
export const containsEmoji = (value: unknown): boolean =>
  EMOJI_PATTERN.test(JSON.stringify(value ?? ''));
