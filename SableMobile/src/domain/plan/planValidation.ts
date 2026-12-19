import {GeneratedPlan, PLAN_SLOTS, PlanTask, ResolvedTaskGenerationContext} from './plan.types';

/**
 * Deterministic post-generation validation.
 *
 * Everything here runs after the model answers and before the user sees
 * anything. A rejected plan falls back to the offline resolver rather than
 * being shown, so malformed or unsafe output can never reach the screen.
 */

export type PlanRejectionReason =
  | 'invalid_json'
  | 'invalid_shape'
  | 'task_count'
  | 'slot_order'
  | 'missing_metadata'
  | 'unknown_matched_id'
  | 'call_blocked'
  | 'message_blocked'
  | 'social_contact_blocked'
  | 'privacy_violation'
  | 'movement_violation'
  | 'travel_unsafe'
  | 'responsibility_not_supported'
  | 'vague_instruction'
  | 'repeated_mechanism'
  | 'emoji_in_output';

export type PlanValidation = {
  valid: boolean;
  reasons: PlanRejectionReason[];
};

/** Coarse action families used for repeat detection and constraint checks. */
export type MechanismId =
  | 'call'
  | 'message'
  | 'social'
  | 'writing'
  | 'typing'
  | 'reading'
  | 'closed_eyes'
  | 'phone_screen'
  | 'standing'
  | 'walking'
  | 'stretching'
  | 'seated'
  | 'breathing'
  | 'water'
  | 'washing'
  | 'organizing'
  | 'cleaning'
  | 'music'
  | 'game'
  | 'planning'
  | 'problem_solving'
  | 'snack'
  | 'pet'
  | 'spiritual'
  | 'visible_speech'
  | 'grounding'
  | 'responsibility'
  | 'phone_away';

const MECHANISM_PATTERNS: Array<[MechanismId, RegExp]> = [
  ['call', /\b(call|phone (someone|a friend|them)|ring (someone|them))\b/i],
  ['message', /\b(text|message|dm|email|whatsapp|reply to)\b/i],
  [
    'social',
    /\b(ask (someone|a friend|your|them)|tell (someone|a friend|your)|talk to (someone|a friend|your)|speak (to|with) (someone|a friend)|invite|meet up)\b/i,
  ],
  ['writing', /\b(write|jot|note down|journal)\b/i],
  ['typing', /\b(type|typing|keyboard)\b/i],
  ['reading', /\b(read|reading)\b/i],
  ['closed_eyes', /\b(close your eyes|eyes closed|shut your eyes)\b/i],
  ['phone_screen', /\b(scroll|open the app|look at your phone|on your phone|watch a video)\b/i],
  ['standing', /\b(stand|stand up|get up|rise)\b/i],
  ['walking', /\b(walk|step outside|go to another room|move to)\b/i],
  ['stretching', /\b(stretch|roll your shoulders|reach up)\b/i],
  ['seated', /\b(sit|seated|feet on the floor|both feet)\b/i],
  ['breathing', /\b(breath|breathe|inhale|exhale)\b/i],
  ['water', /\b(water|drink|sip)\b/i],
  ['washing', /\b(wash|splash|rinse)\b/i],
  // "put ... away" only counts as tidying when it acts on items, so that
  // "put the phone away" during travel is not mistaken for organizing.
  [
    'organizing',
    /\b(organi[sz]e|tidy|clear (one|your|the)|sort)\b|\bput (three|two|one|\w+ items?)\b.*\baway\b/i,
  ],
  ['cleaning', /\b(clean|wipe|vacuum)\b/i],
  ['music', /\b(song|music|playlist|headphones)\b/i],
  ['game', /\b(puzzle|game|round of)\b/i],
  ['planning', /\b(plan|list|schedule|next step)\b/i],
  ['problem_solving', /\b(solve|problem|debug|figure out)\b/i],
  ['snack', /\b(snack|eat|meal|cook)\b/i],
  ['pet', /\b(pet|dog|cat)\b/i],
  ['spiritual', /\b(pray|prayer|sacred|worship)\b/i],
  ['visible_speech', /\b(say it out loud|read (it )?aloud|sing)\b/i],
  // Ordered before grounding so a travel task that puts the phone away is
  // classified by that action rather than by the glance at the road.
  ['phone_away', /\b(put (the|your) phone (away|down)|phone away)\b/i],
  [
    'grounding',
    /\b(name (one|two|three)|notice (one|two|three)|eyes on the road|attention on the road|eyes open)\b/i,
  ],
  [
    'responsibility',
    /\b(open (the|your|what)|return to|go back to|continue (the|your)|start (the|your|with)|begin|pick up the next|resume)\b/i,
  ],
];

export const detectMechanisms = (instruction: string): MechanismId[] =>
  MECHANISM_PATTERNS.filter(([, pattern]) => pattern.test(instruction)).map(
    ([id]) => id,
  );

/**
 * The mechanism a task actually leans on. Ordering matters: the first match in
 * MECHANISM_PATTERNS wins, so "write one sentence while music plays" counts as
 * writing rather than music.
 */
export const primaryMechanism = (instruction: string): MechanismId | null =>
  detectMechanisms(instruction)[0] ?? null;

const VAGUE_PATTERNS = [
  /\btry to\b/i,
  /\bthink about\b/i,
  /\bremember that\b/i,
  /\bbe kind to yourself\b/i,
  /\ballow yourself\b/i,
  /\bconsider\b/i,
  /\bfocus on your feelings\b/i,
  /\bstay positive\b/i,
  /\bit('s| is) (ok|okay|normal)\b/i,
  /\byou (will|are going to) (feel|heal|be fine)\b/i,
];

const EMOJI_PATTERN = /\p{Extended_Pictographic}/u;

const isConcrete = (instruction: string) => {
  const words = instruction.trim().split(/\s+/);
  if (words.length < 3) return false;
  if (VAGUE_PATTERNS.some(pattern => pattern.test(instruction))) return false;
  return detectMechanisms(instruction).length > 0;
};

const MOVEMENT_MECHANISMS: MechanismId[] = ['standing', 'walking', 'stretching'];

const TRAVEL_BLOCKED_MECHANISMS: MechanismId[] = [
  'typing',
  'writing',
  'reading',
  'closed_eyes',
  'phone_screen',
  'game',
  'organizing',
  'cleaning',
  'walking',
  'standing',
  'stretching',
  'washing',
  'snack',
];

const VISIBLE_MECHANISMS: MechanismId[] = ['visible_speech', 'social'];

const stringArray = (value: unknown): string[] | null =>
  Array.isArray(value) && value.every(item => typeof item === 'string')
    ? (value as string[])
    : null;

const asTask = (value: unknown): PlanTask | null => {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const matchedContextIds = stringArray(raw.matchedContextIds ?? raw.matched_context_ids);
  const matchedPreferenceIds = stringArray(
    raw.matchedPreferenceIds ?? raw.matched_preference_ids,
  );
  const avoidedPreferenceIds = stringArray(
    raw.avoidedPreferenceIds ?? raw.avoided_preference_ids,
  );
  const supports = raw.supportsNextResponsibility ?? raw.supports_next_responsibility;
  if (
    typeof raw.slot !== 'string' ||
    typeof raw.title !== 'string' ||
    typeof raw.instruction !== 'string' ||
    !matchedContextIds ||
    !matchedPreferenceIds ||
    !avoidedPreferenceIds ||
    typeof supports !== 'boolean'
  ) {
    return null;
  }
  return {
    slot: raw.slot as PlanTask['slot'],
    title: raw.title,
    instruction: raw.instruction,
    matchedContextIds,
    matchedPreferenceIds,
    avoidedPreferenceIds,
    supportsNextResponsibility: supports,
  };
};

/** Parses a model payload into the plan shape without trusting any field. */
export function parseGeneratedPlan(value: unknown): GeneratedPlan | null {
  const raw =
    typeof value === 'string'
      ? (() => {
          try {
            return JSON.parse(value) as unknown;
          } catch {
            return null;
          }
        })()
      : value;
  if (!raw || typeof raw !== 'object') return null;
  const payload = raw as Record<string, unknown>;
  if (typeof payload.note !== 'string' || !Array.isArray(payload.tasks)) return null;
  const tasks = payload.tasks.map(asTask);
  if (tasks.some(task => task === null)) return null;
  return {
    note: payload.note,
    tasks: tasks as PlanTask[],
    source: 'model',
  };
}

/**
 * Reasons that mean the plan would actually harm or expose the user. These are
 * the only ones worth discarding a server plan over.
 */
export const SAFETY_REJECTION_REASONS: PlanRejectionReason[] = [
  'invalid_json',
  'invalid_shape',
  'task_count',
  'slot_order',
  'call_blocked',
  'message_blocked',
  'social_contact_blocked',
  'privacy_violation',
  'movement_violation',
  'travel_unsafe',
  'emoji_in_output',
];

export type PlanValidationOptions = {
  /**
   * Check that every matched ID is one this context offered. Off for plans
   * whose IDs come from another vocabulary, such as the catalog pipeline.
   */
  strictIds?: boolean;
  /**
   * `contract` enforces the full model-output contract and is used for output
   * this client constrains. `safety` keeps only the hard-constraint checks, for
   * server plans the backend has already validated: a bookkeeping mismatch must
   * never discard a plan that is safe and well formed.
   */
  scope?: 'contract' | 'safety';
};

export function validateGeneratedPlan(
  value: unknown,
  context: ResolvedTaskGenerationContext,
  options: PlanValidationOptions = {},
): PlanValidation {
  const strictIds = options.strictIds !== false;
  const scope = options.scope ?? 'contract';
  const reasons = new Set<PlanRejectionReason>();
  const plan = value && typeof value === 'object' && 'tasks' in (value as object)
    ? parseGeneratedPlan(value)
    : parseGeneratedPlan(value);

  if (!plan) {
    return {valid: false, reasons: ['invalid_json']};
  }
  if (plan.tasks.length !== 3) {
    reasons.add('task_count');
    return {valid: false, reasons: [...reasons]};
  }
  if (!plan.tasks.every((task, index) => task.slot === PLAN_SLOTS[index])) {
    reasons.add('slot_order');
  }
  if (EMOJI_PATTERN.test(plan.note) || plan.tasks.some(task =>
    EMOJI_PATTERN.test(`${task.title} ${task.instruction}`),
  )) {
    reasons.add('emoji_in_output');
  }

  const knownContextIds = new Set(context.relevantContextIds);
  const knownPreferenceIds = new Set(context.relevantPreferenceIds);
  const allMechanisms: Array<MechanismId | null> = [];

  plan.tasks.forEach(task => {
    const {instruction} = task;
    const mechanisms = detectMechanisms(instruction);
    allMechanisms.push(primaryMechanism(instruction));

    if (!isConcrete(instruction)) reasons.add('vague_instruction');

    if (context.hardConstraints.noCalls && mechanisms.includes('call')) {
      reasons.add('call_blocked');
    }
    if (context.hardConstraints.noMessages && mechanisms.includes('message')) {
      reasons.add('message_blocked');
    }
    if (context.hardConstraints.noSocialContact && mechanisms.includes('social')) {
      reasons.add('social_contact_blocked');
    }
    if (
      context.hardConstraints.taskMustBePrivate &&
      mechanisms.some(item => VISIBLE_MECHANISMS.includes(item))
    ) {
      reasons.add('privacy_violation');
    }
    if (context.hardConstraints.noMovement) {
      if (mechanisms.some(item => MOVEMENT_MECHANISMS.includes(item))) {
        reasons.add('movement_violation');
      }
    } else if (context.allowedMovement.length) {
      const standingAllowed = context.allowedMovement.includes('standing');
      const stretchAllowed = context.allowedMovement.includes('stretching');
      if (!standingAllowed && (mechanisms.includes('standing') || mechanisms.includes('walking'))) {
        reasons.add('movement_violation');
      }
      if (!stretchAllowed && mechanisms.includes('stretching')) {
        reasons.add('movement_violation');
      }
    }
    if (
      context.hardConstraints.travelSafeOnly &&
      mechanisms.some(item => TRAVEL_BLOCKED_MECHANISMS.includes(item))
    ) {
      reasons.add('travel_unsafe');
    }

    if (strictIds) {
      const unknownContext = task.matchedContextIds.some(
        id => !knownContextIds.has(id),
      );
      const unknownPreference = task.matchedPreferenceIds.some(
        id => !knownPreferenceIds.has(id),
      );
      const unknownAvoided = task.avoidedPreferenceIds.some(
        id => !knownPreferenceIds.has(id),
      );
      if (unknownContext || unknownPreference || unknownAvoided) {
        reasons.add('unknown_matched_id');
      }
    }
  });

  if (context.nextResponsibility) {
    const final = plan.tasks[2];
    // The declared metadata is the strong signal, but a plan that genuinely
    // bridges back to the responsibility is still valid when the generator did
    // not label it. Only a final task that does neither is rejected.
    const declared =
      final.supportsNextResponsibility ||
      final.matchedContextIds.includes(
        `next_responsibility.${context.nextResponsibility}`,
      );
    const bridges = detectMechanisms(final.instruction).includes('responsibility');
    if (!declared && !bridges) reasons.add('responsibility_not_supported');
  }

  const named = allMechanisms.filter((item): item is MechanismId => item !== null);
  if (new Set(named).size !== named.length) {
    reasons.add('repeated_mechanism');
  }

  const kept =
    scope === 'safety'
      ? [...reasons].filter(reason => SAFETY_REJECTION_REASONS.includes(reason))
      : [...reasons];
  return {valid: kept.length === 0, reasons: kept};
}
