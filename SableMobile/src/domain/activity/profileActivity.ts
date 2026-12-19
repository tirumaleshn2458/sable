export type ActivityRange = 'week' | 'month' | 'all';

export type VisitPoint = {
  key: string;
  label: string;
  count: number;
  timestamp: number;
  /** The period has not started yet, so it holds no result to plot. */
  future: boolean;
};

export type ActivityFamilyCount = {
  taskFamilyId: string;
  label: string;
  count: number;
};

export type ProfileActivitySummary = {
  visits: Record<ActivityRange, VisitPoint[]>;
  visitTotals: Record<ActivityRange, number>;
  daysSinceLastPlan: number | null;
  plansCompleted: number;
  savedPlans: number;
  planGapDays: number[];
  recentAverageGapDays: number | null;
  activitiesCompletedMost: ActivityFamilyCount[];
};

export type StoredTaskCompletion = {
  planId: string;
  actionId: string;
  taskFamilyId: string;
  completedAt: number;
  rejected: boolean;
};

export type ProfileActivitySource = {
  visitTimestamps: number[];
  completedPlanIds: string[];
  savedPlans: number;
  taskCompletions: StoredTaskCompletion[];
};

export const ACTIVITY_FAMILY_LABELS: Readonly<Record<string, string>> = {
  physical_comfort: 'Breathing resets',
  physical_relief: 'Muscle relief',
  environment_change: 'Environment changes',
  focus_mode: 'Focus mode',
  short_movement: 'Short movement',
  location_transition: 'Short walks',
  music: 'Music',
  gaming: 'Games and puzzles',
  practical_personal_writing: 'Practical notes',
  practical_paper_writing: 'Paper notes',
  practical_handwriting: 'Handwritten notes',
  organizing: 'Organizing',
  basic_care_reminder: 'Basic care reminders',
  reading: 'Reading',
  coding: 'Coding tasks',
  creative_activity: 'Creative activities',
  report_or_assignment: 'Report and assignment work',
  studying: 'Study tasks',
  work_document: 'Work documents',
  shift_or_job_duty: 'Job duties',
  shopping: 'Shopping',
  workout: 'Workouts',
  appointment_preparation: 'Appointment preparation',
  travel_continuation: 'Travel tasks',
  household_task: 'Household tasks',
};

const DAY_MS = 86_400_000;
export const PLAN_SESSION_INACTIVITY_MS = 30 * 60 * 1000;

const localDayNumber = (date: Date) =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;

export const fullLocalCalendarDays = (earlier: Date, later: Date) =>
  Math.max(0, Math.floor(localDayNumber(later) - localDayNumber(earlier)));

const localDateKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')}`;

const localMonthKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

const localMidnight = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

const mondayOfWeek = (date: Date) => {
  const start = localMidnight(date);
  const dayFromMonday = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - dayFromMonday);
  return start;
};

const validSortedTimestamps = (values: number[]) =>
  values
    .filter(value => Number.isFinite(value) && !Number.isNaN(new Date(value).getTime()))
    .sort((left, right) => left - right);

// A period counts as started once its first moment has passed, so today and the
// current month are plottable while everything after them is still unknown.
const startsAfter = (periodStart: Date, now: Date) =>
  periodStart.getTime() > now.getTime();

const countsBy = (timestamps: number[], keyFor: (date: Date) => string) => {
  const counts = new Map<string, number>();
  timestamps.forEach(value => {
    const key = keyFor(new Date(value));
    counts.set(key, (counts.get(key) ?? 0) + 1);
  });
  return counts;
};

export function groupVisitsThisWeek(
  timestamps: number[],
  now = new Date(),
): VisitPoint[] {
  const counts = countsBy(timestamps, localDateKey);
  const monday = mondayOfWeek(now);
  return Array.from({length: 7}, (_, index) => {
    const day = new Date(monday);
    day.setDate(monday.getDate() + index);
    const weekday = day.toLocaleDateString(undefined, {weekday: 'short'});
    return {
      key: localDateKey(day),
      label: `${weekday} ${day.getDate()}`,
      count: counts.get(localDateKey(day)) ?? 0,
      timestamp: day.getTime(),
      future: startsAfter(day, now),
    };
  });
}

export function groupVisitsThisMonth(
  timestamps: number[],
  now = new Date(),
): VisitPoint[] {
  const counts = countsBy(timestamps, localDateKey);
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return Array.from({length: days}, (_, index) => {
    const day = new Date(now.getFullYear(), now.getMonth(), index + 1);
    const month = day.toLocaleDateString(undefined, {month: 'short'});
    return {
      key: localDateKey(day),
      label: `${month} ${day.getDate()}`,
      count: counts.get(localDateKey(day)) ?? 0,
      timestamp: day.getTime(),
      future: startsAfter(day, now),
    };
  });
}

export function groupVisitsAll(
  timestamps: number[],
  now = new Date(),
): VisitPoint[] {
  const sorted = validSortedTimestamps(timestamps);
  if (!sorted.length) return [];
  const counts = countsBy(sorted, localMonthKey);
  const first = new Date(sorted[0]);
  const cursor = new Date(first.getFullYear(), first.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth(), 1);
  const points: VisitPoint[] = [];
  while (cursor.getTime() <= end.getTime()) {
    const month = new Date(cursor);
    const key = localMonthKey(month);
    const monthLabel = month.toLocaleDateString(undefined, {month: 'short'});
    points.push({
      key,
      label: `${monthLabel} ${month.getFullYear()}`,
      count: counts.get(key) ?? 0,
      timestamp: month.getTime(),
      future: startsAfter(month, now),
    });
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return points;
}

export const shouldRecordPlanResume = (
  lastInteractionAt: number | null,
  resumedAt: number,
) =>
  lastInteractionAt === null ||
  resumedAt - lastInteractionAt >= PLAN_SESSION_INACTIVITY_MS;

const mostCompletedFamilies = (
  completions: StoredTaskCompletion[],
): ActivityFamilyCount[] => {
  const counts = new Map<string, number>();
  completions.forEach(item => {
    if (item.rejected || !ACTIVITY_FAMILY_LABELS[item.taskFamilyId]) return;
    counts.set(item.taskFamilyId, (counts.get(item.taskFamilyId) ?? 0) + 1);
  });
  return [...counts.entries()]
    .map(([taskFamilyId, count]) => ({
      taskFamilyId,
      label: ACTIVITY_FAMILY_LABELS[taskFamilyId],
      count,
    }))
    .sort((left, right) => right.count - left.count || left.label.localeCompare(right.label))
    .slice(0, 3);
};

export function buildProfileActivitySummary(
  source: ProfileActivitySource,
  now = new Date(),
): ProfileActivitySummary {
  const timestamps = validSortedTimestamps(source.visitTimestamps);
  const week = groupVisitsThisWeek(timestamps, now);
  const month = groupVisitsThisMonth(timestamps, now);
  const all = groupVisitsAll(timestamps, now);
  const gaps = timestamps
    .slice(1)
    .map((timestamp, index) =>
      fullLocalCalendarDays(new Date(timestamps[index]), new Date(timestamp)),
    )
    .slice(-8);
  return {
    visits: {week, month, all},
    visitTotals: {
      week: week.reduce((total, point) => total + point.count, 0),
      month: month.reduce((total, point) => total + point.count, 0),
      all: timestamps.length,
    },
    daysSinceLastPlan: timestamps.length
      ? fullLocalCalendarDays(new Date(timestamps[timestamps.length - 1]), now)
      : null,
    plansCompleted: new Set(source.completedPlanIds).size,
    savedPlans: Math.max(0, source.savedPlans),
    planGapDays: gaps,
    recentAverageGapDays: gaps.length
      ? Math.round(gaps.reduce((total, gap) => total + gap, 0) / gaps.length)
      : null,
    activitiesCompletedMost: mostCompletedFamilies(source.taskCompletions),
  };
}

export const emptyProfileActivitySummary = (now = new Date()) =>
  buildProfileActivitySummary(
    {
      visitTimestamps: [],
      completedPlanIds: [],
      savedPlans: 0,
      taskCompletions: [],
    },
    now,
  );

export const shouldStackMetricCards = (width: number, fontScale: number) =>
  width < 360 || fontScale >= 1.3;
