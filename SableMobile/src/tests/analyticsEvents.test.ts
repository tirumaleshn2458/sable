import {
  analyticsEvent,
  planGenerated,
  questionnaireSectionUpdated,
  scrubAnalyticsPayload,
  taskChecked,
} from '../domain/analytics/analyticsEvents';
import {EMPTY_ADDITIONAL_CONTEXT} from '../domain/context/additionalContext.types';
import {resolveTaskGenerationContext} from '../domain/context/resolveTaskGenerationContext';
import {buildFallbackPlan} from '../domain/plan/fallbackPlan';

const context = resolveTaskGenerationContext({
  profile: null,
  additionalContext: {
    ...EMPTY_ADDITIONAL_CONTEXT(),
    location: 'home',
    nextResponsibility: 'study',
  },
});

describe('analytics events', () => {
  it('drops raw input, custom text, prose and emojis', () => {
    const payload = scrubAnalyticsPayload({
      section_id: 'hobbies',
      selected_count: 2,
      completed: true,
      raw_input: 'I keep thinking about them and it hurts',
      custom_other: 'Night shifts at the hospital',
      vault_text: 'A private note I wrote',
      emoji_label: '🎵 Music',
      display_label: 'Full-time work',
      selected_ids: ['music', 'reading', 'A Display Label', '🎵'],
    });

    expect(payload).toEqual({
      section_id: 'hobbies',
      selected_count: 2,
      completed: true,
      selected_ids: ['music', 'reading'],
    });
    expect(Object.keys(payload)).not.toContain('raw_input');
    expect(Object.keys(payload)).not.toContain('custom_other');
    expect(Object.keys(payload)).not.toContain('vault_text');
    expect(JSON.stringify(payload)).not.toContain('Night shifts');
  });

  it('keeps questionnaire events to IDs and counts', () => {
    const event = questionnaireSectionUpdated('daily_life', [
      'part_time_work',
      'study',
    ]);
    expect(event).toEqual({
      name: 'questionnaire_section_updated',
      payload: {
        section_id: 'daily_life',
        selected_count: 2,
        selected_ids: ['part_time_work', 'study'],
      },
    });
  });

  it('preserves matched IDs for every generated task', () => {
    const plan = buildFallbackPlan(context);
    const event = planGenerated(plan, context);

    expect(event.payload.slots).toEqual([
      'settle_now',
      'redirect_attention',
      'return_to_life',
    ]);
    expect(event.payload.matched_context_ids).toEqual(
      expect.arrayContaining(['location.home', 'next_responsibility.study']),
    );
    expect(event.payload.plan_source).toBe('fallback');
    expect(event.payload.next_responsibility).toBe('study');
  });

  it('records task completion with its matched IDs intact', () => {
    const plan = buildFallbackPlan(context);
    const event = taskChecked(plan.tasks[2], true);
    expect(event.payload.slot).toBe('return_to_life');
    expect(event.payload.completed).toBe(true);
    expect(event.payload.supports_next_responsibility).toBe(true);
    expect(event.payload.matched_context_ids).toContain(
      'next_responsibility.study',
    );
  });

  it('emits no engagement-maximizing metrics from its own builders', () => {
    const plan = buildFallbackPlan(context);
    const emitted = [
      analyticsEvent('questionnaire_started'),
      analyticsEvent('questionnaire_skipped'),
      analyticsEvent('additional_context_opened'),
      questionnaireSectionUpdated('hobbies', ['music']),
      planGenerated(plan, context),
      taskChecked(plan.tasks[0], true),
    ];
    const keys = emitted.flatMap(event => Object.keys(event.payload));
    ['streak', 'badge', 'points', 'score', 'reward', 'level'].forEach(banned => {
      expect(keys.some(key => key.includes(banned))).toBe(false);
    });
  });
});
