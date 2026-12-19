import {visitChartGeometry} from '../domain/activity/chartGeometry';
import {
  buildProfileActivitySummary,
  emptyProfileActivitySummary,
  groupVisitsAll,
  groupVisitsThisMonth,
  groupVisitsThisWeek,
  ProfileActivitySource,
  shouldRecordPlanResume,
  shouldStackMetricCards,
} from '../domain/activity/profileActivity';

const localTime = (
  year: number,
  month: number,
  day: number,
  hour = 12,
) => new Date(year, month - 1, day, hour).getTime();

const source = (
  overrides: Partial<ProfileActivitySource> = {},
): ProfileActivitySource => ({
  visitTimestamps: [],
  completedPlanIds: [],
  savedPlans: 0,
  taskCompletions: [],
  ...overrides,
});

describe('profile activity metrics', () => {
  const now = new Date(2026, 7, 9, 18);

  it('counts starts and only resumes after 30 minutes of inactivity', () => {
    const start = localTime(2026, 8, 9, 10);
    expect(shouldRecordPlanResume(start, start + 29 * 60 * 1000)).toBe(false);
    expect(shouldRecordPlanResume(start, start + 30 * 60 * 1000)).toBe(true);
    expect(shouldRecordPlanResume(null, start)).toBe(true);
  });

  it('groups the current week by local Monday-through-Sunday dates with zeros', () => {
    const points = groupVisitsThisWeek(
      [
        localTime(2026, 8, 3),
        localTime(2026, 8, 5, 9),
        localTime(2026, 8, 5, 16),
        localTime(2026, 8, 7),
      ],
      now,
    );
    expect(points).toHaveLength(7);
    expect(points.map(point => point.count)).toEqual([1, 0, 2, 0, 1, 0, 0]);
    expect(points[0].label).toMatch(/Mon.*3/);
  });

  it('includes every local calendar day in the current month', () => {
    const points = groupVisitsThisMonth([localTime(2026, 8, 5)], now);
    expect(points).toHaveLength(31);
    expect(points[4].count).toBe(1);
    expect(points[30].count).toBe(0);
  });

  it('marks days after today as future while today itself stays plottable', () => {
    const week = groupVisitsThisWeek([localTime(2026, 8, 3)], now);
    // now is Sunday 9 August 2026, so the whole Monday-to-Sunday week has run.
    expect(week.map(point => point.future)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);

    const midWeek = groupVisitsThisWeek([localTime(2026, 8, 3)], new Date(2026, 7, 5, 18));
    expect(midWeek.map(point => point.future)).toEqual([
      false,
      false,
      false,
      true,
      true,
      true,
      true,
    ]);

    const month = groupVisitsThisMonth([localTime(2026, 8, 5)], now);
    expect(month[8].future).toBe(false);
    expect(month[9].future).toBe(true);
    expect(month[30].future).toBe(true);
  });

  it('never marks a month in the all-time range as future', () => {
    const points = groupVisitsAll([localTime(2026, 6, 2)], now);
    expect(points.every(point => point.future)).toBe(false);
  });

  it('groups all history by month and preserves zero months', () => {
    const points = groupVisitsAll(
      [localTime(2026, 6, 2), localTime(2026, 8, 4)],
      now,
    );
    expect(points.map(point => point.count)).toEqual([1, 0, 1]);
    expect(points.map(point => point.label)).toEqual([
      'Jun 2026',
      'Jul 2026',
      'Aug 2026',
    ]);
  });

  it('calculates local days, recent gaps, and their average', () => {
    const summary = buildProfileActivitySummary(
      source({
        visitTimestamps: [
          localTime(2026, 7, 20),
          localTime(2026, 7, 24),
          localTime(2026, 8, 1),
        ],
      }),
      now,
    );
    expect(summary.daysSinceLastPlan).toBe(8);
    expect(summary.planGapDays).toEqual([4, 8]);
    expect(summary.recentAverageGapDays).toBe(6);
  });

  it('counts only unique completed plans and the current unfinished saved plan', () => {
    const summary = buildProfileActivitySummary(
      source({completedPlanIds: ['one', 'one', 'two'], savedPlans: 1}),
      now,
    );
    expect(summary.plansCompleted).toBe(2);
    expect(summary.savedPlans).toBe(1);
  });

  it('groups only completed, non-rejected canonical task families', () => {
    const summary = buildProfileActivitySummary(
      source({
        taskCompletions: [
          {planId: '1', actionId: 'a', taskFamilyId: 'music', completedAt: 1, rejected: false},
          {planId: '2', actionId: 'b', taskFamilyId: 'music', completedAt: 2, rejected: false},
          {planId: '3', actionId: 'c', taskFamilyId: 'reading', completedAt: 3, rejected: false},
          {planId: '4', actionId: 'study', taskFamilyId: 'studying', completedAt: 4, rejected: false},
          {planId: '4', actionId: 'd', taskFamilyId: 'coding', completedAt: 4, rejected: true},
          {planId: '5', actionId: 'e', taskFamilyId: 'unknown', completedAt: 5, rejected: false},
        ],
      }),
      now,
    );
    expect(summary.activitiesCompletedMost).toEqual([
      {taskFamilyId: 'music', label: 'Music', count: 2},
      {taskFamilyId: 'reading', label: 'Reading', count: 1},
      {taskFamilyId: 'studying', label: 'Study tasks', count: 1},
    ]);
  });

  it('returns honest new-user and partial-history states', () => {
    const empty = emptyProfileActivitySummary(now);
    expect(empty.daysSinceLastPlan).toBeNull();
    expect(empty.recentAverageGapDays).toBeNull();
    expect(empty.activitiesCompletedMost).toEqual([]);
    const partial = buildProfileActivitySummary(
      source({visitTimestamps: [localTime(2026, 8, 8)]}),
      now,
    );
    expect(partial.daysSinceLastPlan).toBe(1);
    expect(partial.recentAverageGapDays).toBeNull();
  });

  it('handles long histories and large counts without dropping visits', () => {
    const visits = Array.from({length: 150}, (_, index) =>
      localTime(2025 + Math.floor(index / 100), 1 + (index % 12), 1),
    );
    const summary = buildProfileActivitySummary(
      source({visitTimestamps: visits}),
      now,
    );
    expect(summary.visitTotals.all).toBe(150);
    expect(summary.visits.all.length).toBeGreaterThan(12);
  });

  it('keeps chart points within its assigned width', () => {
    const points = groupVisitsThisWeek([localTime(2026, 8, 3)], now);
    const geometry = visitChartGeometry(points, 300, 200);
    expect(Math.min(...geometry.coordinates.map(point => point.x))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...geometry.coordinates.map(point => point.x))).toBeLessThanOrEqual(300);
    expect(geometry.yTicks.every(Number.isInteger)).toBe(true);
    expect(geometry.yTicks[0]).toBe(0);
  });

  it('stops the plotted line at the last period that has started', () => {
    const midWeek = new Date(2026, 7, 5, 18);
    const points = groupVisitsThisWeek([localTime(2026, 8, 3)], midWeek);
    const geometry = visitChartGeometry(points, 300, 200);

    // Every day keeps its slot so the week frame does not rescale mid-week.
    expect(geometry.coordinates).toHaveLength(7);
    const future = geometry.coordinates.filter(point => point.future);
    expect(future).toHaveLength(4);
    expect(
      future.every(point => !geometry.path.includes(`${point.x} ${point.y}`)),
    ).toBe(true);

    const wednesday = geometry.coordinates[2];
    expect(geometry.path.endsWith(`${wednesday.x} ${wednesday.y}`)).toBe(true);
  });

  it('stacks metric cards for narrow widths or large accessibility text', () => {
    expect(shouldStackMetricCards(340, 1)).toBe(true);
    expect(shouldStackMetricCards(390, 1.4)).toBe(true);
    expect(shouldStackMetricCards(390, 1)).toBe(false);
  });
});
