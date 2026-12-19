/* eslint-disable react/no-unstable-nested-components */
import React, {useCallback, useEffect, useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {createBottomTabNavigator} from '@react-navigation/bottom-tabs';
import {useFocusEffect} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';

import {
  Body,
  Button,
  Label,
  Screen,
  ScreenHeader,
  ScreenSafeAreaProvider,
  Title,
} from '../components/primitives';
import {SableIcon} from '../components/SableIcon';
import {compileSableProfile} from '../domain/questionnaire/compileProfile';
import {labelForOptionId} from '../domain/questionnaire/questionnaireConfig';
import {
  EMPTY_QUESTIONNAIRE_PROFILE,
  QuestionnaireProfile,
  SableProfile,
} from '../domain/questionnaire/questionnaire.types';
import {EMPTY_TASK_HISTORY, SavedSequence, TaskHistory} from '../domain/sequence/sequence.types';
import {SABLE_MOMENTS} from '../domain/sequence/momentRequest';
import {
  isUnexpiredCurrentPlan,
  savedSequenceFromResponse,
} from '../domain/sequence/sequenceResponse';
import {api, ApiError} from '../services/backendApi';
import * as repo from '../storage/repositories';
import * as activityRepo from '../storage/profileActivityRepository';
import {colors, spacing} from '../theme';
import {QuestionnaireFlow} from './onboarding/QuestionnaireFlow';
import {QuestionnaireV2Flow} from './onboarding/QuestionnaireV2Flow';
import {SequenceFlow} from './sequence/SequenceFlow';
import {ProfileActivityScreen} from './profile/ProfileActivityScreen';
import {ProfilePreferenceSummary} from './profile/ProfilePreferenceSummary';
import {
  EMPTY_PREFERENCE_PROFILE,
  PreferenceProfile,
} from '../domain/profile/preferenceProfile.types';
import {logger} from '../services/logger';
import {useProfileActivity} from '../hooks/useProfileActivity';

type TabList = {Home: undefined; Vault: undefined; Profile: undefined};
type VaultStackParamList = {VaultOverview: undefined; SavedSequences: undefined};
type ProductStackParamList = {
  Main: undefined;
  Categories: undefined;
  ActiveConflict: {crisisId?: string; crisisLabel?: string};
  Sequence: {crisisId: string; crisisLabel: string; resume?: SavedSequence};
  Settings: undefined;
  Privacy: undefined;
  DeleteData: undefined;
  EditQuestionnaire: {retake: boolean};
  PreferenceSummary: undefined;
  PreferenceQuestionnaire: {retake: boolean};
};

const Tab = createBottomTabNavigator<TabList>();
const VaultStack = createNativeStackNavigator<VaultStackParamList>();
const ProductStack = createNativeStackNavigator<ProductStackParamList>();

export function ProductApp({
  initialQuestionnaire,
  initialProfile,
  onLogout,
  onDataDeleted,
}: {
  initialQuestionnaire: QuestionnaireProfile;
  initialProfile: SableProfile;
  onLogout: () => void;
  onDataDeleted: () => void;
}) {
  const [questionnaire, setQuestionnaire] = useState(initialQuestionnaire);
  const [profile, setProfile] = useState(initialProfile);
  const [preferenceProfile, setPreferenceProfile] =
    useState<PreferenceProfile | null>(null);
  const [history, setHistory] = useState<TaskHistory>(EMPTY_TASK_HISTORY);
  const [activeSequence, setActiveSequence] = useState<SavedSequence>();
  const currentPlan =
    activeSequence && isUnexpiredCurrentPlan(activeSequence)
      ? activeSequence
      : undefined;

  const refresh = useCallback(async () => {
    setHistory(await repo.getTaskHistory());
    // Null here is a valid state: it means "show the user every option".
    setPreferenceProfile(await repo.getPreferenceProfile());
    const local = await repo.getActiveSequence();
    if (local && isUnexpiredCurrentPlan(local)) setActiveSequence(local);
    try {
      const current = await api.currentSableSequence();
      if (current) {
        const canonical = savedSequenceFromResponse(current, local);
        await repo.saveActiveSequence(canonical);
        setActiveSequence(canonical);
      } else if (local?.planStatus === 'saved') {
        setActiveSequence(local);
      } else {
        await repo.clearActiveSequence();
        setActiveSequence(undefined);
      }
    } catch {
      if (!local || !isUnexpiredCurrentPlan(local)) {
        setActiveSequence(local?.planStatus === 'saved' ? local : undefined);
      }
    }
  }, []);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  return (
    <ProductStack.Navigator
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        gestureEnabled: true,
        fullScreenGestureEnabled: true,
        contentStyle: {backgroundColor: colors.ink},
      }}
    >
        <ProductStack.Screen name="Main">
          {props => (
            <MainTabs
              activeSequence={activeSequence}
              currentPlan={currentPlan}
              onStart={() =>
                currentPlan
                  ? props.navigation.navigate('ActiveConflict', {})
                  : props.navigation.navigate('Categories')
              }
              onContinue={sequence =>
                props.navigation.navigate('Sequence', {
                  crisisId: 'saved',
                  crisisLabel: 'Saved plan',
                  resume: sequence,
                })
              }
              onRefresh={refresh}
              onSettings={() => props.navigation.navigate('Settings')}
            />
          )}
        </ProductStack.Screen>
        <ProductStack.Screen name="Categories">
          {props => (
            <CategoriesScreen
              onBack={() => props.navigation.goBack()}
              onChoose={(crisisId, crisisLabel) => {
                props.navigation.navigate('Sequence', {crisisId, crisisLabel});
              }}
            />
          )}
        </ProductStack.Screen>
        <ProductStack.Screen name="ActiveConflict">
          {props => (
            <ActiveConflictScreen
              activeSequence={currentPlan}
              onBack={() => props.navigation.goBack()}
              onContinue={() => {
                if (!currentPlan) return;
                props.navigation.replace('Sequence', {
                  crisisId: 'saved',
                  crisisLabel: 'Saved plan',
                  resume: currentPlan,
                });
              }}
              onStartNew={async () => {
                if (currentPlan) {
                  await api.changeSableSequenceStatus(
                    currentPlan.sequenceId,
                    'supersede',
                  );
                }
                await repo.clearActiveSequence();
                setActiveSequence(undefined);
                if (props.route.params.crisisId && props.route.params.crisisLabel) {
                  props.navigation.replace('Sequence', {
                    crisisId: props.route.params.crisisId,
                    crisisLabel: props.route.params.crisisLabel,
                  });
                } else {
                  props.navigation.replace('Categories');
                }
              }}
            />
          )}
        </ProductStack.Screen>
        <ProductStack.Screen name="Sequence">
          {props => (
            <SequenceFlow
              crisisTypeId={props.route.params.crisisId}
              crisisLabel={props.route.params.crisisLabel}
              profile={profile}
              preferenceProfile={preferenceProfile}
              history={history}
              resume={props.route.params.resume}
              onHistoryChange={setHistory}
              onEditMoment={() => props.navigation.goBack()}
              onClose={() => {
                refresh()
                  .catch(() => {})
                  .finally(() => props.navigation.popToTop());
              }}
            />
          )}
        </ProductStack.Screen>
        <ProductStack.Screen name="Settings">
          {props => (
            <SettingsOverviewScreen
              questionnaire={questionnaire}
              profile={profile}
              onBack={() => props.navigation.goBack()}
              onEdit={() => props.navigation.navigate('PreferenceSummary')}
              onRetake={() =>
                props.navigation.navigate('PreferenceQuestionnaire', {
                  retake: true,
                })
              }
              onEditTaskFilters={() =>
                props.navigation.navigate('EditQuestionnaire', {retake: false})
              }
              onResponsibilityWritingChange={async allowed => {
                const next = {...profile, responsibilityWritingAllowed: allowed};
                await repo.saveCompiledProfile(next);
                setProfile(next);
              }}
              onPrivacy={() => props.navigation.navigate('Privacy')}
              onLogout={onLogout}
            />
          )}
        </ProductStack.Screen>
        <ProductStack.Screen name="Privacy">
          {props => (
            <PrivacyScreen
              onBack={() => props.navigation.goBack()}
              onDeleteData={() => props.navigation.navigate('DeleteData')}
              onRefresh={refresh}
            />
          )}
        </ProductStack.Screen>
        <ProductStack.Screen name="DeleteData">
          {props => (
            <DeleteDataScreen
              onBack={() => props.navigation.goBack()}
              onRefresh={refresh}
              onDataDeleted={onDataDeleted}
            />
          )}
        </ProductStack.Screen>
        <ProductStack.Screen
          name="EditQuestionnaire"
          options={{fullScreenGestureEnabled: false}}
        >
          {props => {
            const source = props.route.params.retake
              ? EMPTY_QUESTIONNAIRE_PROFILE()
              : {...questionnaire, currentQuestionIndex: 0};
            return (
              <QuestionnaireFlow
                initialProfile={source}
                onCancel={() => props.navigation.goBack()}
                onPersist={async next => {
                  if (props.route.params.retake) return;
                  const compiled = compileSableProfile(next);
                  compiled.responsibilityWritingAllowed =
                    profile.responsibilityWritingAllowed;
                  await repo.saveQuestionnaireProfile(next);
                  await repo.saveCompiledProfile(compiled);
                  setQuestionnaire(next);
                  setProfile(compiled);
                }}
                onComplete={async next => {
                  const compiled = compileSableProfile(next);
                  compiled.responsibilityWritingAllowed =
                    profile.responsibilityWritingAllowed;
                  await repo.saveQuestionnaireProfile(next);
                  await repo.saveCompiledProfile(compiled);
                  setQuestionnaire(next);
                  setProfile(compiled);
                  props.navigation.goBack();
                }}
              />
            );
          }}
        </ProductStack.Screen>
        <ProductStack.Screen name="PreferenceSummary">
          {props => (
            <ProfilePreferenceSummary
              profile={preferenceProfile ?? EMPTY_PREFERENCE_PROFILE()}
              onBack={() => props.navigation.goBack()}
              onEditSection={() =>
                props.navigation.navigate('PreferenceQuestionnaire', {
                  retake: false,
                })
              }
              onDone={() => props.navigation.goBack()}
              doneLabel="Done"
            />
          )}
        </ProductStack.Screen>
        <ProductStack.Screen
          name="PreferenceQuestionnaire"
          options={{fullScreenGestureEnabled: false}}
        >
          {props => (
            <QuestionnaireV2Flow
              initialProfile={
                props.route.params.retake
                  ? EMPTY_PREFERENCE_PROFILE()
                  : (preferenceProfile ?? EMPTY_PREFERENCE_PROFILE())
              }
              onPersist={async next => {
                await repo.savePreferenceProfile(next);
                setPreferenceProfile(next);
              }}
              onComplete={() => props.navigation.popToTop()}
              onSkipAll={() => props.navigation.goBack()}
              onTrack={event => logger.analytics(event)}
            />
          )}
        </ProductStack.Screen>
    </ProductStack.Navigator>
  );
}

function MainTabs({
  activeSequence,
  currentPlan,
  onStart,
  onContinue,
  onRefresh,
  onSettings,
}: {
  activeSequence?: SavedSequence;
  currentPlan?: SavedSequence;
  onStart: () => void;
  onContinue: (sequence: SavedSequence) => void;
  onRefresh: () => Promise<void>;
  onSettings: () => void;
}) {
  return (
    <ScreenSafeAreaProvider includeBottom={false}>
      <Tab.Navigator screenOptions={tabOptions}>
        <Tab.Screen
          name="Home"
          options={{
            tabBarIcon: ({color}) => <SableIcon name="home" color={color} size={22} />,
          }}
        >
          {() => (
            <HomeScreen
              activeSequence={currentPlan}
              onStart={onStart}
              onContinue={onContinue}
            />
          )}
        </Tab.Screen>
        <Tab.Screen
          name="Vault"
          options={{
            tabBarIcon: ({color}) => <SableIcon name="database" color={color} size={22} />,
          }}
        >
          {() => (
            <VaultNavigator
              activeSequence={activeSequence}
              onRefresh={onRefresh}
            />
          )}
        </Tab.Screen>
        <Tab.Screen
          name="Profile"
          options={{
            tabBarIcon: ({color}) => <SableIcon name="profile" color={color} size={22} />,
          }}
        >
          {() => (
            <ProfileActivityRoute onSettings={onSettings} />
          )}
        </Tab.Screen>
      </Tab.Navigator>
    </ScreenSafeAreaProvider>
  );
}

function CategoriesScreen({
  onBack,
  onChoose,
}: {
  onBack: () => void;
  onChoose: (id: string, label: string) => void;
}) {
  return (
    <Screen>
      <ScreenHeader title="Right now" onBack={onBack} backLabel="Back to home" />
      <Title>What kind of moment is this?</Title>
      <Body muted>Select the closest match. You can add details next.</Body>
      <View style={styles.list}>
        {SABLE_MOMENTS.map(([id, label]) => (
          <Pressable
            accessibilityRole="button"
            key={id}
            style={styles.row}
            onPress={() => onChoose(id, label)}
          >
            <Body>{label}</Body>
            <SableIcon name="chevron" color={colors.faint} />
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

function ActiveConflictScreen({
  activeSequence,
  onBack,
  onContinue,
  onStartNew,
}: {
  activeSequence?: SavedSequence;
  onBack: () => void;
  onContinue: () => void;
  onStartNew: () => void;
}) {
  return (
    <Screen>
      <ScreenHeader title="Your plan" onBack={onBack} backLabel="Back to home" />
      <Title>You already have a plan waiting.</Title>
      <Body muted>Continue it, or start fresh for what is happening now.</Body>
      <Button disabled={!activeSequence} onPress={onContinue}>
        Continue current plan
      </Button>
      <Button secondary onPress={onStartNew}>Start a new plan</Button>
    </Screen>
  );
}

function HomeScreen({
  activeSequence,
  onStart,
  onContinue,
}: {
  activeSequence?: SavedSequence;
  onStart: () => void;
  onContinue: (sequence: SavedSequence) => void;
}) {
  return (
    <Screen>
      <View style={styles.hero}>
        <Text style={styles.brand}>SABLE</Text>
        <Title>A steadier next step.</Title>
        <Body muted>
          Describe a breakup-related trigger and get three connected actions.
        </Body>
      </View>
      {activeSequence ? (
        <View style={styles.savedCard}>
          <Label>YOUR CURRENT PLAN</Label>
          <Body>
            Three steps created {relativeCreatedAt(activeSequence.generatedAt)}.
          </Body>
          <Button secondary onPress={() => onContinue(activeSequence)}>
            Continue your plan
          </Button>
        </View>
      ) : null}
      <View style={styles.bottom}>
        <Button onPress={onStart}>I need Sable</Button>
      </View>
    </Screen>
  );
}

function VaultNavigator({
  activeSequence,
  onRefresh,
}: {
  activeSequence?: SavedSequence;
  onRefresh: () => Promise<void>;
}) {
  return (
    <VaultStack.Navigator screenOptions={nestedStackOptions}>
      <VaultStack.Screen name="VaultOverview">
        {props => (
          <VaultOverviewScreen
            activeSequence={activeSequence}
            onOpenSaved={() => props.navigation.navigate('SavedSequences')}
          />
        )}
      </VaultStack.Screen>
      <VaultStack.Screen name="SavedSequences">
        {props => (
          <SavedSequencesScreen
            activeSequence={activeSequence}
            onBack={() => props.navigation.goBack()}
            onRefresh={onRefresh}
          />
        )}
      </VaultStack.Screen>
    </VaultStack.Navigator>
  );
}

function VaultOverviewScreen({
  activeSequence,
  onOpenSaved,
}: {
  activeSequence?: SavedSequence;
  onOpenSaved: () => void;
}) {
  const [entries, setEntries] = useState<repo.VaultEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => setEntries(await repo.listVault()), []);
  useFocusEffect(
    useCallback(() => {
      load().catch(() => {});
    }, [load]),
  );

  return (
    <Screen>
      <ScreenHeader title="Vault" />
      <Title>Private writing.</Title>
      <Body muted>
        Only writing you intentionally save appears here. It is stored securely
        by Sable and is never sent to Luna for plan generation.
      </Body>
      <Pressable style={styles.row} onPress={onOpenSaved}>
        <Body>Saved sequences</Body>
        <Text style={styles.meta}>{activeSequence ? '1 active' : 'None'}</Text>
      </Pressable>
      {!entries.length ? (
        <View style={styles.empty}><Body muted>No saved writing yet.</Body></View>
      ) : (
        entries.map(entry => (
          <View key={entry.id} style={styles.entry}>
            <Label>{entry.taskType?.replace(/_/g, ' ') ?? 'Saved writing'}</Label>
            <Body>{entry.text}</Body>
            <Text style={styles.meta}>{new Date(entry.createdAt).toLocaleString()}</Text>
            <Pressable
              style={styles.deleteLink}
              onPress={async () => {
                if (entry.sequenceId && entry.taskId) {
                  try {
                    await api.deleteSableTaskWriting(entry.sequenceId, entry.taskId);
                  } catch (error) {
                    if (!(error instanceof ApiError) || error.status !== 404) throw error;
                  }
                }
                await repo.deleteVaultEntry(entry.id);
                await load();
              }}
            >
              <Text style={styles.deleteText}>Delete entry</Text>
            </Pressable>
          </View>
        ))
      )}
      {entries.length ? (
        <Button
          disabled={busy}
          secondary
          onPress={async () => {
            setBusy(true);
            await api.deleteSableVault();
            await repo.deleteVault();
            await load();
            setBusy(false);
          }}
        >
          Delete Vault
        </Button>
      ) : null}
    </Screen>
  );
}

function SavedSequencesScreen({
  activeSequence,
  onBack,
  onRefresh,
}: {
  activeSequence?: SavedSequence;
  onBack: () => void;
  onRefresh: () => Promise<void>;
}) {
  return (
    <Screen>
      <ScreenHeader
        title="Saved sequences"
        onBack={onBack}
        backLabel="Back to Vault"
      />
      <Title>{activeSequence ? 'Your active plan.' : 'No saved plan.'}</Title>
      {activeSequence?.tasks.map((task, index) => (
        <View key={task.actionId} style={styles.entry}>
          <Label>{index + 1}. {task.stage}</Label>
          <Body>{task.instruction}</Body>
          <Body muted>{task.completed ? 'Completed' : 'Not completed'}</Body>
        </View>
      ))}
      {activeSequence ? (
        <Button
          secondary
          onPress={async () => {
            await api.deleteSableSequence(activeSequence.sequenceId);
            await repo.clearActiveSequence();
            await onRefresh();
            onBack();
          }}
        >
          Dismiss saved plan
        </Button>
      ) : null}
    </Screen>
  );
}

function ProfileActivityRoute({onSettings}: {onSettings: () => void}) {
  const activity = useProfileActivity();
  return (
    <ProfileActivityScreen
      summary={activity.summary}
      loading={activity.loading}
      error={activity.error}
      preferenceEffectiveness={activity.preferenceEffectiveness}
      onSettings={onSettings}
    />
  );
}

export function SettingsOverviewScreen({
  questionnaire,
  profile,
  onBack,
  onEdit,
  onRetake,
  onEditTaskFilters,
  onResponsibilityWritingChange,
  onPrivacy,
  onLogout,
}: {
  questionnaire: QuestionnaireProfile;
  profile: SableProfile;
  onBack: () => void;
  onEdit: () => void;
  onRetake: () => void;
  /** Legacy task-filter questionnaire that feeds the compiled profile. */
  onEditTaskFilters?: () => void;
  onResponsibilityWritingChange: (allowed: boolean) => Promise<void>;
  onPrivacy: () => void;
  onLogout: () => void;
}) {
  const sectionIds = [
    ['Preferences', ['natural_activities', 'task_style', 'movement_fit', 'social_fit']],
    ['Hard limits', ['hard_limits']],
    ['Writing', ['writing_fit']],
    ['Privacy', ['privacy_fit']],
    ['Task length', ['task_length']],
    ['Entertainment', ['entertainment_fit']],
    ['Spiritual', ['spiritual_fit']],
    ['Engagement', ['engagement_limits']],
    ['Routine', ['daily_role', 'usual_setting', 'routine_changes']],
  ] as const;

  return (
    <Screen>
      <ScreenHeader
        title="Settings"
        onBack={onBack}
        backLabel="Back to Profile"
      />
      <Title>Your boundaries guide every plan.</Title>
      {sectionIds.map(([title, ids]) => {
        const labels = ids.flatMap(id => {
          const answer = questionnaire.answers[id];
          return [
            ...(answer?.selectedOptionIds ?? []),
            ...(answer?.selectedFollowUpIds ?? []),
          ].map(labelForOptionId);
        });
        return (
          <View key={title} style={styles.profileSection}>
            <Label>{title}</Label>
            <Body muted>{labels.length ? labels.join(' · ') : 'No selection'}</Body>
          </View>
        );
      })}
      <View style={styles.profileSection}>
        <Label>Responsibility writing</Label>
        <Body muted>
          {profile.responsibilityWritingAllowed
            ? 'Confirmed work or study writing may be used.'
            : 'Work and study writing is blocked.'}
        </Body>
        <Button
          secondary
          onPress={async () =>
            onResponsibilityWritingChange(!profile.responsibilityWritingAllowed)
          }
        >
          {profile.responsibilityWritingAllowed ? 'Block it' : 'Allow it'}
        </Button>
      </View>
      <Button onPress={onEdit}>Edit preferences</Button>
      <Button secondary onPress={onRetake}>Retake questionnaire</Button>
      {onEditTaskFilters ? (
        <Button secondary onPress={onEditTaskFilters}>
          Task filters
        </Button>
      ) : null}
      <Button secondary onPress={onPrivacy}>Privacy and data controls</Button>
      <Button secondary onPress={onLogout}>Log out</Button>
    </Screen>
  );
}

function PrivacyScreen({
  onBack,
  onDeleteData,
  onRefresh,
}: {
  onBack: () => void;
  onDeleteData: () => void;
  onRefresh: () => Promise<void>;
}) {
  return (
    <Screen>
      <ScreenHeader
        title="Privacy"
        onBack={onBack}
        backLabel="Back to Settings"
      />
      <Title>You control what stays.</Title>
      <Body muted>
        Your selected preferences, current situation, and session information
        are sent securely to Sable’s server to generate and improve your plan.
        Unselected questionnaire options are not sent.
      </Body>
      <Button
        secondary
        onPress={async () => {
          await api.deleteSableVault();
          await repo.deleteVault();
        }}
      >
        Delete Vault
      </Button>
      <Button
        secondary
        onPress={async () => {
          await repo.saveTaskHistory(EMPTY_TASK_HISTORY);
          await activityRepo.clearProfileActivity();
          await onRefresh();
        }}
      >
        Clear task history
      </Button>
      <Button secondary onPress={onDeleteData}>Delete all Sable data</Button>
    </Screen>
  );
}

function DeleteDataScreen({
  onBack,
  onRefresh,
  onDataDeleted,
}: {
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onDataDeleted: () => void;
}) {
  return (
    <Screen>
      <ScreenHeader
        title="Delete data"
        onBack={onBack}
        backLabel="Back to Privacy"
      />
      <Title>Delete all Sable data?</Title>
      <Body muted>
        This removes your Sable sequences, task records, saved writing, local
        questionnaire, history, and cached session data. It cannot be undone.
      </Body>
      <Button
        onPress={async () => {
          await api.deleteAllSableData();
          await repo.deleteAllLocalData();
          await onRefresh();
          onDataDeleted();
        }}
      >
        Delete All Sable Data
      </Button>
      <Button secondary onPress={onBack}>Cancel</Button>
    </Screen>
  );
}

function relativeCreatedAt(value?: string) {
  const elapsed = value ? Math.max(0, Date.now() - Date.parse(value)) : 0;
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes === 1) return '1 minute ago';
  if (minutes < 60) return `${minutes} minutes ago`;
  return `${Math.floor(minutes / 60)} hours ago`;
}

const tabOptions = {
  headerShown: false,
  tabBarHideOnKeyboard: true,
  tabBarActiveTintColor: colors.bone,
  tabBarInactiveTintColor: colors.faint,
  tabBarStyle: {
    paddingTop: 10,
    backgroundColor: colors.ink,
    borderTopColor: colors.line,
    borderTopWidth: 1,
  },
  tabBarLabelStyle: {fontSize: 11, lineHeight: 14, fontWeight: '600' as const},
};

const nestedStackOptions = {
  headerShown: false,
  animation: 'slide_from_right' as const,
  gestureEnabled: true,
  fullScreenGestureEnabled: true,
  contentStyle: {backgroundColor: colors.ink},
};

const styles = StyleSheet.create({
  hero: {paddingTop: spacing.xl},
  brand: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 4,
    color: colors.bone,
    marginBottom: spacing.lg,
  },
  bottom: {flex: 1, justifyContent: 'flex-end', marginTop: spacing.xl},
  list: {marginTop: spacing.lg},
  row: {
    minHeight: 64,
    borderBottomWidth: 1,
    borderColor: colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  savedCard: {
    borderWidth: 1,
    borderColor: colors.lineStrong,
    padding: spacing.lg,
    marginTop: spacing.xl,
  },
  empty: {paddingVertical: spacing.xl},
  entry: {paddingVertical: spacing.lg, borderBottomWidth: 1, borderColor: colors.line},
  meta: {fontSize: 12, color: colors.faint, marginTop: 8},
  deleteLink: {minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start'},
  deleteText: {fontSize: 13, color: colors.mute, textDecorationLine: 'underline'},
  profileSection: {
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderColor: colors.line,
  },
});
