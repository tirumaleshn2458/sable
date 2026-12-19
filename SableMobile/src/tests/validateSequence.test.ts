import {EMPTY_ADDITIONAL_CONTEXT} from '../domain/context/additionalContext.types';
import {resolveTaskGenerationContext} from '../domain/context/resolveTaskGenerationContext';
import {validateSequenceAgainstContext} from '../domain/plan/validateSequence';
import {EMPTY_PREFERENCE_PROFILE} from '../domain/profile/preferenceProfile.types';
import {SavedSequence} from '../domain/sequence/sequence.types';

/**
 * Guards the live response path. A server plan must only be rejected for a real
 * problem: missing metadata alone sent every plan to the offline fallback.
 */

const context = resolveTaskGenerationContext({
  profile: null,
  additionalContext: {
    ...EMPTY_ADDITIONAL_CONTEXT(),
    location: 'home',
    nextResponsibility: 'study',
  },
});

const sequence = (
  tasks: Array<Partial<SavedSequence['tasks'][number]>>,
): SavedSequence =>
  ({
    version: 1,
    sessionId: 'session',
    sequenceId: 'sequence',
    sequenceSignature: 'signature',
    positiveLine: 'This moment can pass.',
    positiveLineSource: 'fallback',
    positiveLineGeneratedAt: '2026-08-05T00:00:00.000Z',
    modelVersion: 'test',
    originalInput: 'input',
    selectedMoment: 'miss_them',
    additionalContext: {},
    planStatus: 'generated',
    savedAt: '2026-08-05T00:00:00.000Z',
    updatedAt: '2026-08-05T00:00:00.000Z',
    tasks: tasks.map((task, index) => ({
      actionId: `action-${index}`,
      stage: (['reset', 'shift', 'forward'] as const)[index],
      instruction: 'Drink some water slowly.',
      doneWhen: 'The water is finished.',
      taskFamilyId: 'basic_care_reminder',
      estimatedDurationSeconds: 60,
      matchedPreferenceIds: [],
      writing: {
        mode: 'none' as const,
        typeId: null,
        scope: 'none' as const,
        purpose: 'none' as const,
        inputConfigId: null,
      },
      observableCompletion: true as const,
      completed: false,
      completedAt: null,
      ...task,
    })),
  }) as SavedSequence;

test('accepts a catalog plan that carries no v2 metadata at all', () => {
  const plan = sequence([
    {instruction: 'Drink some water slowly.'},
    {instruction: 'Clear one small area of the surface in front of you.'},
    {instruction: 'Open your study material and finish one small section.'},
  ]);
  expect(validateSequenceAgainstContext(plan, context)).toEqual({
    valid: true,
    reasons: [],
  });
});

test('accepts a plan whose metadata declares the responsibility bridge', () => {
  const plan = sequence([
    {instruction: 'Drink some water slowly.'},
    {instruction: 'Clear one small area of the surface in front of you.'},
    {
      instruction: 'Open your study material and finish one small section.',
      slot: 'return_to_life',
      matchedContextIds: ['location.home', 'next_responsibility.study'],
      supportsNextResponsibility: true,
    },
  ]);
  expect(validateSequenceAgainstContext(plan, context).valid).toBe(true);
});

test('keeps a generated plan whose bookkeeping does not match this client', () => {
  // The backend owns slot order, matched IDs and the responsibility bridge, and
  // has already validated them. A mismatch in that bookkeeping must not send a
  // safe, well-formed plan to the offline fallback.
  const plan = sequence([
    {
      instruction: 'Drink some water slowly.',
      matchedPreferenceIds: ['music_familiar'],
      matchedContextIds: ['location.home'],
    },
    {instruction: 'Play one song you already know well.'},
    {instruction: 'Take a short break before you carry on.'},
  ]);
  expect(validateSequenceAgainstContext(plan, context)).toEqual({
    valid: true,
    reasons: [],
  });
});

test('rejects a plan that breaks a hard limit, whatever its metadata says', () => {
  const noCalls = resolveTaskGenerationContext({
    profile: {
      ...EMPTY_PREFERENCE_PROFILE(),
      privacyLimits: ['no_calls', 'no_messages'],
    },
    additionalContext: {...EMPTY_ADDITIONAL_CONTEXT(), location: 'home'},
  });
  const plan = sequence([
    {instruction: 'Drink some water slowly.'},
    {
      instruction: 'Call a friend and talk it through.',
      // Metadata claiming everything is fine must not buy it a pass.
      supportsNextResponsibility: true,
      matchedContextIds: ['location.home'],
    },
    {instruction: 'Open what you need and finish the first step.'},
  ]);
  expect(validateSequenceAgainstContext(plan, noCalls).reasons).toContain(
    'call_blocked',
  );
});

test('ignores catalog-era preference IDs but still enforces travel safety', () => {
  const travel = resolveTaskGenerationContext({
    profile: null,
    additionalContext: {...EMPTY_ADDITIONAL_CONTEXT(), location: 'travel'},
  });
  const plan = sequence([
    {
      instruction: 'Keep your eyes on the road.',
      // A vocabulary this context never offered must not fail the plan.
      matchedPreferenceIds: ['music_familiar', 'movement_stretching'],
    },
    {instruction: 'Type one sentence about how you feel.'},
    {instruction: 'Continue the journey safely.'},
  ]);
  const result = validateSequenceAgainstContext(plan, travel);
  expect(result.reasons).toContain('travel_unsafe');
  expect(result.reasons).not.toContain('unknown_matched_id');
});
