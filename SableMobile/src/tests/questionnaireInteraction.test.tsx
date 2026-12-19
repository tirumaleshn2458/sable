import React, {useState} from 'react';
import {Text, TextInput} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import {NavigationContainer} from '@react-navigation/native';
import {SafeAreaProvider} from 'react-native-safe-area-context';

import {
  QuestionnaireFlow,
  QuestionScreen,
} from '../app/onboarding/QuestionnaireFlow';
import {
  EMPTY_QUESTIONNAIRE_PROFILE,
  QuestionnaireProfile,
} from '../domain/questionnaire/questionnaire.types';

jest.mock('../components/SableIcon', () => ({SableIcon: () => null}));

const textIn = (node: ReactTestRenderer.ReactTestInstance) =>
  node
    .findAllByType(Text)
    .flatMap(item => (Array.isArray(item.props.children) ? item.props.children : [item.props.children]))
    .filter((item): item is string => typeof item === 'string')
    .join(' ');

const buttonNamed = (
  root: ReactTestRenderer.ReactTestInstance,
  label: string,
) =>
  root
    .findAll(
      item =>
        item.props.accessibilityRole === 'button' &&
        typeof item.props.onPress === 'function',
    )
    .find(item => item.props.accessibilityRole === 'button' && textIn(item).includes(label));

test('questionnaire options, Other input, and navigation buttons remain pressable', async () => {
  const onBack = jest.fn();
  const onContinue = jest.fn();
  const onSkip = jest.fn();
  let renderer: ReactTestRenderer.ReactTestRenderer;

  await ReactTestRenderer.act(() => {
    renderer = ReactTestRenderer.create(
      <QuestionScreen
        index={0}
        answer={{selectedOptionIds: [], selectedFollowUpIds: []}}
        persistenceError=""
        onSyncIndex={jest.fn()}
        onBack={onBack}
        onContinue={onContinue}
        onSkip={onSkip}
      />,
    );
  });

  const fullTime = renderer!.root.findByProps({accessibilityLabel: 'Full-time'});
  ReactTestRenderer.act(() => fullTime.props.onPress());
  expect(
    renderer!.root.findByProps({accessibilityLabel: 'Full-time, selected'}),
  ).toBeTruthy();

  const deskWork = renderer!.root.findByProps({accessibilityLabel: 'Desk work'});
  ReactTestRenderer.act(() => deskWork.props.onPress());
  expect(
    renderer!.root.findByProps({accessibilityLabel: 'Desk work, selected'}),
  ).toBeTruthy();

  const other = renderer!.root.findByProps({accessibilityLabel: 'Other'});
  ReactTestRenderer.act(() => other.props.onPress());
  const input = renderer!.root.findByType(TextInput);
  ReactTestRenderer.act(() => input.props.onChangeText('Custom daily role'));

  const continueButton = buttonNamed(renderer!.root, 'Continue');
  expect(continueButton).toBeDefined();
  ReactTestRenderer.act(() => continueButton!.props.onPress());
  expect(onContinue).toHaveBeenCalledWith({
    selectedOptionIds: ['daily_role:other'],
    selectedFollowUpIds: [],
    otherText: 'Custom daily role',
  });

  const skipButton = buttonNamed(renderer!.root, 'Skip');
  const backButton = renderer!.root
    .findAll(item => item.props.accessibilityLabel === 'Back')
    .find(item => typeof item.props.onPress === 'function');
  expect(skipButton).toBeDefined();
  expect(backButton).toBeDefined();
  ReactTestRenderer.act(() => skipButton!.props.onPress());
  ReactTestRenderer.act(() => backButton!.props.onPress());
  expect(onSkip).toHaveBeenCalledTimes(1);
  expect(onBack).toHaveBeenCalledTimes(1);
});

test('moving to another question never persists from inside a state updater', async () => {
  const initial = EMPTY_QUESTIONNAIRE_PROFILE();
  const errors = jest.spyOn(console, 'error').mockImplementation(() => {});

  function Harness() {
    const [persisted, setPersisted] = useState<QuestionnaireProfile>(initial);
    return (
      <SafeAreaProvider
        initialMetrics={{
          frame: {x: 0, y: 0, width: 390, height: 844},
          insets: {top: 47, right: 0, bottom: 34, left: 0},
        }}
      >
        <NavigationContainer>
          <QuestionnaireFlow
            initialProfile={persisted}
            onPersist={next => setPersisted(next)}
            onComplete={jest.fn()}
          />
        </NavigationContainer>
      </SafeAreaProvider>
    );
  }

  let renderer: ReactTestRenderer.ReactTestRenderer;
  try {
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<Harness />);
    });
    const continueButton = buttonNamed(renderer!.root, 'Continue');
    expect(continueButton).toBeDefined();
    await ReactTestRenderer.act(async () => {
      continueButton!.props.onPress();
      await Promise.resolve();
    });
    expect(
      errors.mock.calls.filter(call =>
        String(call[0]).includes('Cannot update a component'),
      ),
    ).toEqual([]);
  } finally {
    errors.mockRestore();
  }
});
