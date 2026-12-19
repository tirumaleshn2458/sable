import {
  isUnexpiredCurrentPlan,
  savedSequenceFromResponse,
} from '../domain/sequence/sequenceResponse';
import {GenerateSequenceResponse} from '../domain/sequence/sequence.types';

const response = (): Extract<GenerateSequenceResponse, {status: 'tasks'}> => ({
  status: 'tasks',
  safety: {level: 'clear', reason: null},
  sessionId: 'session-1',
  sequenceId: 'sequence-1',
  sequenceSignature: 'signature-1',
  positiveLine: 'Missing them does not require you to act on it right now.',
  positiveLineSource: 'model',
  positiveLineGeneratedAt: '2026-08-04T01:00:00.000Z',
  modelVersion: 'gpt-5.6-luna',
  regenerationToken: 'signed-token',
  generationSource: 'direct_openai',
  promptVersion: 'sable-one-call-v7.2026-08-04',
  generatedAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  originalInput: '  Exact input with spacing.  ',
  selectedMoment: 'miss_them',
  additionalContext: {location_id: 'home'},
  planStatus: 'active',
  expiresAt: new Date(Date.now() + 55 * 60_000).toISOString(),
  tasks: (['reset', 'shift', 'forward'] as const).map((stage, index) => ({
    actionId: `action-${index}`,
    stage,
    instruction: `Instruction ${index}`,
    doneWhen: `Result ${index}`,
    taskFamilyId: `family-${index}`,
    estimatedDurationSeconds: 30,
    matchedPreferenceIds: index === 0 ? ['music_familiar'] : [],
    writing: {
      mode: 'none',
      typeId: null,
      scope: 'none',
      purpose: 'none',
      inputConfigId: null,
    },
    observableCompletion: true,
    taskStatus: index === 0 ? 'completed' : 'pending',
    completedAt: index === 0 ? '2026-08-04T01:00:00.000Z' : null,
  })),
});

test('canonical response preserves exact input, context, matches, and task state', () => {
  const saved = savedSequenceFromResponse(response());
  expect(saved.originalInput).toBe('  Exact input with spacing.  ');
  expect(saved.positiveLine).toBe(
    'Missing them does not require you to act on it right now.',
  );
  expect(saved.positiveLineSource).toBe('model');
  expect(saved.additionalContext).toEqual({location_id: 'home'});
  expect(saved.tasks[0].matchedPreferenceIds).toEqual(['music_familiar']);
  expect(saved.tasks[0].completed).toBe(true);
  expect(saved.tasks[1].completed).toBe(false);
});

test('only active or generated unexpired plans qualify as current', () => {
  const saved = savedSequenceFromResponse(response());
  expect(isUnexpiredCurrentPlan(saved)).toBe(true);
  expect(isUnexpiredCurrentPlan({...saved, planStatus: 'saved'})).toBe(false);
  expect(
    isUnexpiredCurrentPlan({
      ...saved,
      planStatus: 'generated',
      expiresAt: new Date(Date.now() - 1).toISOString(),
    }),
  ).toBe(false);
});
