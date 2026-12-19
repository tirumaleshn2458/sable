import {EMPTY_ADDITIONAL_CONTEXT} from '../domain/context/additionalContext.types';
import {resolveTaskGenerationContext} from '../domain/context/resolveTaskGenerationContext';
import {buildFallbackPlan} from '../domain/plan/fallbackPlan';
import {PLAN_SLOTS, ResolvedTaskGenerationContext} from '../domain/plan/plan.types';
import {validateGeneratedPlan} from '../domain/plan/planValidation';
import {
  EMPTY_PREFERENCE_PROFILE,
  PreferenceProfile,
} from '../domain/profile/preferenceProfile.types';
import {toggleQuestionnaireOption} from '../domain/profile/questionnaireV2Selection';

const build = (...steps: Array<[string, string]>): PreferenceProfile =>
  steps.reduce(
    (profile, [questionId, optionId]) =>
      toggleQuestionnaireOption(profile, questionId as never, optionId),
    EMPTY_PREFERENCE_PROFILE(),
  );

const resolve = (
  profile: PreferenceProfile | null,
  context: Partial<ReturnType<typeof EMPTY_ADDITIONAL_CONTEXT>> = {},
) =>
  resolveTaskGenerationContext({
    profile,
    additionalContext: {...EMPTY_ADDITIONAL_CONTEXT(), ...context},
  });

const plan = (
  instructions: [string, string, string],
  overrides: Partial<{
    contextIds: string[][];
    supports: [boolean, boolean, boolean];
  }> = {},
) => ({
  note: 'This moment can pass.',
  tasks: PLAN_SLOTS.map((slot, index) => ({
    slot,
    title: `Task ${index + 1}`,
    instruction: instructions[index],
    matched_context_ids: overrides.contextIds?.[index] ?? [],
    matched_preference_ids: [],
    avoided_preference_ids: [],
    supports_next_responsibility: overrides.supports?.[index] ?? false,
  })),
});

const CLEAN: [string, string, string] = [
  'Drink some water slowly, one sip at a time.',
  'Clear one small area of the surface in front of you.',
  'Open what you need and complete the smallest useful step.',
];

describe('post-generation validation', () => {
  const openContext = resolve(null, {location: 'home'});

  it('accepts a concrete, connected three-task plan', () => {
    expect(validateGeneratedPlan(plan(CLEAN), openContext)).toEqual({
      valid: true,
      reasons: [],
    });
  });

  it('rejects malformed output instead of showing it', () => {
    expect(validateGeneratedPlan('not json', openContext).reasons).toContain(
      'invalid_json',
    );
    expect(
      validateGeneratedPlan({note: 'x', tasks: []}, openContext).reasons,
    ).toContain('task_count');

    const missingMetadata = plan(CLEAN);
    delete (missingMetadata.tasks[0] as Record<string, unknown>)
      .matched_context_ids;
    expect(validateGeneratedPlan(missingMetadata, openContext).reasons).toContain(
      'invalid_json',
    );
  });

  it('rejects slots that are missing or out of order', () => {
    const shuffled = plan(CLEAN);
    shuffled.tasks[0].slot = 'return_to_life';
    shuffled.tasks[2].slot = 'settle_now';
    expect(validateGeneratedPlan(shuffled, openContext).reasons).toContain(
      'slot_order',
    );
  });

  it('rejects calls when no calls is active', () => {
    const context = resolve(build(['privacy_limits', 'no_calls']), {
      location: 'home',
    });
    const withCall = plan([
      CLEAN[0],
      'Call a friend and talk it through.',
      CLEAN[2],
    ]);
    expect(validateGeneratedPlan(withCall, context).reasons).toContain(
      'call_blocked',
    );
  });

  it('rejects every kind of message when no messages is active', () => {
    const context = resolve(build(['privacy_limits', 'no_messages']), {
      location: 'home',
    });
    ['Text your sister a quick hello.', 'Email one person you trust.'].forEach(
      instruction => {
        const withMessage = plan([CLEAN[0], instruction, CLEAN[2]]);
        expect(validateGeneratedPlan(withMessage, context).reasons).toContain(
          'message_blocked',
        );
      },
    );
  });

  it('rejects involving another person when no contact is active', () => {
    const context = resolve(build(['social_settings', 'no_contact']), {
      location: 'home',
    });
    const social = plan([
      CLEAN[0],
      'Ask a friend to sit with you for ten minutes.',
      CLEAN[2],
    ]);
    expect(validateGeneratedPlan(social, context).reasons).toContain(
      'social_contact_blocked',
    );
  });

  it('rejects visible tasks when the task must stay private', () => {
    const context = resolve(build(['privacy_limits', 'keep_tasks_private']), {
      location: 'cafe',
    });
    const visible = plan([
      CLEAN[0],
      'Sing along to the chorus of a song you love.',
      CLEAN[2],
    ]);
    expect(validateGeneratedPlan(visible, context).reasons).toContain(
      'privacy_violation',
    );
  });

  it('rejects movement that the profile did not allow', () => {
    const context = resolve(build(['movement_comfort', 'no_movement']), {
      location: 'home',
    });
    const moving = plan([
      'Stand up and roll your shoulders back.',
      CLEAN[1],
      CLEAN[2],
    ]);
    expect(validateGeneratedPlan(moving, context).reasons).toContain(
      'movement_violation',
    );
  });

  it('rejects typing, reading, closed eyes and phone tasks during travel', () => {
    const context = resolve(null, {location: 'travel'});
    const unsafe: string[] = [
      'Type one sentence about how you feel.',
      'Read the note you saved earlier on your phone.',
      'Close your eyes and count to ten.',
      'Scroll to the playlist you like and pick a song.',
    ];
    unsafe.forEach(instruction => {
      const travelPlan = plan([
        'Keep your eyes on the road and put the phone away until you stop.',
        instruction,
        'Continue the journey safely and stop before using the phone.',
      ]);
      expect(validateGeneratedPlan(travelPlan, context).reasons).toContain(
        'travel_unsafe',
      );
    });
  });

  it('requires the third task to support the selected responsibility', () => {
    const context = resolve(null, {
      location: 'home',
      nextResponsibility: 'study',
    });
    const unsupported = plan([
      CLEAN[0],
      CLEAN[1],
      'Play one song you already know well.',
    ]);
    expect(validateGeneratedPlan(unsupported, context).reasons).toContain(
      'responsibility_not_supported',
    );

    // A plan that genuinely bridges back is accepted even when the generator
    // did not label it, so unlabelled server plans are not rejected wholesale.
    const bridgesWithoutMetadata = plan(CLEAN);
    expect(
      validateGeneratedPlan(bridgesWithoutMetadata, context).reasons,
    ).not.toContain('responsibility_not_supported');

    const supported = plan(CLEAN, {
      contextIds: [[], [], ['next_responsibility.study']],
      supports: [false, false, true],
    });
    expect(validateGeneratedPlan(supported, context).valid).toBe(true);
  });

  it('rejects vague advice and repeated mechanisms', () => {
    const vague = plan([
      'Try to relax and be kind to yourself.',
      CLEAN[1],
      CLEAN[2],
    ]);
    expect(validateGeneratedPlan(vague, openContext).reasons).toContain(
      'vague_instruction',
    );

    const repeated = plan([
      'Drink some water slowly.',
      'Drink another glass of water.',
      CLEAN[2],
    ]);
    expect(validateGeneratedPlan(repeated, openContext).reasons).toContain(
      'repeated_mechanism',
    );
  });

  it('rejects unknown matched IDs and emojis in generated text', () => {
    const unknown = plan(CLEAN, {contextIds: [['location.mars'], [], []]});
    expect(validateGeneratedPlan(unknown, openContext).reasons).toContain(
      'unknown_matched_id',
    );

    const withEmoji = plan([`${CLEAN[0]} 💧`, CLEAN[1], CLEAN[2]]);
    expect(validateGeneratedPlan(withEmoji, openContext).reasons).toContain(
      'emoji_in_output',
    );
  });
});

describe('offline fallback plans', () => {
  const validate = (context: ResolvedTaskGenerationContext) => {
    const fallback = buildFallbackPlan(context);
    return {
      fallback,
      result: validateGeneratedPlan(
        {
          note: fallback.note,
          tasks: fallback.tasks.map(task => ({
            slot: task.slot,
            title: task.title,
            instruction: task.instruction,
            matched_context_ids: task.matchedContextIds,
            matched_preference_ids: task.matchedPreferenceIds,
            avoided_preference_ids: task.avoidedPreferenceIds,
            supports_next_responsibility: task.supportsNextResponsibility,
          })),
        },
        context,
      ),
    };
  };

  it('always returns the three slots in order', () => {
    const {fallback} = validate(resolve(null, {location: 'home'}));
    expect(fallback.tasks.map(task => task.slot)).toEqual([
      'settle_now',
      'redirect_attention',
      'return_to_life',
    ]);
  });

  it('passes its own validation for every situation it covers', () => {
    const situations: Array<[string, ResolvedTaskGenerationContext]> = [
      ['no profile', resolve(null, {location: 'home'})],
      ['travel', resolve(null, {location: 'travel', nextResponsibility: 'travel'})],
      [
        'no movement and private',
        resolve(
          build(
            ['movement_comfort', 'no_movement'],
            ['privacy_limits', 'keep_tasks_private'],
            ['natural_task_styles', 'organizing'],
          ),
          {location: 'home', peopleAround: ['alone'], nextResponsibility: 'study'},
        ),
      ],
      [
        'store with people nearby',
        resolve(build(['privacy_limits', 'no_messages']), {
          location: 'store',
          peopleAround: ['people_nearby'],
          nextResponsibility: 'shopping',
        }),
      ],
      ['unknown location', resolve(null, {})],
    ];

    situations.forEach(([name, context]) => {
      const {result} = validate(context);
      expect([name, result.reasons]).toEqual([name, []]);
    });
  });

  it('supports the selected responsibility in the final task', () => {
    const {fallback} = validate(
      resolve(null, {location: 'home', nextResponsibility: 'study'}),
    );
    const final = fallback.tasks[2];
    expect(final.supportsNextResponsibility).toBe(true);
    expect(final.matchedContextIds).toContain('next_responsibility.study');
    expect(final.instruction).toContain('study material');
  });

  it('does not hand every user the same three tasks', () => {
    const home = buildFallbackPlan(
      resolve(build(['natural_task_styles', 'organizing']), {
        location: 'home',
        nextResponsibility: 'household_task',
      }),
    );
    const travel = buildFallbackPlan(
      resolve(null, {location: 'travel', nextResponsibility: 'travel'}),
    );
    expect(home.tasks.map(task => task.instruction)).not.toEqual(
      travel.tasks.map(task => task.instruction),
    );
  });
});
