import {
  bindResponsibility,
  canContinueMoment,
  effectivePainText,
  isKnownDriving,
  SABLE_MOMENTS,
} from '../domain/sequence/momentRequest';

describe('moment request behavior', () => {
  it('offers only the five approved Sable moments in the requested order', () => {
    expect(SABLE_MOMENTS).toEqual([
      ['miss_them', 'I miss them'],
      ['want_to_contact', 'I want to text them'],
      ['saw_something', 'I saw something'],
      ['reminded', 'Something reminded me of them'],
      ['other', 'Something else'],
    ]);
  });

  it('allows predefined moments without optional text', () => {
    expect(canContinueMoment('miss_them', '')).toBe(true);
    expect(canContinueMoment('miss_them', 'I keep thinking about them.')).toBe(true);
    expect(effectivePainText('I miss them', 'exact text')).toBe('exact text');
    expect(effectivePainText('I miss them', '')).toBe('I miss them');
  });

  it('rejects whitespace but preserves exact submitted text', () => {
    expect(canContinueMoment('other', '')).toBe(false);
    expect(canContinueMoment('other', '   ')).toBe(false);
    expect(canContinueMoment('other', 'x')).toBe(true);
    expect(canContinueMoment('other', 'A different trigger')).toBe(true);
    expect(effectivePainText('Something else', '  A different trigger  ')).toBe(
      '  A different trigger  ',
    );
  });

  it('binds one concrete responsibility label as its actionable part', () => {
    expect(bindResponsibility('study', '  Chemistry lab paragraph  ')).toEqual({
      type: 'study',
      description: 'Chemistry lab paragraph',
    });
    expect(bindResponsibility('study', '')).toEqual({
      type: 'study',
      description: null,
    });
    expect(bindResponsibility('none', 'Anything')).toBeUndefined();
  });

  it('stops known driving locally before generation', () => {
    expect(isKnownDriving("I'm driving right now", null)).toBe(true);
    expect(isKnownDriving('I am a passenger', 'car_passenger')).toBe(false);
    expect(isKnownDriving(null, 'driver')).toBe(true);
  });
});
