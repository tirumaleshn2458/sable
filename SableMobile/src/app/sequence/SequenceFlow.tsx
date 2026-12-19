import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  createNativeStackNavigator,
  NativeStackNavigationProp,
} from '@react-navigation/native-stack';

import {
  Body,
  Button,
  DisclosureCard,
  Input,
  Label,
  Screen,
  ScreenHeader,
  Title,
} from '../../components/primitives';
import {SableIcon} from '../../components/SableIcon';
import {localCrisisCheck} from '../../domain/crisis/localCrisisCheck';
import {SableProfile} from '../../domain/questionnaire/questionnaire.types';
import {normalizeSequenceRequest} from '../../domain/sequence/normalizeSequenceRequest';
import {
  newClientRequestId,
  savedSequenceFromResponse,
} from '../../domain/sequence/sequenceResponse';
import {
  bindResponsibility,
  canContinueMoment,
  effectivePainText,
  isKnownDriving,
} from '../../domain/sequence/momentRequest';
import {rememberDisplayedSequence} from '../../domain/sequence/taskHistory';
import {selectedAdditionalContextLabels} from '../../domain/sequence/additionalContextSummary';
import {PreferenceProfile} from '../../domain/profile/preferenceProfile.types';
import {
  AdditionalContext,
  EMPTY_ADDITIONAL_CONTEXT,
} from '../../domain/context/additionalContext.types';
import {applyProfilePrivacy} from '../../domain/context/additionalContextSelection';
import {resolveTaskGenerationContext} from '../../domain/context/resolveTaskGenerationContext';
import {buildPlanGenerationRequest} from '../../domain/plan/generationRequest';
import {savedSequenceFromFallbackPlan} from '../../domain/plan/fallbackSequence';
import {validateSequenceAgainstContext} from '../../domain/plan/validateSequence';
import {planGenerated} from '../../domain/analytics/analyticsEvents';
import {AdditionalContextSheet} from './AdditionalContextSheet';
import {
  GenerateSequenceRequest,
  RenderedTask,
  SavedSequence,
  TaskFeedbackReason,
  TaskHistory,
  TransportState,
} from '../../domain/sequence/sequence.types';
import {api, ApiError} from '../../services/backendApi';
import {logger} from '../../services/logger';
import * as repo from '../../storage/repositories';
import * as activityRepo from '../../storage/profileActivityRepository';
import {colors, spacing, type} from '../../theme';

type SequenceStackParamList = {
  Moment: undefined;
  Generating: undefined;
  Tasks: undefined;
  Unfinished: undefined;
  Peace: undefined;
  Safety: undefined;
  Error: undefined;
};

type SequenceNavigation = NativeStackNavigationProp<SequenceStackParamList>;

type Props = {
  crisisTypeId: string;
  crisisLabel: string;
  profile: SableProfile;
  /** Questionnaire v2 profile. Null when skipped, unmigrated, or unreadable. */
  preferenceProfile?: PreferenceProfile | null;
  history: TaskHistory;
  resume?: SavedSequence;
  onHistoryChange: (history: TaskHistory) => void;
  onEditMoment: () => void;
  onClose: () => void;
};

const Stack = createNativeStackNavigator<SequenceStackParamList>();

const FEEDBACK: Array<[TaskFeedbackReason, string]> = [
  ['unavailable', 'Unavailable'],
  ['too_awkward', 'Too awkward'],
  ['too_repetitive', 'Too repetitive'],
  ['too_difficult', 'Too difficult'],
  ['not_useful', 'Not useful'],
  ['other', 'Other'],
];
const PEACE_LINES = [
  'You made room between the feeling and the next action.',
  'This moment can end here.',
  'You chose a steadier next step.',
  'The next part of your day is yours.',
];

const transportFor = (location: string): TransportState =>
  ['travel', 'bus', 'train', 'car_passenger'].includes(location) ? 'moving' : 'none';

export function SequenceFlow({
  crisisTypeId,
  crisisLabel,
  profile,
  preferenceProfile = null,
  history,
  resume,
  onHistoryChange,
  onEditMoment,
  onClose,
}: Props) {
  const [painText, setPainText] = useState('');
  const [additionalContext, setAdditionalContext] = useState<AdditionalContext>(
    () => applyProfilePrivacy(EMPTY_ADDITIONAL_CONTEXT(), preferenceProfile),
  );
  const [requestBody, setRequestBody] = useState<GenerateSequenceRequest | null>(
    null,
  );
  const [sequence, setSequence] = useState<SavedSequence | undefined>(resume);
  const [writingValues, setWritingValues] = useState<Record<string, string>>({});
  const [writingOpen, setWritingOpen] = useState<Record<string, boolean>>({});
  const [feedbackTask, setFeedbackTask] = useState<string | null>(null);
  const [errorText, setErrorText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [updatingActionId, setUpdatingActionId] = useState<string | null>(null);
  const submissionRef = useRef(false);
  const resumeTrackedRef = useRef(false);

  useEffect(() => {
    if (!resume || resumeTrackedRef.current) return;
    resumeTrackedRef.current = true;
    logger.info('sequence_opened', {
      generation_source: resume.generationSource ?? 'saved_plan',
      prompt_version: resume.promptVersion ?? 'legacy_saved_sequence',
      sequence_id: resume.sequenceId,
      saved_plan: true,
      generated_at: resume.generatedAt ?? resume.savedAt,
    });
    const remembered = rememberDisplayedSequence(history, resume);
    repo
      .saveTaskHistory(remembered)
      .then(() => onHistoryChange(remembered))
      .catch(() => {});
    activityRepo.recordPlanResumed(resume).catch(() => {});
  }, [history, onHistoryChange, resume]);

  useEffect(() => {
    if (!resume) return;
    let active = true;
    api
      .sableSequence(resume.sequenceId)
      .then(response => {
        if (!active) return;
        const canonical = savedSequenceFromResponse(response, resume);
        setSequence(canonical);
        return repo.saveActiveSequence(canonical);
      })
      .catch(() => {
        // Keep the unexpired local cache available while offline. Every task
        // mutation remains server-first, so this cannot create false progress.
      });
    return () => {
      active = false;
    };
  }, [resume]);

  const completed = sequence?.tasks.filter(item => item.completed).length ?? 0;
  const unfinished = 3 - completed;
  const peaceLine = useMemo(
    () =>
      PEACE_LINES[
        (sequence?.sequenceId.length ?? crisisTypeId.length) % PEACE_LINES.length
      ],
    [crisisTypeId.length, sequence?.sequenceId.length],
  );

  /** Connection engine output for this session: IDs only, no raw text. */
  const resolvedContext = useMemo(
    () =>
      resolveTaskGenerationContext({
        profile: preferenceProfile,
        additionalContext,
        userSelectedMode: crisisTypeId,
      }),
    [additionalContext, crisisTypeId, preferenceProfile],
  );

  const buildRequest = (): GenerateSequenceRequest => {
    const locationId = additionalContext.location ?? '';
    const responsibilityId = additionalContext.nextResponsibility ?? '';
    return normalizeSequenceRequest({
      clientRequestId: newClientRequestId(),
      crisisTypeId,
      painText: effectivePainText(crisisLabel, painText),
      locationId: locationId || null,
      customLocationLabel:
        locationId === 'other'
          ? additionalContext.customValues?.locationOther
          : undefined,
      socialSettingId: additionalContext.peopleAround[0] ?? null,
      privacy:
        additionalContext.taskMustBePrivate === null
          ? null
          : additionalContext.taskMustBePrivate
            ? 'private'
            : 'public',
      transportState: transportFor(locationId),
      responsibilitySelectionId: responsibilityId || null,
      nextResponsibility: bindResponsibility(responsibilityId, ''),
      confirmedAffordanceIds: [],
      runtimeFactIds: [],
      resolvedContext: buildPlanGenerationRequest(
        crisisTypeId,
        effectivePainText(crisisLabel, painText),
        resolvedContext,
      ).resolved_context,
      compiledProfile: {
        version: profile.version,
        backgroundContext: profile.backgroundContext,
        optionalPreferences: profile.optionalPreferences,
        hardLimits: profile.hardLimits,
        selectedPositivePreferences: profile.selectedPositivePreferences ?? [],
        selectedContext: profile.selectedContext ?? [],
        selectedExclusionIds: profile.selectedExclusionIds ?? profile.blockedIds,
        personalWritingAuthorizationIds: profile.personalWritingAuthorizationIds,
        personalWritingBlocked: profile.personalWritingBlocked,
        responsibilityWritingAllowed: profile.responsibilityWritingAllowed,
        preferredWritingSurface: profile.preferredWritingSurface,
        preferredDuration: profile.preferredDuration,
      },
      boundedHistory: history,
    });
  };

  const resetTo = (navigation: SequenceNavigation, name: keyof SequenceStackParamList) =>
    navigation.reset({index: 0, routes: [{name}]});

  const rememberSequence = async (
    plan: SavedSequence,
    baseHistory: TaskHistory = history,
  ) => {
    const nextHistory = rememberDisplayedSequence(baseHistory, plan);
    await repo.saveTaskHistory(nextHistory);
    onHistoryChange(nextHistory);
    return nextHistory;
  };

  /**
   * Offline-safe path. The plan the user sees is built from the same resolved
   * context the model would have received, so a failed or unreachable
   * generation still produces three connected tasks instead of an error wall.
   */
  const applyFallbackPlan = async (
    navigation: SequenceNavigation,
    body: GenerateSequenceRequest,
  ) => {
    const saved = savedSequenceFromFallbackPlan({
      context: resolvedContext,
      crisisTypeId,
      originalInput: body.painText,
      additionalContext: {
        location_id: body.locationId,
        social_setting_id: body.socialSettingId,
        privacy: body.privacy,
        responsibility_selection_id: body.responsibilitySelectionId,
        next_responsibility: body.nextResponsibility,
      },
    });
    setPainText('');
    setSequence(saved);
    setRequestBody(null);
    setErrorText('');
    await repo.saveActiveSequence(saved).catch(() => {});
    await rememberSequence(saved).catch(() => {});
    logger.analytics(
      planGenerated(
        {
          note: saved.positiveLine,
          source: 'fallback',
          tasks: saved.tasks.map(task => ({
            slot: task.slot ?? 'settle_now',
            title: task.title ?? '',
            instruction: task.instruction,
            matchedContextIds: task.matchedContextIds ?? [],
            matchedPreferenceIds: task.matchedPreferenceIds,
            avoidedPreferenceIds: task.avoidedPreferenceIds ?? [],
            supportsNextResponsibility: task.supportsNextResponsibility === true,
          })),
        },
        resolvedContext,
      ),
    );
    await activityRepo.recordPlanStarted(saved).catch(() => {});
    resetTo(navigation, 'Tasks');
  };

  const generate = async (
    body: GenerateSequenceRequest,
    navigation: SequenceNavigation,
  ) => {
    if (submissionRef.current) return;
    const normalizedBody = normalizeSequenceRequest(body);
    submissionRef.current = true;
    setSubmitting(true);
    navigation.navigate('Generating');
    setErrorText('');
    setRequestBody(normalizedBody);
    try {
      if (localCrisisCheck(normalizedBody.painText ?? '').concern) {
        setPainText('');
        setRequestBody(null);
        resetTo(navigation, 'Safety');
        return;
      }
      if (isKnownDriving(normalizedBody.painText, normalizedBody.locationId)) {
        setPainText('');
        setRequestBody(null);
        resetTo(navigation, 'Safety');
        return;
      }
      const response = await api.generateSableSequence(normalizedBody);
      if (response.status === 'safety_hold') {
        setPainText('');
        setRequestBody(null);
        resetTo(navigation, 'Safety');
      } else if (response.status === 'failure') {
        logger.error('sequence_generation_failed', {
          reason_code: response.reasonCode,
        });
        await applyFallbackPlan(navigation, normalizedBody);
      } else {
        const saved = savedSequenceFromResponse(response);
        const check = validateSequenceAgainstContext(saved, resolvedContext);
        if (!check.valid) {
          logger.error('plan_rejected', {
            reason_code: check.reasons.join(','),
            generation_source: response.generationSource,
            sequence_id: response.sequenceId,
            slots: saved.tasks.map(task => task.slot ?? 'unset').join(','),
            carries_context_ids: saved.tasks.some(
              task => (task.matchedContextIds?.length ?? 0) > 0,
            ),
          });
          await applyFallbackPlan(navigation, normalizedBody);
          return;
        }
        setPainText('');
        setSequence(saved);
        setRequestBody(null);
        await repo.saveActiveSequence(saved);
        await rememberSequence(saved);
        logger.info('sequence_generated', {
          generation_source: response.generationSource,
          prompt_version: response.promptVersion,
          sequence_id: response.sequenceId,
          saved_plan: false,
          generated_at: response.generatedAt,
        });
        await activityRepo.recordPlanStarted(saved).catch(() => {});
        resetTo(navigation, 'Tasks');
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 422) {
        setErrorText(`Sable rejected one plan field: ${error.detail}`);
        navigation.replace('Error');
      } else {
        await applyFallbackPlan(navigation, normalizedBody);
      }
    } finally {
      submissionRef.current = false;
      setSubmitting(false);
    }
  };

  const updateSequence = async (next: SavedSequence) => {
    setSequence(next);
    try {
      await repo.saveActiveSequence(next);
      setErrorText('');
      return true;
    } catch {
      setErrorText(
        'The server saved this update, but the device cache could not refresh. It will reconcile when reopened.',
      );
      return true;
    }
  };

  const updateInputDisclosure = async (expanded: boolean) => {
    if (!sequence) return;
    const next = {
      ...sequence,
      uiState: {...sequence.uiState, inputExpanded: expanded},
      updatedAt: new Date().toISOString(),
    };
    setSequence(next);
    await repo.saveActiveSequence(next).catch(() => {});
  };

  const checkTask = async (
    task: SavedSequence['tasks'][number],
    value: boolean,
  ) => {
    if (
      !sequence ||
      task.taskStatus === 'rejected' ||
      task.completed === value ||
      updatingActionId
    ) {
      return;
    }
    setUpdatingActionId(task.actionId);
    setErrorText('');
    try {
      const response = value
        ? await api.completeSableAction(sequence.sequenceId, task.actionId)
        : await api.uncompleteSableAction(sequence.sequenceId, task.actionId);
      const next = savedSequenceFromResponse(response, sequence);
      if (await updateSequence(next)) {
        await activityRepo.recordTaskCompletion(next, task, value).catch(() => {});
      }
    } catch (error) {
      setErrorText(
        error instanceof ApiError && error.status === 0
          ? 'Reconnect before updating this step.'
          : 'Sable could not update this step. Try again.',
      );
    } finally {
      setUpdatingActionId(null);
    }
  };

  const saveWriting = async (task: RenderedTask) => {
    const text = writingValues[task.actionId]?.trim();
    if (!sequence || !text) return;
    setUpdatingActionId(task.actionId);
    try {
      await api.saveSableTaskWriting(sequence.sequenceId, task.actionId, text);
      const response = await api.completeSableAction(
        sequence.sequenceId,
        task.actionId,
      );
      const next = savedSequenceFromResponse(response, sequence);
      await repo.saveEncryptedVaultEntry({
        id: `vault-${sequence.sequenceId}-${task.actionId}`,
        sessionId: sequence.sessionId,
        sequenceId: sequence.sequenceId,
        taskId: task.actionId,
        taskType: task.writing.typeId ?? 'practical_note',
        entryType: 'embedded_writing',
        createdAt: new Date().toISOString(),
        mode: 'other',
        text,
      });
      setWritingValues(values => ({...values, [task.actionId]: ''}));
      setWritingOpen(values => ({...values, [task.actionId]: false}));
      await updateSequence(next);
      await activityRepo.recordTaskCompletion(next, task, true).catch(() => {});
    } catch {
      setErrorText('Sable could not save that writing. Reconnect and try again.');
    } finally {
      setUpdatingActionId(null);
    }
  };

  const recordHistory = async () => {
    if (!sequence) return;
    await rememberSequence(sequence);
  };

  const finish = async (navigation: SequenceNavigation) => {
    try {
      await recordHistory();
      if (sequence) {
        await api.changeSableSequenceStatus(sequence.sequenceId, 'close');
      }
      if (sequence?.tasks.every(task => task.completed)) {
        await activityRepo.recordPlanCompleted(sequence).catch(() => {});
      } else {
        await activityRepo.recordPlanInteraction().catch(() => {});
      }
      await repo.clearActiveSequence();
      resetTo(navigation, 'Peace');
    } catch {
      setErrorText('Sable could not close and save this session. Try again.');
      navigation.goBack();
    }
  };

  const dislike = async (
    actionId: string,
    navigation: SequenceNavigation,
    reason?: TaskFeedbackReason,
  ) => {
    if (!sequence?.regenerationToken || submissionRef.current) {
      setErrorText('This saved plan cannot be rebuilt. Start a new session to get new tasks.');
      return;
    }
    const next = {
      ...rememberDisplayedSequence(history, sequence),
      dislikedActionIds: [...new Set([...history.dislikedActionIds, actionId])],
    };
    submissionRef.current = true;
    setSubmitting(true);
    setErrorText('');
    try {
      await repo.saveTaskHistory(next);
      await activityRepo.recordTaskRejected(sequence, actionId).catch(() => {});
      onHistoryChange(next);
      setFeedbackTask(null);
      navigation.navigate('Generating');
      const response = await api.regenerateSableSequence(
        sequence.regenerationToken,
        actionId,
        reason,
      );
      if (response.status === 'safety_hold') {
        setPainText('');
        setRequestBody(null);
        resetTo(navigation, 'Safety');
        return;
      }
      if (response.status !== 'tasks') {
        setErrorText('Sable could not build a connected replacement plan.');
        navigation.goBack();
        return;
      }
      const rebuilt = savedSequenceFromResponse(response, {
        ...sequence,
        activityPlanId: activityRepo.activityPlanId(sequence),
      });
      await repo.saveActiveSequence(rebuilt);
      await rememberSequence(rebuilt, next);
      setSequence(rebuilt);
      resetTo(navigation, 'Tasks');
    } catch {
      setErrorText('Sable could not build a connected replacement plan. Try again.');
      navigation.goBack();
    } finally {
      submissionRef.current = false;
      setSubmitting(false);
    }
  };

  const closePlan = async () => {
    try {
      if (
        sequence &&
        ['closed', 'superseded', 'expired'].includes(sequence.planStatus)
      ) {
        await repo.clearActiveSequence();
        onClose();
        return;
      }
      if (sequence) {
        const response = await api.changeSableSequenceStatus(
          sequence.sequenceId,
          'save',
        );
        await updateSequence(savedSequenceFromResponse(response, sequence));
      }
      await activityRepo.recordPlanInteraction().catch(() => {});
      onClose();
    } catch {
      setErrorText('Sable could not save this plan for later. Try again.');
    }
  };

  return (
    <Stack.Navigator
      initialRouteName={resume ? 'Tasks' : 'Moment'}
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        gestureEnabled: true,
        fullScreenGestureEnabled: true,
        contentStyle: {backgroundColor: colors.ink},
      }}
    >
      <Stack.Screen name="Moment">
        {props => (
          <MomentScreen
            crisisTypeId={crisisTypeId}
            crisisLabel={crisisLabel}
            painText={painText}
            setPainText={setPainText}
            preferenceProfile={preferenceProfile}
            additionalContext={additionalContext}
            setAdditionalContext={setAdditionalContext}
            submitting={submitting}
            onEditMoment={onEditMoment}
            onContinue={() => generate(buildRequest(), props.navigation)}
          />
        )}
      </Stack.Screen>
      <Stack.Screen
        name="Generating"
        options={{gestureEnabled: false, animation: 'fade'}}
        component={GeneratingScreen}
      />
      <Stack.Screen name="Tasks" options={{gestureEnabled: false}}>
        {props => (
          <TasksScreen
            sequence={sequence}
            completed={completed}
            unfinished={unfinished}
            errorText={errorText}
            writingValues={writingValues}
            writingOpen={writingOpen}
            feedbackTask={feedbackTask}
            updatingActionId={updatingActionId}
            setWritingValues={setWritingValues}
            setWritingOpen={setWritingOpen}
            setFeedbackTask={setFeedbackTask}
            onCheck={checkTask}
            onSaveWriting={saveWriting}
            onDislike={(actionId, reason) =>
              dislike(actionId, props.navigation, reason)
            }
            onContinue={() => {
              if (unfinished) props.navigation.navigate('Unfinished');
              else finish(props.navigation);
            }}
            onClose={closePlan}
            onInputDisclosureChange={updateInputDisclosure}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="Unfinished">
        {props => (
          <UnfinishedScreen
            unfinished={unfinished}
            onBack={() => props.navigation.goBack()}
            onClose={closePlan}
            onFinish={() => finish(props.navigation)}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="Peace" options={{gestureEnabled: false}}>
        {() => <PeaceScreen peaceLine={peaceLine} onClose={onClose} />}
      </Stack.Screen>
      <Stack.Screen name="Safety" options={{gestureEnabled: false}}>
        {() => <SafetyScreen onClose={onClose} />}
      </Stack.Screen>
      <Stack.Screen name="Error">
        {props => (
          <ErrorScreen
            errorText={errorText}
            submitting={submitting}
            canRetry={!!requestBody}
            onRetry={() => requestBody && generate(requestBody, props.navigation)}
            onUpdate={() => props.navigation.popToTop()}
            onClose={onClose}
          />
        )}
      </Stack.Screen>
    </Stack.Navigator>
  );
}

type MomentScreenProps = {
  crisisTypeId: string;
  crisisLabel: string;
  painText: string;
  setPainText: (value: string) => void;
  preferenceProfile: PreferenceProfile | null;
  additionalContext: AdditionalContext;
  setAdditionalContext: (context: AdditionalContext) => void;
  submitting: boolean;
  onEditMoment: () => void;
  onContinue: () => void;
};

function MomentScreen(props: MomentScreenProps) {
  const inputRef = useRef<TextInput>(null);
  const otherMoment = props.crisisTypeId === 'other';
  const canContinue = canContinueMoment(props.crisisTypeId, props.painText);
  return (
    <Screen
      floatingFooter={
        <Button
          disabled={!canContinue}
          loading={props.submitting}
          onPress={props.onContinue}
        >
          {props.submitting ? 'Building your plan…' : 'Continue'}
        </Button>
      }
    >
      <ScreenHeader
        title="Your moment"
        onBack={props.onEditMoment}
        backLabel="Back to moments"
      />
      <View style={styles.preview}>
        <View style={styles.flex}>
          <Label>Selected moment</Label>
          <Body>{props.crisisLabel}</Body>
        </View>
        <IconButton label="Edit moment" onPress={props.onEditMoment} />
      </View>
      <Title>What happened?</Title>
      <Body muted>
        {otherMoment
          ? 'Describe what is happening right now.'
          : 'Add details if you want a more personalized plan.'}
      </Body>
      <View style={styles.inputSpacer} />
      <Input
        ref={inputRef}
        multiline
        maxLength={500}
        value={props.painText}
        onChangeText={props.setPainText}
        placeholder={
          otherMoment
            ? 'Tell Sable what happened or what brought this feeling up'
            : 'Add any detail that could help personalize your plan (optional)'
        }
      />
      <Text style={styles.count}>{props.painText.length}/500</Text>
      {otherMoment && props.painText.trim() ? (
        <View style={styles.textPreview}>
          <Body>{props.painText.trim()}</Body>
          <IconButton label="Edit description" onPress={() => inputRef.current?.focus()} />
        </View>
      ) : null}

      <View style={styles.contextSheet}>
        <AdditionalContextSheet
          profile={props.preferenceProfile}
          context={props.additionalContext}
          onChange={props.setAdditionalContext}
        />
      </View>
    </Screen>
  );
}

function GeneratingScreen() {
  return (
    <Screen scroll={false}>
      <View style={styles.center}>
        <ActivityIndicator color={colors.mute} />
        <Title>Building a suitable plan.</Title>
        <Body muted>Sable is checking safety, fit, and sequence order.</Body>
      </View>
    </Screen>
  );
}

function TasksScreen({
  sequence,
  completed,
  unfinished,
  errorText,
  writingValues,
  writingOpen,
  feedbackTask,
  updatingActionId,
  setWritingValues,
  setWritingOpen,
  setFeedbackTask,
  onCheck,
  onSaveWriting,
  onDislike,
  onContinue,
  onClose,
  onInputDisclosureChange,
}: {
  sequence?: SavedSequence;
  completed: number;
  unfinished: number;
  errorText: string;
  writingValues: Record<string, string>;
  writingOpen: Record<string, boolean>;
  feedbackTask: string | null;
  updatingActionId: string | null;
  setWritingValues: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setWritingOpen: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setFeedbackTask: (value: string | null) => void;
  onCheck: (task: SavedSequence['tasks'][number], value: boolean) => void;
  onSaveWriting: (task: RenderedTask) => void;
  onDislike: (actionId: string, reason?: TaskFeedbackReason) => void;
  onContinue: () => void;
  onClose: () => void;
  onInputDisclosureChange: (expanded: boolean) => void;
}) {
  if (
    sequence &&
    ['closed', 'superseded', 'expired'].includes(sequence.planStatus)
  ) {
    return (
      <Screen>
        <ScreenHeader title="Your plan" onBack={onClose} backLabel="Close" />
        <Title>This plan is no longer current.</Title>
        <Body muted>
          It may have expired or been replaced from another Sable session.
        </Body>
        <Button onPress={onClose}>Close</Button>
      </Screen>
    );
  }
  return (
    <Screen>
      <ScreenHeader
        title="Your plan"
        onBack={onClose}
        backLabel="Save and close"
      />
      <Title compact>{sequence?.positiveLine ?? ''}</Title>
      {sequence?.note ? <Body muted>{sequence.note}</Body> : null}
      {sequence ? (
        <OriginalInputCard
          text={sequence.originalInput}
          expanded={sequence.uiState?.inputExpanded === true}
          onExpandedChange={onInputDisclosureChange}
          additionalContext={sequence.additionalContext}
        />
      ) : null}
      {/* {sequence ? (
        <SelectedContextSummary context={sequence.additionalContext} />
      ) : null} */}
      {/* {sequence?.positiveLine ? (
        <View style={styles.groundingLineBlock}>
          <Label>FOR THIS MOMENT</Label>
          <Text style={styles.groundingLine}>{sequence.positiveLine}</Text>
        </View>
      ) : null} */}
      {sequence?.tasks.map((task, index) => (
        <View key={task.actionId} style={styles.taskCard}>
          <View style={styles.taskHeader}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{checked: task.completed}}
              disabled={task.taskStatus === 'rejected' || updatingActionId !== null}
              onPress={() => {
                Keyboard.dismiss();
                onCheck(task, !task.completed);
              }}
              style={[
                styles.check,
                task.completed && styles.checkDone,
                updatingActionId === task.actionId && styles.checkBusy,
              ]}
            >
              <Text style={styles.checkText}>{task.completed ? '✓' : ''}</Text>
            </Pressable>
            <View style={styles.taskText}>
              <Label>{index + 1}. {task.stage}</Label>
              <Text style={[styles.instruction, task.completed && styles.done]}>
                {task.instruction}
              </Text>
            </View>
          </View>
          <View style={styles.doneWhen}>
            <Label>Done when</Label>
            <Body muted>{task.doneWhen}</Body>
          </View>
          <WritingControl
            task={task}
            open={!!writingOpen[task.actionId]}
            value={writingValues[task.actionId] ?? ''}
            onToggle={() =>
              setWritingOpen(value => ({
                ...value,
                [task.actionId]: !value[task.actionId],
              }))
            }
            onChange={value =>
              setWritingValues(values => ({...values, [task.actionId]: value}))
            }
            onSave={() => onSaveWriting(task)}
            busy={updatingActionId === task.actionId}
          />
          <Pressable
            accessibilityRole="button"
            disabled={task.completed || updatingActionId !== null}
            onPress={() => {
              Keyboard.dismiss();
              setFeedbackTask(task.actionId);
            }}
            style={[styles.feedback, task.completed && styles.disabledFeedback]}
          >
            <Text style={styles.feedbackText}>Not for me</Text>
          </Pressable>
          {feedbackTask === task.actionId ? (
            <View style={styles.feedbackReasons}>
              <Label>What did not fit? (optional)</Label>
              {FEEDBACK.map(([reason, label]) => (
                <Pressable
                  key={reason}
                  onPress={() => {
                    Keyboard.dismiss();
                    onDislike(task.actionId, reason);
                  }}
                  style={styles.reason}
                >
                  <Text style={styles.reasonText}>{label}</Text>
                </Pressable>
              ))}
              <Pressable
                onPress={() => {
                  Keyboard.dismiss();
                  onDislike(task.actionId);
                }}
                style={styles.reason}
              >
                <Text style={styles.reasonText}>Skip reason</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ))}      
      {errorText ? (
        <Text accessibilityRole="alert" style={styles.error}>{errorText}</Text>
      ) : null}
      <Button disabled={completed < 1} onPress={onContinue}>
        {unfinished ? 'Continue' : 'Finish'}
      </Button>
      <Button secondary onPress={onClose}>Save for later</Button>
    </Screen>
  );
}

function UnfinishedScreen({
  unfinished,
  onBack,
  onClose,
  onFinish,
}: {
  unfinished: number;
  onBack: () => void;
  onClose: () => void;
  onFinish: () => void;
}) {
  return (
    <Screen>
      <ScreenHeader title="Your plan" onBack={onBack} backLabel="Back to plan" />
      <Title>You still have {unfinished} unfinished {unfinished === 1 ? 'step' : 'steps'}.</Title>
      <Body muted>Choose what fits this moment. There is no penalty for stopping.</Body>
      <Button onPress={onBack}>Keep going</Button>
      <Button secondary onPress={onClose}>Save for later</Button>
      <Button secondary onPress={onFinish}>Finish session</Button>
    </Screen>
  );
}

function PeaceScreen({peaceLine, onClose}: {peaceLine: string; onClose: () => void}) {
  return (
    <Screen>
      <View style={styles.center}>
        <Label>Session closed</Label>
        <Text style={styles.peace}>{peaceLine}</Text>
      </View>
      <Button onPress={onClose}>Close Sable</Button>
    </Screen>
  );
}

function SafetyScreen({onClose}: {onClose: () => void}) {
  return (
    <Screen>
      <ScreenHeader title="Safety first" />
      <Title>Sable cannot build normal tasks for this moment.</Title>
      <Body muted>
        Stop driving or operating equipment before using Sable. If you may be in
        immediate danger or may hurt yourself or someone else, contact local
        emergency services or a trusted person who can stay with you now.
      </Body>
      <Button onPress={onClose}>Close Sable</Button>
    </Screen>
  );
}

function ErrorScreen({
  errorText,
  submitting,
  canRetry,
  onRetry,
  onUpdate,
  onClose,
}: {
  errorText: string;
  submitting: boolean;
  canRetry: boolean;
  onRetry: () => void;
  onUpdate: () => void;
  onClose: () => void;
}) {
  return (
    <Screen>
      <ScreenHeader
        title="Your plan"
        onBack={onUpdate}
        backLabel="Back to details"
      />
      <Title>A suitable plan was not created.</Title>
      <Body muted>{errorText}</Body>
      <Button disabled={!canRetry || submitting} onPress={onRetry}>Try again</Button>
      <Button secondary onPress={onUpdate}>Update details</Button>
      <Button secondary onPress={onClose}>Close</Button>
    </Screen>
  );
}

function IconButton({label, onPress}: {label: string; onPress: () => void}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={10}
      onPress={() => {
        Keyboard.dismiss();
        onPress();
      }}
      style={styles.iconButton}
    >
      <SableIcon name="writing" size={18} color={colors.mute} />
    </Pressable>
  );
}

function OriginalInputCard({
  text,
  expanded,
  onExpandedChange,
  additionalContext
}: {
  text: string;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  additionalContext: Record<string, unknown>;
}) {
  return (
    <DisclosureCard
      label="YOUR INPUT"
      emoji="💬"
      expanded={expanded}
      collapsedHeight={64}
      compact
      onToggle={() => onExpandedChange(!expanded)}
    >
      <Text selectable style={styles.originalInput}>{text}</Text>
      {additionalContext ? (
        <SelectedContextSummary context={additionalContext} />
      ) : null}
    </DisclosureCard>
  );
}

function SelectedContextSummary({
  context,
}: {
  context: Record<string, unknown>;
}) {
  const labels = selectedAdditionalContextLabels(context);
  if (!labels.length) return null;
  return (
    <View style={styles.selectedContextSummary}>
      {/* <Label>SELECTED CONTEXT</Label> */}
      <Text style={styles.selectedContextText}>{labels.join(' · ')}</Text>
    </View>
  );
}


function WritingControl({
  task,
  open,
  value,
  onToggle,
  onChange,
  onSave,
  busy,
}: {
  task: RenderedTask;
  open: boolean;
  value: string;
  onToggle: () => void;
  onChange: (value: string) => void;
  onSave: () => void;
  busy: boolean;
}) {
  if (task.writing.mode === 'none' || task.writing.mode === 'external') return null;
  if (task.writing.mode === 'handwriting_only') {
    return <Body muted>Complete this by hand, then check the step manually.</Body>;
  }
  const optional = task.writing.mode === 'paper_optional_digital';
  if (optional && !open) {
    return <Button secondary onPress={onToggle}>Type here instead</Button>;
  }
  return (
    <View style={styles.writing}>
      {optional ? <Body muted>Or save a private digital version.</Body> : null}
      <Input
        multiline
        maxLength={300}
        value={value}
        onChangeText={onChange}
        placeholder="Saved securely to your Sable Vault"
      />
      <Text style={styles.count}>{value.length}/300</Text>
      <Button disabled={!value.trim() || busy} onPress={onSave}>
        {busy ? 'Saving…' : 'Save to Vault'}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  center: {flex: 1, justifyContent: 'center', gap: 12},
  bottom: {marginTop: spacing.xl},
  count: {fontSize: 12, color: colors.faint, textAlign: 'right', marginTop: 8},
  preview: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderColor: colors.line,
    paddingBottom: spacing.md,
    marginBottom: spacing.lg,
  },
  textPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
    padding: spacing.md,
    borderRadius: 16,
    backgroundColor: colors.warm,
    marginTop: spacing.md,
  },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  additionalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
  },
  inputSpacer: {paddingBottom: spacing.sm},
  contextSheet: {marginTop: spacing.lg},
  pillSection: {marginTop: spacing.lg},
  pillRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 9},
  inlineInput: {marginTop: spacing.md},
  originalInput: {...type.body, color: colors.mute, paddingBottom: spacing.sm},
  selectedContextSummary: {marginTop: spacing.sm},
  selectedContextText: {...type.body, color: colors.mute},
  groundingLineBlock: {marginTop: spacing.md, marginBottom: 4, gap: 6},
  groundingLine: {...type.body, color: colors.bone},
  peace: {...type.heading, color: colors.bone},
  taskCard: {
    borderTopWidth: 1,
    borderColor: colors.line,
    paddingVertical: spacing.md,
  },
  taskHeader: {flexDirection: 'row', gap: 14},
  taskText: {flex: 1},
  check: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkDone: {backgroundColor: colors.bone, borderColor: colors.bone},
  checkBusy: {opacity: 0.45},
  checkText: {color: colors.ink, fontWeight: '700'},
  instruction: {...type.body, color: colors.bone},
  done: {color: colors.mute, textDecorationLine: 'line-through'},
  doneWhen: {marginLeft: 44, marginTop: 12},
  feedback: {marginLeft: 44, minHeight: 44, justifyContent: 'center'},
  feedbackText: {fontSize: 13, color: colors.mute, textDecorationLine: 'underline'},
  disabledFeedback: {opacity: 0.4},
  feedbackReasons: {marginLeft: 44, marginTop: 8},
  reason: {minHeight: 40, justifyContent: 'center'},
  reasonText: {color: colors.mute},
  writing: {marginLeft: 44, marginTop: 12},
  error: {color: colors.bone, marginTop: spacing.md},
});
