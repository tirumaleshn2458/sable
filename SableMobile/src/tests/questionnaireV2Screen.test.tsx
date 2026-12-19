import React from 'react';
import {Text} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';

jest.mock('../components/SableIcon', () => ({SableIcon: () => null}));

import {AdditionalContextSheet} from '../app/sequence/AdditionalContextSheet';
import {QuestionScreen} from '../app/onboarding/QuestionnaireV2Flow';
import {EMPTY_ADDITIONAL_CONTEXT} from '../domain/context/additionalContext.types';
import {
  EMPTY_PREFERENCE_PROFILE,
  PreferenceProfile,
} from '../domain/profile/preferenceProfile.types';
import {questionV2ById} from '../domain/profile/questionnaireV2Config';
import {toggleQuestionnaireOption} from '../domain/profile/questionnaireV2Selection';

const renderedText = (root: ReactTestRenderer.ReactTestInstance) =>
  root
    .findAllByType(Text)
    .flatMap(node =>
      Array.isArray(node.props.children) ? node.props.children : [node.props.children],
    )
    .filter((value): value is string => typeof value === 'string')
    .join(' ');

const renderQuestion = async (
  questionId: string,
  profile: PreferenceProfile,
  onChange: (next: PreferenceProfile) => void = () => {},
) => {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(() => {
    renderer = ReactTestRenderer.create(
      <QuestionScreen
        question={questionV2ById(questionId as never)!}
        position={1}
        total={7}
        profile={profile}
        onChange={onChange}
        onBack={() => {}}
        onContinue={() => {}}
        onSkip={() => {}}
        onSkipAll={() => {}}
      />,
    );
  });
  return renderer;
};

describe('questionnaire v2 screen', () => {
  it('reads option labels to screen readers and shows the emoji separately', async () => {
    const renderer = await renderQuestion(
      'movement_comfort',
      EMPTY_PREFERENCE_PROFILE(),
    );
    // The accessible name is the plain label, never the emoji.
    const option = renderer.root.findByProps({accessibilityLabel: 'Sitting'});
    expect(option.props.accessibilityState).toEqual({checked: false});
    expect(renderedText(renderer.root)).toContain('🪑');
  });

  it('marks the selected state without relying on colour alone', async () => {
    const selected = toggleQuestionnaireOption(
      EMPTY_PREFERENCE_PROFILE(),
      'movement_comfort',
      'sitting',
    );
    const renderer = await renderQuestion('movement_comfort', selected);
    const option = renderer.root.findByProps({
      accessibilityLabel: 'Sitting, selected',
    });
    expect(option.props.accessibilityState).toEqual({checked: true});
  });

  it('applies exclusivity through the screen', async () => {
    let profile = toggleQuestionnaireOption(
      EMPTY_PREFERENCE_PROFILE(),
      'movement_comfort',
      'sitting',
    );
    const renderer = await renderQuestion('movement_comfort', profile, next => {
      profile = next;
    });
    const exclusive = renderer.root.findByProps({
      accessibilityLabel: 'No movement',
    });
    await ReactTestRenderer.act(() => exclusive.props.onPress());
    expect(profile.movementComfort).toEqual(['no_movement']);
  });

  it('offers a skip path and never blocks the user', async () => {
    const renderer = await renderQuestion('hobbies', EMPTY_PREFERENCE_PROFILE());
    const text = renderedText(renderer.root);
    expect(text).toContain('Skip this question');
    expect(text).toContain('Skip for now');
    expect(text).toContain('Continue');
  });
});

describe('additional context sheet', () => {
  it('starts collapsed, secondary, and with nothing preselected', async () => {
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    const context = EMPTY_ADDITIONAL_CONTEXT();
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <AdditionalContextSheet
          profile={null}
          context={context}
          onChange={() => {}}
        />,
      );
    });
    const header = renderer.root.findByProps({
      accessibilityLabel: 'Additional context',
    });
    expect(header.props.accessibilityState).toEqual({expanded: false});
    expect(renderedText(renderer.root)).toContain('Optional.');
    // Collapsed means no question is on screen yet.
    expect(renderedText(renderer.root)).not.toContain('Where are you right now?');
  });

  it('shows every question inline and every option when no profile exists', async () => {
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <AdditionalContextSheet
          profile={null}
          context={EMPTY_ADDITIONAL_CONTEXT()}
          onChange={() => {}}
        />,
      );
    });
    const header = renderer.root.findByProps({
      accessibilityLabel: 'Additional context',
    });
    await ReactTestRenderer.act(() => header.props.onPress());

    const text = renderedText(renderer.root);
    // All four questions are on screen at once: no stepper, no next/back.
    expect(text).toContain('Where are you right now?');
    expect(text).toContain('Who is around you right now?');
    expect(text).toContain('What do you need to get back to?');
    expect(text).toContain('Should the task be private?');
    expect(text).not.toContain('Next question');
    ['Home', 'Work', 'Campus', 'Store', 'Café', 'Gym', 'Travel', 'Outside'].forEach(
      label => expect(text).toContain(label),
    );
  });

  it('hides the privacy question when the profile already keeps tasks private', async () => {
    const profile = toggleQuestionnaireOption(
      EMPTY_PREFERENCE_PROFILE(),
      'privacy_limits',
      'keep_tasks_private',
    );
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <AdditionalContextSheet
          profile={profile}
          context={{...EMPTY_ADDITIONAL_CONTEXT(), taskMustBePrivate: true}}
          onChange={() => {}}
        />,
      );
    });
    const header = renderer.root.findByProps({
      accessibilityLabel: 'Additional context',
    });
    await ReactTestRenderer.act(() => header.props.onPress());
    expect(renderedText(renderer.root)).not.toContain('Should the task be private?');
  });
});
