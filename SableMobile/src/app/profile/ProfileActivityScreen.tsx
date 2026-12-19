import React, {useMemo, useState} from 'react';
import {
  ActivityIndicator,
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, {
  Circle,
  Line,
  Path,
  Rect,
  Text as SvgText,
} from 'react-native-svg';

import {
  HeaderAction,
  Label,
  Screen,
  ScreenHeader,
} from '../../components/primitives';
import {visitChartGeometry, curvedLinePath} from '../../domain/activity/chartGeometry';
import {
  ActivityFamilyCount,
  ActivityRange,
  ProfileActivitySummary,
  shouldStackMetricCards,
  VisitPoint,
} from '../../domain/activity/profileActivity';
import {colors, spacing, type} from '../../theme';
import {PreferenceEffectiveness} from '../../domain/sequence/sequence.types';

const RANGE_LABELS: Record<ActivityRange, string> = {
  week: 'This week',
  month: 'This month',
  all: 'All',
};

const RANGE_SUMMARY: Record<ActivityRange, string> = {
  week: 'this week',
  month: 'this month',
  all: 'total',
};

export function ProfileActivityScreen({
  summary,
  loading,
  error,
  onSettings,
  onSavedPlans,
  preferenceEffectiveness = [],
}: {
  summary: ProfileActivitySummary;
  loading: boolean;
  error: boolean;
  onSettings: () => void;
  onSavedPlans?: () => void;
  preferenceEffectiveness?: PreferenceEffectiveness[];
}) {
  const {width, fontScale} = useWindowDimensions();
  const stackMetrics = shouldStackMetricCards(width, fontScale);
  return (
    <Screen>
      <ProfileHeader onSettings={onSettings} />
      <Label>Your activity</Label>
      {loading ? (
        <View accessibilityLabel="Loading local profile activity" style={styles.loading}>
          <ActivityIndicator color={colors.mute} />
        </View>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={styles.localError}>
          Activity history is temporarily unavailable on this device.
        </Text>
      ) : null}
      <View style={styles.sectionGap}>
        <SableVisitsCard summary={summary} />
      </View>
      <View style={[styles.metricGrid, stackMetrics && styles.metricGridStacked]}>
        <MetricCard
          testID="days-since-last-plan"
          title="Days since last plan"
          value={summary.daysSinceLastPlan ?? 'No plans yet'}
          suffix={summary.daysSinceLastPlan === null ? undefined : 'days'}
          wide={stackMetrics}
        />
        <MetricCard
          testID="plans-completed"
          title="Plans completed"
          value={summary.plansCompleted}
          suffix="completed"
          wide={stackMetrics}
        />
        <MetricCard
          testID="time-between-plans"
          title="Time between plans"
          wide={stackMetrics}
          accessibilityLabel={
            summary.recentAverageGapDays === null
              ? 'Time between plans. More history is needed.'
              : `Time between plans. Recent average ${summary.recentAverageGapDays} days.`
          }
        >
          {summary.recentAverageGapDays === null ? (
            <Text style={styles.emptyMetric}>More history is needed</Text>
          ) : (
            <>
              <PlanGapSparkline gaps={summary.planGapDays} />
              <Text style={styles.metricSummary}>
                Recent average: {summary.recentAverageGapDays}{' '}
                {summary.recentAverageGapDays === 1 ? 'day' : 'days'}
              </Text>
            </>
          )}
        </MetricCard>
        <MetricCard
          testID="saved-plans"
          title="Saved plans"
          value={summary.savedPlans}
          suffix="saved"
          wide={stackMetrics}
          onPress={onSavedPlans}
        />
      </View>
      <View style={styles.sectionGap}>
        <PreferenceEffectivenessBars values={preferenceEffectiveness} />
      </View>
    </Screen>
  );
}

export function ProfileHeader({onSettings}: {onSettings: () => void}) {
  return (
    <ScreenHeader
      title="Profile"
      action={
        <HeaderAction
          icon="settings"
          label="Settings"
          accessibilityLabel="Open Settings"
          onPress={onSettings}
        />
      }
    />
  );
}

export function ActivityRangeTabs({
  range,
  onChange,
}: {
  range: ActivityRange;
  onChange: (range: ActivityRange) => void;
}) {
  return (
    <View accessibilityRole="tablist" style={styles.rangeTabs}>
      {(Object.keys(RANGE_LABELS) as ActivityRange[]).map(item => {
        const selected = range === item;
        return (
          <Pressable
            accessibilityRole="tab"
            accessibilityLabel={`Show ${RANGE_LABELS[item].toLowerCase()} visits`}
            accessibilityState={{selected}}
            key={item}
            onPress={() => onChange(item)}
            style={[styles.rangeTab, selected && styles.rangeTabSelected]}
          >
            <Text style={[styles.rangeText, selected && styles.rangeTextSelected]}>
              {RANGE_LABELS[item]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function SableVisitsCard({summary}: {summary: ProfileActivitySummary}) {
  const [range, setRange] = useState<ActivityRange>('week');
  const points = summary.visits[range];
  const total = summary.visitTotals[range];
  return (
    <View style={styles.card} testID="sable-visits-card">
      <Text style={styles.cardTitle}>Sable visits</Text>
      <ActivityRangeTabs range={range} onChange={setRange} />
      <SableVisitsChart points={points} range={range} />
      <Text
        accessibilityLabel={`${total} Sable ${total === 1 ? 'visit' : 'visits'} ${
          RANGE_SUMMARY[range]
        }`}
        style={styles.visitSummary}
      >
        {total} {total === 1 ? 'visit' : 'visits'} {RANGE_SUMMARY[range]}
      </Text>
    </View>
  );
}

const chartAccessibilityLabel = (range: ActivityRange, points: VisitPoint[]) =>
  `Sable visits ${RANGE_SUMMARY[range]}. ${points
    .filter(point => !point.future)
    .map(point => `${point.label} ${point.count}`)
    .join(', ')}.`;

const shouldShowMonthLabel = (point: VisitPoint, index: number, total: number) => {
  const day = new Date(point.timestamp).getDate();
  return index === 0 || index === total - 1 || [5, 10, 15, 20, 25].includes(day);
};

export function SableVisitsChart({
  points,
  range,
}: {
  points: VisitPoint[];
  range: ActivityRange;
}) {
  const window = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const viewportWidth = measuredWidth || Math.max(250, window.width - spacing.lg * 4);
  const contentWidth =
    range === 'all' ? Math.max(viewportWidth, Math.max(1, points.length) * 64) : viewportWidth;
  const chartHeight = 210;
  const geometry = useMemo(
    () => visitChartGeometry(points, contentWidth, chartHeight, 30, 34),
    [contentWidth, points],
  );
  const onLayout = (event: LayoutChangeEvent) =>
    setMeasuredWidth(Math.round(event.nativeEvent.layout.width));
  const svg = (
    <Svg accessible={false} width={contentWidth} height={chartHeight + 38}>
      {geometry.yTicks.map(tick => {
        const y =
          geometry.baselineY - (tick / geometry.maximum) * geometry.plotHeight;
        return (
          <React.Fragment key={tick}>
            <Line
              x1={28}
              x2={contentWidth - 20}
              y1={y}
              y2={y}
              stroke={colors.line}
              strokeWidth={1}
            />
            <SvgText x={2} y={y + 4} fill={colors.faint} fontSize={10}>
              {tick}
            </SvgText>
          </React.Fragment>
        );
      })}
      {geometry.path ? (
        <Path
          d={geometry.path}
          fill="none"
          stroke={colors.mute}
          strokeWidth={1.5}
        />
      ) : null}
      {geometry.coordinates.map((point, index) => {
        // A period with no visits still gets its dot once it has started; only
        // the count badge is dropped, since "0" is noise on an empty day.
        const showBadge = !point.future && point.count > 0;
        const labelVisible =
          range === 'month'
            ? shouldShowMonthLabel(point, index, points.length)
            : true;
        const labelParts = point.label.split(' ');
        const badgeWidth = Math.max(22, String(point.count).length * 8 + 12);
        const badgeY = Math.max(2, point.y - 27);
        return (
          <React.Fragment key={point.key}>
            {showBadge ? (
              <>
                <Rect
                  x={point.x - badgeWidth / 2}
                  y={badgeY}
                  width={badgeWidth}
                  height={19}
                  rx={9.5}
                  fill={colors.lineStrong}
                />
                <SvgText
                  x={point.x}
                  y={badgeY + 13}
                  fill={colors.bone}
                  fontSize={10}
                  textAnchor="middle"
                >
                  {point.count}
                </SvgText>
              </>
            ) : null}
            {point.future ? null : (
              <Circle cx={point.x} cy={point.y} r={4} fill={colors.bone} />
            )}
            {labelVisible ? (
              <>
                <SvgText
                  x={point.x}
                  y={chartHeight + 7}
                  fill={point.future ? colors.faint : colors.mute}
                  fontSize={10}
                  textAnchor="middle"
                >
                  {labelParts[0]}
                </SvgText>
                {labelParts.length > 1 ? (
                  <SvgText
                    x={point.x}
                    y={chartHeight + 21}
                    fill={colors.faint}
                    fontSize={10}
                    textAnchor="middle"
                  >
                    {labelParts.slice(1).join(' ')}
                  </SvgText>
                ) : null}
              </>
            ) : null}
          </React.Fragment>
        );
      })}
    </Svg>
  );
  return (
    <View
      accessibilityLabel={chartAccessibilityLabel(range, points)}
      accessible
      onLayout={onLayout}
      style={styles.chartViewport}
      testID="sable-visits-chart"
    >
      {range === 'all' ? (
        <ScrollView
          horizontal
          scrollEnabled={contentWidth > viewportWidth}
          showsHorizontalScrollIndicator={false}
        >
          {svg}
        </ScrollView>
      ) : (
        svg
      )}
    </View>
  );
}

export function MetricCard({
  title,
  value,
  suffix,
  children,
  wide,
  onPress,
  accessibilityLabel,
  testID,
}: React.PropsWithChildren<{
  title: string;
  value?: string | number;
  suffix?: string;
  wide: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  testID?: string;
}>) {
  const content = (
    <>
      <Text style={styles.metricTitle}>{title}</Text>
      {value !== undefined ? (
        <View style={styles.metricValueWrap}>
          <Text
            adjustsFontSizeToFit
            minimumFontScale={0.72}
            numberOfLines={typeof value === 'number' ? 1 : 2}
            style={typeof value === 'number' ? styles.metricValue : styles.metricEmptyValue}
          >
            {value}
          </Text>
          {suffix ? <Text style={styles.metricSuffix}>{suffix}</Text> : null}
        </View>
      ) : null}
      {children}
    </>
  );
  const label =
    accessibilityLabel ??
    `${title}. ${value ?? ''}${suffix ? ` ${suffix}` : ''}`.trim();
  if (onPress) {
    return (
      <Pressable
        accessibilityLabel={label}
        accessibilityRole="button"
        onPress={onPress}
        style={[styles.metricCard, wide && styles.metricCardWide]}
        testID={testID}
      >
        {content}
      </Pressable>
    );
  }
  return (
    <View
      accessibilityLabel={label}
      accessible
      style={[styles.metricCard, wide && styles.metricCardWide]}
      testID={testID}
    >
      {content}
    </View>
  );
}

export function PlanGapSparkline({gaps}: {gaps: number[]}) {
  const [width, setWidth] = useState(0);
  const height = 54;
  const maximum = Math.max(1, ...gaps);
  const coordinates = gaps.map((gap, index) => ({
    x: gaps.length <= 1 ? width / 2 : (index / (gaps.length - 1)) * width,
    y: 6 + (height - 12) * (1 - gap / maximum),
  }));
  return (
    <View
      onLayout={event => setWidth(event.nativeEvent.layout.width)}
      style={styles.sparkline}
      testID="plan-gap-sparkline"
    >
      {width ? (
        <Svg accessible={false} width={width} height={height}>
          <Line
            x1={0}
            x2={width}
            y1={height - 5}
            y2={height - 5}
            stroke={colors.line}
          />
          <Path
            d={curvedLinePath(coordinates)}
            fill="none"
            stroke={colors.mute}
            strokeWidth={1.5}
          />
          {coordinates.map((point, index) => (
            <Circle
              key={`${point.x}-${index}`}
              cx={point.x}
              cy={point.y}
              r={3}
              fill={colors.bone}
            />
          ))}
        </Svg>
      ) : null}
    </View>
  );
}

export function ActivityFamilyBars({
  families,
}: {
  families: ActivityFamilyCount[];
}) {
  const maximum = Math.max(1, ...families.map(item => item.count));
  return (
    <View style={styles.card} testID="activities-completed-most">
      <Text style={styles.cardTitle}>Activities completed most</Text>
      {!families.length ? (
        <ProfileActivityEmptyState />
      ) : (
        <View style={styles.familyList}>
          {families.map(item => (
            <View
              accessibilityLabel={`${item.label}, ${item.count} completed`}
              accessible
              key={item.taskFamilyId}
              style={styles.familyItem}
            >
              <View style={styles.familyHeader}>
                <Text style={styles.familyLabel}>{item.label}</Text>
                <Text style={styles.familyCount}>{item.count}</Text>
              </View>
              <View style={styles.familyTrack}>
                <View
                  style={[
                    styles.familyFill,
                    {width: `${Math.max(4, (item.count / maximum) * 100)}%`},
                  ]}
                />
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

export function PreferenceEffectivenessBars({
  values,
}: {
  values: PreferenceEffectiveness[];
}) {
  const ordered = [...values]
    .sort((left, right) => right.completedCount - left.completedCount)
    .slice(0, 8);
  const maximum = Math.max(1, ...ordered.map(item => item.suggestedCount));
  return (
    <View style={styles.card} testID="preference-effectiveness">
      <Text style={styles.cardTitle}>Actions that fit you</Text>
      {!ordered.length ? (
        <Text style={styles.emptyState}>
          Preferences used in generated actions will appear here.
        </Text>
      ) : (
        <View style={styles.familyList}>
          {ordered.map(item => (
            <View
              accessibilityLabel={`${item.meaning}. Suggested ${item.suggestedCount}, completed ${item.completedCount}, rejected ${item.rejectedCount}.`}
              accessible
              key={item.preferenceId}
              style={styles.familyItem}
            >
              <View style={styles.familyHeader}>
                <Text style={styles.familyLabel}>{item.meaning}</Text>
                <Text style={styles.familyCount}>
                  {item.completedCount}/{item.suggestedCount}
                </Text>
              </View>
              <View style={styles.familyTrack}>
                <View
                  style={[
                    styles.familyFill,
                    {
                      width: `${Math.max(
                        4,
                        (item.completedCount / maximum) * 100,
                      )}%`,
                    },
                  ]}
                />
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

export function ProfileActivityEmptyState() {
  return (
    <Text style={styles.emptyState}>Completed activities will appear here.</Text>
  );
}

const styles = StyleSheet.create({
  loading: {height: 28, justifyContent: 'center', alignItems: 'flex-start'},
  localError: {fontSize: 13, lineHeight: 19, color: colors.mute, marginBottom: 12},
  sectionGap: {marginTop: spacing.md},
  card: {
    width: '100%',
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: 18,
  },
  cardTitle: {...type.heading, color: colors.bone, fontSize: 19, lineHeight: 26},
  rangeTabs: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 10,
    backgroundColor: colors.line,
    marginTop: 18,
    marginBottom: 8,
  },
  rangeTab: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    paddingHorizontal: 4,
  },
  rangeTabSelected: {backgroundColor: colors.lineStrong},
  rangeText: {fontSize: 12, color: colors.faint},
  rangeTextSelected: {color: colors.bone},
  chartViewport: {width: '100%', minHeight: 248, overflow: 'hidden'},
  visitSummary: {fontSize: 14, lineHeight: 20, color: colors.mute, marginTop: 4},
  metricGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 12,
  },
  metricGridStacked: {flexDirection: 'column'},
  metricCard: {
    flexGrow: 1,
    flexBasis: '46%',
    minWidth: 0,
    minHeight: 164,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: 16,
  },
  metricCardWide: {width: '100%', flexBasis: '100%'},
  metricTitle: {fontSize: 13, lineHeight: 19, color: colors.mute},
  metricValueWrap: {flex: 1, justifyContent: 'flex-end', marginTop: 20},
  metricValue: {fontSize: 42, lineHeight: 46, fontWeight: '300', color: colors.bone},
  metricEmptyValue: {fontSize: 19, lineHeight: 25, fontWeight: '300', color: colors.bone},
  metricSuffix: {fontSize: 12, lineHeight: 18, color: colors.faint, marginTop: 2},
  emptyMetric: {fontSize: 15, lineHeight: 21, color: colors.faint, marginTop: 'auto'},
  metricSummary: {fontSize: 12, lineHeight: 18, color: colors.mute, marginTop: 8},
  sparkline: {height: 54, width: '100%', marginTop: 16},
  familyList: {marginTop: 20, gap: 18},
  familyItem: {gap: 8},
  familyHeader: {flexDirection: 'row', justifyContent: 'space-between', gap: 12},
  familyLabel: {fontSize: 14, lineHeight: 20, color: colors.bone, flex: 1},
  familyCount: {fontSize: 14, lineHeight: 20, color: colors.mute},
  familyTrack: {height: 4, backgroundColor: colors.line, borderRadius: 2},
  familyFill: {height: 4, backgroundColor: colors.mute, borderRadius: 2},
  emptyState: {fontSize: 14, lineHeight: 21, color: colors.faint, marginTop: 20},
});
