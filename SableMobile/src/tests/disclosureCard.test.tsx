import React from 'react';
import {Text} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';

import {DisclosureCard} from '../components/primitives';

jest.mock('../components/SableIcon', () => ({SableIcon: () => null}));

test('disclosure announces state and keeps real preview content mounted', async () => {
  const onToggle = jest.fn();
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(() => {
    renderer = ReactTestRenderer.create(
      <DisclosureCard
        label="Add context — optional"
        expanded={false}
        onToggle={onToggle}
      >
        <Text>Where are you now?</Text>
        <Text>Home</Text>
      </DisclosureCard>,
    );
  });
  const header = renderer.root.findByProps({
    accessibilityLabel: 'Add context — optional',
  });
  expect(header.props.accessibilityState).toEqual({expanded: false});
  expect(
    renderer.root.findAllByType(Text).map(node => node.props.children),
  ).toEqual(expect.arrayContaining(['Where are you now?', 'Home']));
  ReactTestRenderer.act(() => header.props.onPress());
  expect(onToggle).toHaveBeenCalledTimes(1);
});
