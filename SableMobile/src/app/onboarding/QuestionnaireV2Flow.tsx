import React, {useCallback, useRef, useState} from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {useFocusEffect} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';

import {
  Body,
  Button,
  Input,
  Label,
  PillChoice,
  Screen,
  ScreenHeader,
  Title,
} from '../../components/primitives';
import {
  PreferenceProfile,
  EMPTY_PREFERENCE_PROFILE,
} from '../../domain/profile/preferenceProfile.types';
import {
  V2Question,
  visibleQuestions,
} from '../../domain/profile/questionnaireV2Config';
import {
  markQuestionnaireCompleted,
  markSectionSkipped,
  setQuestionnaireCustomValue,
  toggleQuestionnaireOption,
} from '../../domain/profile/questionnaireV2Selection';
import {
  analyticsEvent,
  AnalyticsEvent,
  questionnaireSectionUpdated,
} from '../../domain/analytics/analyticsEvents';
import {colors, spacing} from '../../theme';
import {ProfilePreferenceSummary} from '../profile/ProfilePreferenceSummary';

/**
 * Questionnaire v2.
 *
 * One question at a time, every question optional, and back navigation that
 * keeps answers because the whole profile is held here and written on each
 * change. Follow-ups appear in place only while their parent option is
 * selected. Nothing in this flow blocks urgent access to Sable.
 */

type QuestionnaireV2StackParamList = {
  Question: {index: number};
  Summary: undefined;
};

const Stack = createNativeStackNavigator<QuestionnaireV2StackParamList>();

type Props = {
  initialProfile?: PreferenceProfile;
  onPersist: (profile: PreferenceProfile) => Promise<void> | void;
  onComplete: (profile: PreferenceProfile) => void;
  onSkipAll: (profile: PreferenceProfile) => void;
  onTrack?: (event: AnalyticsEvent) => void;
};

export function QuestionnaireV2Flow({
  initialProfile,
  onPersist,
  onComplete,
  onSkipAll,
  onTrack,
}: Props) {
  const [profile, setProfile] = useState<PreferenceProfile>(
    initialProfile ?? EMPTY_PREFERENCE_PROFILE(),
  );
  const startedRef = useRef(false);

  if (!startedRef.current) {
    startedRef.current = true;
    onTrack?.(analyticsEvent('questionnaire_started'));
  }

  const update = useCallback(
    (next: PreferenceProfile) => {
      setProfile(next);
      Promise.resolve(onPersist(next)).catch(() => {});
    },
    [onPersist],
  );

  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        gestureEnabled: true,
        fullScreenGestureEnabled: true,
        contentStyle: {backgroundColor: colors.ink},
      }}
    >
      <Stack.Screen name="Question" initialParams={{index: 0}}>
        {props => (
          <QuestionRoute
            index={props.route.params?.index ?? 0}
            profile={profile}
            onChange={update}
            onTrack={onTrack}
            onBack={() => {
              if (props.navigation.canGoBack()) props.navigation.goBack();
              else onSkipAll(profile);
            }}
            onNext={index => {
              const questions = visibleQuestions(profile);
              if (index >= questions.length) props.navigation.navigate('Summary');
              else props.navigation.push('Question', {index});
            }}
            onSkipAll={() => {
              onTrack?.(analyticsEvent('questionnaire_skipped'));
              onSkipAll(profile);
            }}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="Summary">
        {props => (
          <ProfilePreferenceSummary
            profile={profile}
            onBack={() => props.navigation.goBack()}
            onEditSection={sectionId => {
              const index = visibleQuestions(profile).findIndex(
                question => question.sectionId === sectionId,
              );
              props.navigation.navigate('Question', {
                index: Math.max(0, index),
              });
            }}
            onDone={() => {
              const completed = markQuestionnaireCompleted(profile);
              update(completed);
              onTrack?.(analyticsEvent('questionnaire_completed'));
              onComplete(completed);
            }}
          />
        )}
      </Stack.Screen>
    </Stack.Navigator>
  );
}

function QuestionRoute({
  index,
  profile,
  onChange,
  onBack,
  onNext,
  onSkipAll,
  onTrack,
}: {
  index: number;
  profile: PreferenceProfile;
  onChange: (profile: PreferenceProfile) => void;
  onBack: () => void;
  onNext: (index: number) => void;
  onSkipAll: () => void;
  onTrack?: (event: AnalyticsEvent) => void;
}) {
  const transitionLocked = useRef(false);

  useFocusEffect(
    useCallback(() => {
      transitionLocked.current = false;
      return undefined;
    }, []),
  );

  const oncePerTransition = (action: () => void) => {
    if (transitionLocked.current) return;
    transitionLocked.current = true;
    action();
  };

  const questions = visibleQuestions(profile);
  const question = questions[Math.min(index, questions.length - 1)];
  if (!question) return null;

  return (
    <QuestionScreen
      question={question}
      position={Math.min(index, questions.length - 1) + 1}
      total={questions.length}
      profile={profile}
      onChange={onChange}
      onTrack={onTrack}
      onBack={() => oncePerTransition(onBack)}
      onContinue={() => oncePerTransition(() => onNext(index + 1))}
      onSkip={() =>
        oncePerTransition(() => {
          onChange(markSectionSkipped(profile, question.sectionId));
          onNext(index + 1);
        })
      }
      onSkipAll={() => oncePerTransition(onSkipAll)}
    />
  );
}

export function QuestionScreen({
  question,
  position,
  total,
  profile,
  onChange,
  onBack,
  onContinue,
  onSkip,
  onSkipAll,
  onTrack,
}: {
  question: V2Question;
  position: number;
  total: number;
  profile: PreferenceProfile;
  onChange: (profile: PreferenceProfile) => void;
  onBack: () => void;
  onContinue: () => void;
  onSkip: () => void;
  onSkipAll: () => void;
  onTrack?: (event: AnalyticsEvent) => void;
}) {
  const selected = question.read(profile);
  const showOtherText =
    !!question.customValueKey && selected.includes('other');
  const customValue = question.customValueKey
    ? (profile.customValues?.[question.customValueKey] ?? '')
    : '';

  const toggle = (optionId: string) => {
    const next = toggleQuestionnaireOption(profile, question.id, optionId);
    onChange(next);
    onTrack?.(
      questionnaireSectionUpdated(question.sectionId, question.read(next)),
    );
  };

  return (
    <Screen
      floatingFooter={
        <Button onPress={onContinue}>
          {position === total ? 'Review answers' : 'Continue'}
        </Button>
      }
    >
      <ScreenHeader
        title="Your profile"
        onBack={onBack}
        action={<Text style={styles.progress}>{position} of {total}</Text>}
      />
      <View style={styles.track}>
        <View style={[styles.fill, {width: `${(position / total) * 100}%`}]} />
      </View>
      <Title emoji={question.emoji}>{question.title}</Title>
      {question.helperText ? <Body muted>{question.helperText}</Body> : null}
      <View style={styles.options}>
        {question.options.map(option => (
          <PillChoice
            key={option.id}
            selected={selected.includes(option.id)}
            label={option.label}
            emoji={option.emoji}
            multiple={question.mode === 'multi'}
            onPress={() => toggle(option.id)}
          />
        ))}
      </View>
      {showOtherText ? (
        <View style={styles.other}>
          <Label emoji="✍️">In your words (optional)</Label>
          <Input
            maxLength={80}
            value={customValue}
            onChangeText={text =>
              onChange(
                setQuestionnaireCustomValue(profile, question.id, text),
              )
            }
            placeholder="Add a short label"
          />
          <Body muted>This stays on your device.</Body>
        </View>
      ) : null}
      <Button secondary onPress={onSkip}>Skip this question</Button>
      <Button secondary onPress={onSkipAll}>Skip for now</Button>
    </Screen>
  );
}

const styles = StyleSheet.create({
  progress: {fontSize: 12, color: colors.faint},
  track: {height: 2, backgroundColor: colors.line, marginBottom: spacing.xl},
  fill: {height: 2, backgroundColor: colors.bone},
  options: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
    marginTop: spacing.lg,
  },
  other: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: spacing.lg,
    marginTop: spacing.md,
  },
});
