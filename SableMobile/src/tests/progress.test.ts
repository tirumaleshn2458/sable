import {calculateDaysSince,calculateGraduation,groupWeeklyOpens} from '../domain/progress/progress';
test('days since uses local calendar days',()=>expect(calculateDaysSince(['2026-06-01T23:00:00'],new Date('2026-06-03T01:00:00'))).toBe(2));
test('weekly output is six actual-data buckets',()=>{const result=groupWeeklyOpens(['2026-07-20T10:00:00'],new Date('2026-07-20T12:00:00'));expect(result).toHaveLength(6);expect(result[5].count).toBe(1)});
test('graduation begins at 21 days',()=>expect(calculateGraduation(['2026-06-29T12:00:00'],new Date('2026-07-20T12:00:00'))).toBe(true));
