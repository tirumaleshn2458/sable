import {rememberDisplayedSequence} from '../domain/sequence/taskHistory';
import {
  EMPTY_TASK_HISTORY,
  SavedSequence,
  SequenceStage,
} from '../domain/sequence/sequence.types';

const stages: SequenceStage[] = ['reset', 'shift', 'forward'];

const sequence = (name: string): SavedSequence => ({
  version: 1,
  sessionId: `session-${name}`,
  sequenceId: `sequence-${name}`,
  sequenceSignature: `signature-${name}`,
  positiveLine: 'Missing them does not require action right now.',
  positiveLineSource: 'fallback',
  positiveLineGeneratedAt: '2026-08-04T00:00:00.000Z',
  modelVersion: 'test-model',
  originalInput: 'A test input.',
  selectedMoment: 'miss_them',
  additionalContext: {},
  planStatus: 'active',
  savedAt: '2026-08-04T00:00:00.000Z',
  updatedAt: '2026-08-04T00:00:00.000Z',
  tasks: stages.map((stage, index) => ({
    actionId: `${name}-${stage}`,
    stage,
    instruction: `${name} instruction ${index + 1}`,
    doneWhen: `${name} result ${index + 1}`,
    taskFamilyId: `${name}-${stage}-family`,
    estimatedDurationSeconds: 30,
    matchedPreferenceIds: [],
    writing: {
      mode: 'none',
      typeId: null,
      scope: 'none',
      purpose: 'none',
      inputConfigId: null,
    },
    observableCompletion: true,
    completed: false,
    completedAt: null,
  })),
});

test('a displayed plan enters repetition history before completion', () => {
  const remembered = rememberDisplayedSequence(
    EMPTY_TASK_HISTORY,
    sequence('first'),
  );

  expect(remembered.recentTasks.map(item => item.instruction)).toEqual([
    'first instruction 1',
    'first instruction 2',
    'first instruction 3',
  ]);
  expect(remembered.recentActionIds).toHaveLength(3);
  expect(remembered.recentSequenceSignatures).toEqual(['signature-first']);
});

test('remembering the same displayed plan is idempotent', () => {
  const first = rememberDisplayedSequence(
    EMPTY_TASK_HISTORY,
    sequence('first'),
  );
  const repeated = rememberDisplayedSequence(first, sequence('first'));

  expect(repeated.recentTasks).toEqual(first.recentTasks);
  expect(repeated.recentActionIds).toEqual(first.recentActionIds);
  expect(repeated.recentSequenceSignatures).toEqual(
    first.recentSequenceSignatures,
  );
});

test('later displayed plans remain available to the next request', () => {
  const first = rememberDisplayedSequence(
    EMPTY_TASK_HISTORY,
    sequence('first'),
  );
  const second = rememberDisplayedSequence(first, sequence('second'));

  expect(second.recentTasks.map(item => item.instruction)).toEqual([
    'first instruction 1',
    'first instruction 2',
    'first instruction 3',
    'second instruction 1',
    'second instruction 2',
    'second instruction 3',
  ]);
  expect(second.recentSequenceSignatures).toEqual([
    'signature-first',
    'signature-second',
  ]);
});
