import React from 'react';
import {Text} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';

jest.mock('../components/SableIcon', () => ({SableIcon: () => null}));
jest.mock('react-native-nitro-sqlite', () => ({open: jest.fn()}));
jest.mock('react-native-config', () => ({API_BASE_URL: 'http://127.0.0.1:8000'}));
jest.mock('@react-native-community/netinfo', () => ({
  fetch: jest.fn(async () => ({isConnected: false})),
}));
jest.mock('react-native-keychain', () => ({
  getGenericPassword: jest.fn(),
  setGenericPassword: jest.fn(),
  resetGenericPassword: jest.fn(),
  ACCESSIBLE: {WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device'},
}));

import {ProfileActivityScreen} from '../app/profile/ProfileActivityScreen';
import {SettingsOverviewScreen} from '../app/ProductApp';
import {buildProfileActivitySummary} from '../domain/activity/profileActivity';
import {compileSableProfile} from '../domain/questionnaire/compileProfile';
import {EMPTY_QUESTIONNAIRE_PROFILE} from '../domain/questionnaire/questionnaire.types';

const summary = buildProfileActivitySummary(
  {
    visitTimestamps: [
      new Date(2026, 7, 3, 12).getTime(),
      new Date(2026, 7, 5, 12).getTime(),
    ],
    completedPlanIds: ['plan-1'],
    savedPlans: 1,
    taskCompletions: [
      {
        planId: 'plan-1',
        actionId: 'music-1',
        taskFamilyId: 'music',
        completedAt: Date.now(),
        rejected: false,
      },
    ],
  },
  new Date(2026, 7, 9, 12),
);

const renderedText = (root: ReactTestRenderer.ReactTestInstance) =>
  root
    .findAllByType(Text)
    .flatMap(node => node.props.children)
    .filter((value): value is string | number =>
      ['string', 'number'].includes(typeof value),
    )
    .join(' ')
    .replace(/\s+/g, ' ');

describe('Profile activity screen', () => {
  it('renders only the approved activity sections and no old Profile content', async () => {
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <ProfileActivityScreen
          summary={summary}
          loading={false}
          error={false}
          onSettings={() => {}}
        />,
      );
    });
    const text = renderedText(renderer.root);
    [
      'Your activity',
      'Sable visits',
      'Days since last plan',
      'Time between plans',
      'Plans completed',
      'Saved plans',
      'Actions that fit you',
    ].forEach(label => expect(text.toLowerCase()).toContain(label.toLowerCase()));
    [
      'Hard limits',
      'Responsibility writing',
      'Edit preferences',
      'Retake questionnaire',
      'Privacy and data controls',
      'Log out',
      'Steps completed',
    ].forEach(label => expect(text).not.toContain(label));
  });

  it('opens Settings and switches visit ranges', async () => {
    const onSettings = jest.fn();
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <ProfileActivityScreen
          summary={summary}
          loading={false}
          error={false}
          onSettings={onSettings}
        />,
      );
    });
    await ReactTestRenderer.act(() => {
      renderer.root.findByProps({accessibilityLabel: 'Open Settings'}).props.onPress();
    });
    expect(onSettings).toHaveBeenCalledTimes(1);
    await ReactTestRenderer.act(() => {
      renderer.root
        .findByProps({accessibilityLabel: 'Show this month visits'})
        .props.onPress();
    });
    expect(renderedText(renderer.root)).toContain('2 visits this month');
  });

  it('keeps existing preference controls functional in Settings', async () => {
    const onBack = jest.fn();
    const onWriting = jest.fn();
    const questionnaire = EMPTY_QUESTIONNAIRE_PROFILE();
    const profile = compileSableProfile(questionnaire);
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <SettingsOverviewScreen
          questionnaire={questionnaire}
          profile={profile}
          onBack={onBack}
          onEdit={() => {}}
          onRetake={() => {}}
          onResponsibilityWritingChange={onWriting}
          onPrivacy={() => {}}
          onLogout={() => {}}
        />,
      );
    });
    expect(renderedText(renderer.root)).toContain('Hard limits');
    const back = renderer.root.findByProps({accessibilityLabel: 'Back to Profile'});
    await ReactTestRenderer.act(() => back.props.onPress());
    expect(onBack).toHaveBeenCalledTimes(1);
    const writingButton = renderer.root
      .findAll(node => typeof node.props.onPress === 'function')
      .find(node => renderedText(node).includes('Block it'))!;
    await ReactTestRenderer.act(() => writingButton.props.onPress());
    expect(onWriting).toHaveBeenCalledWith(false);
  });
});
