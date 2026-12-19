import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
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
  labelForOptionId,
  emojiForOptionId,
  QUESTIONNAIRE_QUESTIONS,
} from '../../domain/questionnaire/questionnaireConfig';
import {
  QuestionnaireAnswer,
  QuestionnaireProfile,
} from '../../domain/questionnaire/questionnaire.types';
import {
  toggleFollowUpOption,
  toggleQuestionOption,
} from '../../domain/questionnaire/questionnaireSelection';
import {colors, spacing} from '../../theme';

type Props = {
  initialProfile: QuestionnaireProfile;
  onPersist: (profile: QuestionnaireProfile) => Promise<void> | void;
  onComplete: (profile: QuestionnaireProfile) => Promise<void> | void;
  onCancel?: () => void;
};

type QuestionnaireStackParamList = {
  Question: {index: number};
  Complete: undefined;
};

const Stack = createNativeStackNavigator<QuestionnaireStackParamList>();

const emptyAnswer = (): QuestionnaireAnswer => ({
  selectedOptionIds: [],
  selectedFollowUpIds: [],
});

export function QuestionnaireFlow({
  initialProfile,
  onPersist,
  onComplete,
  onCancel,
}: Props) {
  const [profile, setProfile] = useState(initialProfile);
  const [completedProfile, setCompletedProfile] = useState<QuestionnaireProfile>();
  const [persistenceError, setPersistenceError] = useState('');
  const profileRef = useRef(initialProfile);
  const onPersistRef = useRef(onPersist);

  useEffect(() => {
    onPersistRef.current = onPersist;
  }, [onPersist]);

  const persist = useCallback((next: QuestionnaireProfile) => {
    Promise.resolve()
      .then(() => onPersistRef.current(next))
      .then(() => setPersistenceError(''))
      .catch(() =>
        setPersistenceError('Sable could not save this answer. Try the selection again.'),
      );
  }, []);

  const updateLocalProfile = useCallback((next: QuestionnaireProfile) => {
    profileRef.current = next;
    setProfile(next);
  }, []);

  const commitAnswer = useCallback((
    questionId: string,
    nextAnswer: QuestionnaireAnswer,
  ) => {
    const next: QuestionnaireProfile = {
      ...profileRef.current,
      updatedAt: new Date().toISOString(),
      answers: {...profileRef.current.answers, [questionId]: nextAnswer},
    };
    updateLocalProfile(next);
    persist(next);
    return next;
  }, [persist, updateLocalProfile]);

  const syncIndex = useCallback((index: number) => {
    const current = profileRef.current;
    if (current.currentQuestionIndex === index) return;
    const next = {
      ...current,
      currentQuestionIndex: index,
      updatedAt: new Date().toISOString(),
    };
    updateLocalProfile(next);
    persist(next);
  }, [persist, updateLocalProfile]);

  const finish = useCallback((source: QuestionnaireProfile) => {
    const timestamp = new Date().toISOString();
    const next = {
      ...source,
      currentQuestionIndex: QUESTIONNAIRE_QUESTIONS.length - 1,
      completedAt: timestamp,
      updatedAt: timestamp,
    };
    updateLocalProfile(next);
    setCompletedProfile(next);
    persist(next);
  }, [persist, updateLocalProfile]);

  const initialIndex = Math.min(
    initialProfile.currentQuestionIndex,
    QUESTIONNAIRE_QUESTIONS.length - 1,
  );

  return (
    <Stack.Navigator
      initialRouteName="Question"
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        gestureEnabled: true,
        fullScreenGestureEnabled: false,
        contentStyle: {backgroundColor: colors.ink},
      }}
    >
      <Stack.Screen
        name="Question"
        initialParams={{index: initialIndex}}
      >
        {props => {
          const index = Math.min(
            props.route.params.index,
            QUESTIONNAIRE_QUESTIONS.length - 1,
          );
          return (
            <QuestionRoute
              index={index}
              answer={
                profile.answers[QUESTIONNAIRE_QUESTIONS[index].id] ?? emptyAnswer()
              }
              persistenceError={persistenceError}
              onSyncIndex={syncIndex}
              onBack={() => {
                if (props.navigation.canGoBack()) props.navigation.goBack();
                else if (index > 0) {
                  props.navigation.replace('Question', {index: index - 1});
                } else onCancel?.();
              }}
              onContinue={answer => {
                const next = commitAnswer(
                  QUESTIONNAIRE_QUESTIONS[index].id,
                  answer,
                );
                if (index === QUESTIONNAIRE_QUESTIONS.length - 1) {
                  finish(next);
                  props.navigation.replace('Complete');
                } else {
                  props.navigation.push('Question', {index: index + 1});
                }
              }}
              onSkip={() => {
                if (index === QUESTIONNAIRE_QUESTIONS.length - 1) {
                  finish(profile);
                  props.navigation.replace('Complete');
                } else {
                  props.navigation.push('Question', {index: index + 1});
                }
              }}
            />
          );
        }}
      </Stack.Screen>
      <Stack.Screen name="Complete" options={{gestureEnabled: false}}>
        {() => (
          <CompletionScreen
            onComplete={() => onComplete(completedProfile ?? profile)}
          />
        )}
      </Stack.Screen>
    </Stack.Navigator>
  );
}

function QuestionRoute({
  onBack,
  onContinue,
  onSkip,
  ...screenProps
}: {
  index: number;
  answer: QuestionnaireAnswer;
  persistenceError: string;
  onSyncIndex: (index: number) => void;
  onBack: () => void;
  onContinue: (answer: QuestionnaireAnswer) => void;
  onSkip: () => void;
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

  return (
    <QuestionScreen
      {...screenProps}
      onBack={() => oncePerTransition(onBack)}
      onContinue={answer => oncePerTransition(() => onContinue(answer))}
      onSkip={() => oncePerTransition(onSkip)}
    />
  );
}

export function QuestionScreen({
  index,
  answer,
  persistenceError,
  onSyncIndex,
  onBack,
  onContinue,
  onSkip,
}: {
  index: number;
  answer: QuestionnaireAnswer;
  persistenceError: string;
  onSyncIndex: (index: number) => void;
  onBack: () => void;
  onContinue: (answer: QuestionnaireAnswer) => void;
  onSkip: () => void;
}) {
  const question = QUESTIONNAIRE_QUESTIONS[index];
  const progress = `${index + 1} of ${QUESTIONNAIRE_QUESTIONS.length}`;
  const [draft, setDraft] = useState(answer);

  useEffect(() => onSyncIndex(index), [index, onSyncIndex]);

  const visibleFollowUps = useMemo(
    () =>
      question.options
        .filter(item => draft.selectedOptionIds.includes(item.id))
        .flatMap(item => (item.followUp ? [item.followUp] : [])),
    [draft.selectedOptionIds, question.options],
  );

  const selectMain = (optionId: string) => {
    setDraft(current => toggleQuestionOption(question, current, optionId));
  };

  const selectFollowUp = (followUpId: string) => {
    setDraft(current => toggleFollowUpOption(current, followUpId));
  };

  return (
    <Screen
      floatingFooter={
        <Button onPress={() => onContinue(draft)}>
          {index === QUESTIONNAIRE_QUESTIONS.length - 1
            ? 'Finish setup'
            : 'Continue'}
        </Button>
      }
    >
      <ScreenHeader
        title="Setup"
        onBack={onBack}
        action={<Text style={styles.progress}>{progress}</Text>}
      />
      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            {width: `${((index + 1) / QUESTIONNAIRE_QUESTIONS.length) * 100}%`},
          ]}
        />
      </View>
      <Title emoji={question.emoji}>{question.label}</Title>
      {question.helperText ? <Body muted>{question.helperText}</Body> : null}
      <View style={styles.options}>
        {question.options.map(item => (
          <PillChoice
            key={item.id}
            selected={draft.selectedOptionIds.includes(item.id)}
            label={item.label}
            emoji={item.emoji}
            multiple={question.mode === 'multi'}
            onPress={() => selectMain(item.id)}
          />
        ))}
      </View>
      {visibleFollowUps.map(item => (
        <View key={item.id} style={styles.followUp}>
          <Label emoji={item.emoji}>{item.label}</Label>
          <View style={styles.options}>
            {item.optionIds.map(id => (
              <PillChoice
                key={id}
                selected={draft.selectedFollowUpIds.includes(id)}
                label={labelForOptionId(id)}
                emoji={emojiForOptionId(id)}
                multiple
                onPress={() => selectFollowUp(id)}
              />
            ))}
          </View>
        </View>
      ))}
      {draft.selectedOptionIds.some(id => id.endsWith(':other')) ? (
        <View style={styles.followUp}>
          <Label>Other (optional)</Label>
          <Input
            maxLength={80}
            value={draft.otherText ?? ''}
            onChangeText={otherText => setDraft(current => ({...current, otherText}))}
            placeholder="Add a short label"
          />
        </View>
      ) : null}
      {persistenceError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {persistenceError}
        </Text>
      ) : null}
      <Button secondary onPress={onSkip}>Skip</Button>
    </Screen>
  );
}

function CompletionScreen({onComplete}: {onComplete: () => void}) {
  return (
    <Screen>
      <View style={styles.center}>
        <Label>Setup complete</Label>
        <Title>Sable is ready.</Title>
        <Body muted>
          Your selected preferences are sent securely when Sable builds a plan.
          Unselected questionnaire options are not sent.
        </Body>
      </View>
      <Button onPress={onComplete}>Go to Home</Button>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: {flex: 1, justifyContent: 'center'},
  progress: {fontSize: 12, color: colors.faint},
  track: {height: 2, backgroundColor: colors.line, marginBottom: spacing.xl},
  fill: {height: 2, backgroundColor: colors.bone},
  options: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
    marginTop: spacing.lg,
  },
  followUp: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: spacing.lg,
    marginTop: spacing.md,
  },
  error: {color: colors.bone, marginTop: spacing.md},
});
