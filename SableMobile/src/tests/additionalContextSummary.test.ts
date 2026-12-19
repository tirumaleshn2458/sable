import {selectedAdditionalContextLabels} from '../domain/sequence/additionalContextSummary';

test('shows selected context using user-facing labels', () => {
  expect(
    selectedAdditionalContextLabels({
      location_id: 'home',
      social_setting_id: 'alone',
      privacy: 'private',
      next_responsibility: {
        source_id: 'study',
        responsibility_type: 'studying',
        actionable_part: 'Chemistry lab paragraph',
      },
    }),
  ).toEqual([
    'Home',
    'Alone',
    'Private',
    'Study: Chemistry lab paragraph',
  ]);
});

test('uses a custom location and hides missing or internal-only context', () => {
  expect(
    selectedAdditionalContextLabels({
      location_id: 'other',
      custom_location_label: 'Library quiet floor',
      transport_state: 'none',
      next_responsibility: {
        id: null,
        responsibility_type: null,
      },
    }),
  ).toEqual(['Library quiet floor']);
  expect(selectedAdditionalContextLabels({})).toEqual([]);
});

test('retains an explicit Nothing responsibility selection', () => {
  expect(
    selectedAdditionalContextLabels({responsibility_selection_id: 'none'}),
  ).toEqual(['Nothing']);
});
