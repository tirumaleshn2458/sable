import {
  RecentTask,
  SavedSequence,
  TaskHistory,
} from './sequence.types';

const appendBounded = (
  current: string[],
  values: string[],
  maximum: number,
) => [...new Set([...current, ...values])].slice(-maximum);

const instructionKey = (value: string) =>
  value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();

const appendRecentTasks = (
  current: RecentTask[],
  values: RecentTask[],
): RecentTask[] => {
  const seen = new Set<string>();
  const newestFirst: RecentTask[] = [];

  for (const task of [...current, ...values].reverse()) {
    const key = instructionKey(task.instruction);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    newestFirst.push(task);
  }

  return newestFirst.reverse().slice(-15);
};

/**
 * Remembers tasks as soon as the user sees them. Completion is deliberately
 * irrelevant: displayed and rejected tasks must both shape the next prompt.
 */
export const rememberDisplayedSequence = (
  history: TaskHistory,
  sequence: Pick<SavedSequence, 'sequenceSignature' | 'tasks'>,
): TaskHistory => {
  const displayedTasks = sequence.tasks.map(item => ({
    instruction: item.instruction,
    ...(item.mechanismId ? {mechanism: item.mechanismId} : {}),
    taskFamily: item.taskFamilyId,
  }));

  return {
    ...history,
    recentTasks: appendRecentTasks(history.recentTasks, displayedTasks),
    recentActionIds: appendBounded(
      history.recentActionIds,
      sequence.tasks.map(item => item.actionId),
      20,
    ),
    recentMechanismIds: appendBounded(
      history.recentMechanismIds,
      sequence.tasks.flatMap(item =>
        item.mechanismId ? [item.mechanismId] : [],
      ),
      15,
    ),
    recentTaskFamilyIds: appendBounded(
      history.recentTaskFamilyIds,
      sequence.tasks.map(item => item.taskFamilyId),
      15,
    ),
    recentSequenceSignatures: appendBounded(
      history.recentSequenceSignatures,
      [sequence.sequenceSignature],
      10,
    ),
  };
};
