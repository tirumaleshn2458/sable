import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  createNavigationContainerRef,
  DarkTheme,
  NavigationContainer,
} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';

import {
  Body,
  Button,
  Choice,
  Label,
  Screen,
  Title,
  ui,
} from '../components/primitives';
import {compileSableProfile} from '../domain/questionnaire/compileProfile';
import {
  EMPTY_QUESTIONNAIRE_PROFILE,
  QuestionnaireProfile,
  SableProfile,
} from '../domain/questionnaire/questionnaire.types';
import {api, ApiError, Profile} from '../services/backendApi';
import {migrate} from '../storage/database';
import * as repo from '../storage/repositories';
import {colors, spacing} from '../theme';
import {AuthScreen} from './AuthScreen';
import {ProductApp} from './ProductApp';
import {QuestionnaireFlow} from './onboarding/QuestionnaireFlow';

type RootStackParamList = {
  Loading: undefined;
  Auth: undefined;
  Age: undefined;
  Under18: undefined;
  Country: undefined;
  Welcome: undefined;
  Safety: undefined;
  QuestionnaireIntro: undefined;
  Questionnaire: undefined;
  Ready: undefined;
};

type RootRoute = keyof RootStackParamList;

const Stack = createNativeStackNavigator<RootStackParamList>();
const navigationRef = createNavigationContainerRef<RootStackParamList>();
const navigationTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.bone,
    background: colors.ink,
    card: colors.ink,
    text: colors.bone,
    border: colors.line,
    notification: colors.bone,
  },
};

export default function SableApp() {
  const [questionnaire, setQuestionnaire] = useState<QuestionnaireProfile>(
    EMPTY_QUESTIONNAIRE_PROFILE(),
  );
  const [compiledProfile, setCompiledProfile] = useState<SableProfile>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pendingRoute = useRef<RootRoute | undefined>(undefined);

  const showRoot = useCallback((name: RootRoute) => {
    if (!navigationRef.isReady()) {
      pendingRoute.current = name;
      return;
    }
    navigationRef.resetRoot({index: 0, routes: [{name}]});
  }, []);

  const routeProfile = useCallback(
    async (account: Profile) => {
      const settings = await repo.getSettings();
      const storedQuestionnaire =
        settings.questionnaireProfile ?? EMPTY_QUESTIONNAIRE_PROFILE();
      const storedCompiled = storedQuestionnaire.completedAt
        ? {
            ...compileSableProfile(storedQuestionnaire),
            responsibilityWritingAllowed:
              settings.compiledProfile?.responsibilityWritingAllowed ?? true,
          }
        : undefined;
      if (
        storedCompiled &&
        (settings.compiledProfile?.version !== storedCompiled.version ||
          !settings.compiledProfile?.optionalPreferences ||
          !settings.compiledProfile?.hardLimits)
      ) {
        await repo.saveCompiledProfile(storedCompiled);
      }
      setQuestionnaire(storedQuestionnaire);
      setCompiledProfile(storedCompiled);
      showRoot(
        account.age_confirmed === false
          ? 'Under18'
          : account.age_confirmed !== true
            ? 'Age'
            : !account.country_code
              ? 'Country'
              : !settings.welcomeCompletedAt
                ? 'Welcome'
                : !settings.safetyNoticeVersion
                  ? 'Safety'
                  : !storedQuestionnaire.completedAt
                    ? settings.questionnaireIntroSeen
                      ? 'Questionnaire'
                      : 'QuestionnaireIntro'
                    : 'Ready',
      );
    },
    [showRoot],
  );

  useEffect(() => {
    (async () => {
      try {
        await migrate();
        await repo.migrateLegacyVaultEntries();
        await repo.recordOpen();
        const account = await api.account();
        if (!account.user.email_verified) {
          showRoot('Auth');
          return;
        }
        await routeProfile(account.profile);
      } catch {
        showRoot('Auth');
      }
    })().catch(() => showRoot('Auth'));
  }, [routeProfile, showRoot]);

  const updateAccount = async (values: Partial<Profile>) => {
    if (busy) return false;
    setBusy(true);
    setError('');
    try {
      await api.updateProfile(values);
      return true;
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.detail
          : 'Unable to save. Check your connection and try again.',
      );
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <NavigationContainer
      ref={navigationRef}
      theme={navigationTheme}
      onReady={() => {
        if (pendingRoute.current) {
          const name = pendingRoute.current;
          pendingRoute.current = undefined;
          showRoot(name);
        }
      }}
    >
      <Stack.Navigator
        initialRouteName="Loading"
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
          gestureEnabled: true,
          fullScreenGestureEnabled: true,
          contentStyle: {backgroundColor: colors.ink},
        }}
      >
        <Stack.Screen name="Loading" options={{gestureEnabled: false}}>
          {() => <LoadingScreen />}
        </Stack.Screen>
        <Stack.Screen name="Auth">
          {() => <AuthScreen onAuthenticated={payload => routeProfile(payload.profile)} />}
        </Stack.Screen>
        <Stack.Screen name="Age">
          {props => (
            <AgeScreen
              busy={busy}
              error={error}
              onAdult={async () => {
                if (await updateAccount({age_confirmed: true})) {
                  props.navigation.navigate('Country');
                }
              }}
              onUnder18={async () => {
                if (await updateAccount({age_confirmed: false})) {
                  props.navigation.navigate('Under18');
                }
              }}
            />
          )}
        </Stack.Screen>
        <Stack.Screen name="Under18">
          {() => <Under18Screen />}
        </Stack.Screen>
        <Stack.Screen name="Country">
          {props => (
            <CountryScreen
              busy={busy}
              error={error}
              onContinue={async () => {
                await repo.setSetting('countryCode', 'US');
                if (await updateAccount({country_code: 'US'})) {
                  props.navigation.navigate('Welcome');
                }
              }}
            />
          )}
        </Stack.Screen>
        <Stack.Screen name="Welcome">
          {props => (
            <WelcomeScreen
              onContinue={async () => {
                await repo.setSetting(
                  'welcomeCompletedAt',
                  new Date().toISOString(),
                );
                props.navigation.navigate('Safety');
              }}
            />
          )}
        </Stack.Screen>
        <Stack.Screen name="Safety">
          {props => (
            <SafetyNoticeScreen
              onContinue={async () => {
                await repo.setSetting('safetyNoticeVersion', '1');
                props.navigation.navigate('QuestionnaireIntro');
              }}
            />
          )}
        </Stack.Screen>
        <Stack.Screen name="QuestionnaireIntro">
          {props => (
            <QuestionnaireIntroScreen
              onContinue={async () => {
                await repo.setSetting('questionnaireIntroSeen', true);
                props.navigation.navigate('Questionnaire');
              }}
            />
          )}
        </Stack.Screen>
        <Stack.Screen
          name="Questionnaire"
          options={{fullScreenGestureEnabled: false}}
        >
          {props => (
            <QuestionnaireFlow
              initialProfile={questionnaire}
              onCancel={() => props.navigation.goBack()}
              onPersist={async next => {
                setQuestionnaire(next);
                await repo.saveQuestionnaireProfile(next);
              }}
              onComplete={async next => {
                const compiled = compileSableProfile(next);
                await repo.saveQuestionnaireProfile(next);
                await repo.saveCompiledProfile(compiled);
                setQuestionnaire(next);
                setCompiledProfile(compiled);
                props.navigation.replace('Ready');
              }}
            />
          )}
        </Stack.Screen>
        <Stack.Screen name="Ready" options={{gestureEnabled: false}}>
          {() =>
            compiledProfile ? (
              <ProductApp
                initialQuestionnaire={questionnaire}
                initialProfile={compiledProfile}
                onLogout={async () => {
                  await api.logout();
                  showRoot('Auth');
                }}
                onDataDeleted={() => {
                  setQuestionnaire(EMPTY_QUESTIONNAIRE_PROFILE());
                  setCompiledProfile(undefined);
                  showRoot('Welcome');
                }}
              />
            ) : (
              <LoadingScreen />
            )
          }
        </Stack.Screen>
      </Stack.Navigator>
    </NavigationContainer>
  );
}

function LoadingScreen() {
  return (
    <Screen scroll={false}>
      <View style={styles.center}>
        <ActivityIndicator color={colors.mute} />
        <Label>Opening Sable</Label>
      </View>
    </Screen>
  );
}

function AgeScreen({
  busy,
  error,
  onAdult,
  onUnder18,
}: {
  busy: boolean;
  error: string;
  onAdult: () => void;
  onUnder18: () => void;
}) {
  return (
    <Screen>
      <Title>Sable is for adults.</Title>
      <Body muted>This product is available only to people who are 18 or older.</Body>
      <View style={styles.bottom}>
        <Button disabled={busy} onPress={onAdult}>
          {busy ? 'Saving' : 'I am 18 or older'}
        </Button>
        <Button disabled={busy} secondary onPress={onUnder18}>
          I am under 18
        </Button>
        <ErrorMessage value={error} />
      </View>
    </Screen>
  );
}

function Under18Screen() {
  return (
    <Screen warm>
      <Title>Contact a trusted adult.</Title>
      <Body muted>
        Tell a parent, guardian, teacher, or another adult you trust what is
        happening.
      </Body>
      <View style={ui.section}>
        <Label>United States safety resource</Label>
        <Pressable accessibilityRole="link" onPress={() => Linking.openURL('tel:988')}>
          <Text style={styles.resource}>988</Text>
          <Body muted>Call or text</Body>
        </Pressable>
      </View>
    </Screen>
  );
}

function CountryScreen({
  busy,
  error,
  onContinue,
}: {
  busy: boolean;
  error: string;
  onContinue: () => void;
}) {
  return (
    <Screen>
      <Title>Select your country.</Title>
      <Body muted>
        Sable does not infer this from your location, SIM, IP address, or locale.
      </Body>
      <View style={ui.section}>
        <Choice selected label="United States" onPress={() => {}} />
        <Button disabled={busy} onPress={onContinue}>
          {busy ? 'Saving' : 'Continue'}
        </Button>
        <ErrorMessage value={error} />
      </View>
    </Screen>
  );
}

function WelcomeScreen({onContinue}: {onContinue: () => void}) {
  return (
    <Screen>
      <View style={styles.center}>
        <Label>Welcome to Sable</Label>
        <Title>A short plan for breakup-trigger moments.</Title>
        <Body muted>
          Sable gives you three connected actions. It is not a chat or therapy
          service. Your selected preferences, current situation, and session
          information are sent securely to Sable’s server to generate and
          improve your plan. Unselected questionnaire options are not sent.
        </Body>
      </View>
      <Button onPress={onContinue}>Set up Sable</Button>
    </Screen>
  );
}

function SafetyNoticeScreen({onContinue}: {onContinue: () => void}) {
  return (
    <Screen>
      <View style={styles.center}>
        <Label>Safety notice</Label>
        <Title>Some moments need a different kind of support.</Title>
        <Body muted>
          Normal task generation stops if you are driving, operating equipment,
          in an immediate safety crisis, or describing something that requires a
          higher-support flow.
        </Body>
      </View>
      <Button onPress={onContinue}>I understand</Button>
    </Screen>
  );
}

function QuestionnaireIntroScreen({onContinue}: {onContinue: () => void}) {
  return (
    <Screen>
      <View style={styles.center}>
        <Label>Personalize Sable</Label>
        <Title>Your choices set the boundaries.</Title>
        <Body muted>
          Your answers personalize future actions and can be edited later.
          Selecting an activity lets Sable use it when appropriate. Selecting a
          hard limit blocks it.
        </Body>
      </View>
      <Button onPress={onContinue}>Start questionnaire</Button>
    </Screen>
  );
}

function ErrorMessage({value}: {value: string}) {
  return value ? (
    <Text accessibilityRole="alert" style={styles.error}>
      {value}
    </Text>
  ) : null;
}

const styles = StyleSheet.create({
  center: {flex: 1, justifyContent: 'center', gap: 14},
  bottom: {flex: 1, justifyContent: 'flex-end', marginTop: spacing.xl},
  resource: {fontSize: 72, fontWeight: '200', color: colors.bone},
  error: {color: colors.bone, marginTop: spacing.md},
});
