import React from 'react';
import {Text} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';

import {HeaderAction, ScreenHeader} from '../components/primitives';

jest.mock('../components/SableIcon', () => ({SableIcon: () => null}));

test('header centres the screen label and exposes the back icon by intent', async () => {
  const onBack = jest.fn();
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(() => {
    renderer = ReactTestRenderer.create(
      <ScreenHeader title="Your plan" onBack={onBack} backLabel="Save and close" />,
    );
  });

  const title = renderer.root.findByProps({accessibilityRole: 'header'});
  expect(title.props.children).toBe('Your plan');
  expect(renderer.root.findAllByType(Text)).toHaveLength(1);
  // The label sits in the pass-through overlay that centres it against the arrow.
  expect(renderer.root.findAllByProps({pointerEvents: 'none'}).length).toBeGreaterThan(0);

  const back = renderer.root
    .findAll(node => node.props.accessibilityLabel === 'Save and close')
    .find(node => typeof node.props.onPress === 'function')!;
  expect(back).toBeDefined();
  ReactTestRenderer.act(() => back.props.onPress());
  expect(onBack).toHaveBeenCalledTimes(1);
});

test('a header without a back arrow keeps its label on the left', async () => {
  const onPress = jest.fn();
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(() => {
    renderer = ReactTestRenderer.create(
      <ScreenHeader
        title="Profile"
        action={
          <HeaderAction
            label="Settings"
            accessibilityLabel="Open Settings"
            onPress={onPress}
          />
        }
      />,
    );
  });

  expect(
    renderer.root.findAll(node => node.props.accessibilityLabel === 'Back'),
  ).toHaveLength(0);
  expect(renderer.root.findAllByProps({pointerEvents: 'none'})).toHaveLength(0);
  expect(
    renderer.root.findByProps({accessibilityRole: 'header'}).props.children,
  ).toBe('Profile');
  const action = renderer.root
    .findAll(node => node.props.accessibilityLabel === 'Open Settings')
    .find(node => typeof node.props.onPress === 'function')!;
  ReactTestRenderer.act(() => action.props.onPress());
  expect(onPress).toHaveBeenCalledTimes(1);
});
