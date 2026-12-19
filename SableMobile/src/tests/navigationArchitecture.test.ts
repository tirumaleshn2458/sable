/// <reference types="node" />

import fs from 'fs';
import path from 'path';

const source = (relative: string) =>
  fs.readFileSync(path.join(process.cwd(), relative), 'utf8');

const registeredScreens = (value: string) =>
  [...value.matchAll(/<\w+\.Screen\s+name="([^"]+)"/g)].map(match => match[1]);

test('all mounted product flows are registered with React Navigation', () => {
  expect(
    registeredScreens(source('src/app/SableApp.tsx')),
  ).toEqual(
    expect.arrayContaining([
      'Loading',
      'Auth',
      'Age',
      'Under18',
      'Country',
      'Welcome',
      'Safety',
      'QuestionnaireIntro',
      'Questionnaire',
      'Ready',
    ]),
  );
  expect(registeredScreens(source('src/app/AuthScreen.tsx'))).toEqual(
    expect.arrayContaining(['Welcome', 'Login', 'Register', 'Verify', 'Forgot', 'Reset']),
  );
  expect(registeredScreens(source('src/app/ProductApp.tsx'))).toEqual(
    expect.arrayContaining([
      'Main',
      'Categories',
      'ActiveConflict',
      'Sequence',
      'Settings',
      'Privacy',
      'DeleteData',
      'EditQuestionnaire',
      'Home',
      'Vault',
      'Profile',
      'VaultOverview',
      'SavedSequences',
    ]),
  );
  expect(registeredScreens(source('src/app/sequence/SequenceFlow.tsx'))).toEqual(
    expect.arrayContaining([
      'Moment',
      'Generating',
      'Tasks',
      'Unfinished',
      'Peace',
      'Safety',
      'Error',
    ]),
  );
  expect(
    registeredScreens(source('src/app/sequence/SequenceFlow.tsx')),
  ).not.toContain('NeedsContext');
  expect(
    registeredScreens(source('src/app/onboarding/QuestionnaireFlow.tsx')),
  ).toEqual(expect.arrayContaining(['Question', 'Complete']));
});

test('mounted native stacks enable gestures and protect duplicate submissions', () => {
  for (const file of [
    'src/app/SableApp.tsx',
    'src/app/AuthScreen.tsx',
    'src/app/ProductApp.tsx',
    'src/app/sequence/SequenceFlow.tsx',
    'src/app/onboarding/QuestionnaireFlow.tsx',
  ]) {
    const value = source(file);
    expect(value).toContain("animation: 'slide_from_right'");
  }
  expect(source('src/app/sequence/SequenceFlow.tsx')).toContain(
    'if (submissionRef.current) return;',
  );
  expect(source('src/app/onboarding/QuestionnaireFlow.tsx')).toContain(
    'if (transitionLocked.current) return;',
  );
});

test('saved plans open directly on Tasks without calling generation', () => {
  const value = source('src/app/sequence/SequenceFlow.tsx');
  expect(value).toContain("initialRouteName={resume ? 'Tasks' : 'Moment'}");
  expect(value).toContain('useState<SavedSequence | undefined>(resume)');
  expect(value).toContain('rememberDisplayedSequence(history, resume)');
});

test('selected context and grounding appear between YOUR INPUT and generated tasks', () => {
  const value = source('src/app/sequence/SequenceFlow.tsx');
  const tasksScreen = value.slice(
    value.indexOf('function TasksScreen('),
    value.indexOf('function UnfinishedScreen('),
  );
  const input = tasksScreen.indexOf('<OriginalInputCard');
  const context = tasksScreen.indexOf('<SelectedContextSummary');
  const grounding = tasksScreen.indexOf('<Label>FOR THIS MOMENT</Label>');
  const tasks = tasksScreen.indexOf('sequence?.tasks.map');

  expect(input).toBeGreaterThan(-1);
  expect(context).toBeGreaterThan(input);
  expect(grounding).toBeGreaterThan(context);
  expect(tasks).toBeGreaterThan(grounding);
  expect(tasksScreen).not.toContain('<Label>Positive line</Label>');
});

test('duplicate legacy navigation architecture has been retired', () => {
  for (const file of [
    'src/navigation/HomeNavigator.tsx',
    'src/navigation/ProgressNavigator.tsx',
    'src/navigation/SettingsNavigator.tsx',
    'src/navigation/navigation.types.ts',
  ]) {
    expect(fs.existsSync(path.join(process.cwd(), file))).toBe(false);
  }
});
