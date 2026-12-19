import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {Text} from 'react-native';
import {PillChoice} from '../components/primitives';

jest.mock('../components/SableIcon', () => ({SableIcon: () => null}));

test('pill exposes selected state without adding a visible checkmark', async () => {
  const onPress = jest.fn();
  let renderer: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(() => {
    renderer = ReactTestRenderer.create(
      <PillChoice selected label="Familiar music" onPress={onPress} />,
    );
  });
  const pill = renderer!.root.findByProps({accessibilityRole: 'checkbox'});
  expect(pill.props.accessibilityState).toEqual({checked: true});
  expect(pill.props.accessibilityLabel).toContain('selected');
  expect(
    renderer!.root.findAllByType(Text).some(node => node.props.children === '✓'),
  ).toBe(false);
  ReactTestRenderer.act(() => pill.props.onPress());
  expect(onPress).toHaveBeenCalledTimes(1);
});
