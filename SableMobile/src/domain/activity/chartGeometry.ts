import {VisitPoint} from './profileActivity';

export type ChartCoordinate = VisitPoint & {x: number; y: number};

export const curvedLinePath = (coordinates: Array<{x: number; y: number}>) => {
  if (!coordinates.length) return '';
  if (coordinates.length === 1) {
    return `M ${coordinates[0].x} ${coordinates[0].y}`;
  }
  return coordinates.slice(1).reduce((path, point, index) => {
    const previous = coordinates[index];
    const midpoint = (previous.x + point.x) / 2;
    return `${path} C ${midpoint} ${previous.y}, ${midpoint} ${point.y}, ${point.x} ${point.y}`;
  }, `M ${coordinates[0].x} ${coordinates[0].y}`);
};

export function visitChartGeometry(
  points: VisitPoint[],
  width: number,
  height: number,
  horizontalPadding = 28,
  verticalPadding = 32,
) {
  const maximum = Math.max(1, ...points.map(point => point.count));
  const plotWidth = Math.max(1, width - horizontalPadding * 2);
  const plotHeight = Math.max(1, height - verticalPadding * 2);
  // Every period keeps its slot so the axis stays a stable calendar frame, but
  // only the periods that have started carry a plotted value.
  const coordinates: ChartCoordinate[] = points.map((point, index) => ({
    ...point,
    x:
      horizontalPadding +
      (points.length <= 1 ? plotWidth / 2 : (index / (points.length - 1)) * plotWidth),
    y: verticalPadding + plotHeight - (point.count / maximum) * plotHeight,
  }));
  const elapsed = coordinates.filter(point => !point.future);
  const middle = Math.ceil(maximum / 2);
  const yTicks = [...new Set([0, middle, maximum])].sort((left, right) => left - right);
  return {
    coordinates,
    path: curvedLinePath(elapsed),
    maximum,
    yTicks,
    baselineY: verticalPadding + plotHeight,
    plotHeight,
    verticalPadding,
  };
}
