import React, {useEffect, useRef, useState} from 'react';
import {Platform, StyleSheet, Text, View} from 'react-native';
import {
  GoogleSignin,
  isSuccessResponse,
} from '@react-native-google-signin/google-signin';
import {appleAuth} from '@invertase/react-native-apple-authentication';
import {createNativeStackNavigator} from '@react-navigation/native-stack';

import {
  Body,
  Button,
  Choice,
  Input,
  Label,
  Screen,
  ScreenHeader,
  Title,
} from '../components/primitives';
import {api, ApiError, AuthPayload} from '../services/backendApi';
import {config} from '../services/config';
import {colors, spacing} from '../theme';

type AuthStackParamList = {
  Welcome: undefined;
  Login: undefined;
  Register: undefined;
  Verify: undefined;
  Forgot: undefined;
  Reset: undefined;
};

type EmailMode = 'login' | 'register';
type CodePurpose = 'verify' | 'reset';

const Stack = createNativeStackNavigator<AuthStackParamList>();

export function AuthScreen({
  onAuthenticated,
}: {
  onAuthenticated: (payload: AuthPayload) => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [developmentOtp, setDevelopmentOtp] = useState('');
  const [pendingAuth, setPendingAuth] = useState<AuthPayload | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const operationRef = useRef(false);

  useEffect(() => {
    GoogleSignin.configure({
      webClientId: config.googleWebClientId || undefined,
      iosClientId: config.googleIosClientId || undefined,
      offlineAccess: false,
    });
  }, []);

  const runOAuth = async (action: () => Promise<AuthPayload>) => {
    if (operationRef.current) return;
    operationRef.current = true;
    setBusy(true);
    setError('');
    try {
      onAuthenticated(await action());
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.detail
          : 'Sable could not open. Try again.',
      );
    } finally {
      operationRef.current = false;
      setBusy(false);
    }
  };

  const submitEmailAuth = async (
    mode: EmailMode,
    onNeedsVerification: () => void,
  ) => {
    if (operationRef.current) return;
    const cleanEmail = email.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      setError('Enter a valid email address.');
      return;
    }
    if (mode === 'register' && password.length < 12) {
      setError('Create a password with at least 12 characters.');
      return;
    }
    if (!password) {
      setError('Enter your password.');
      return;
    }
    operationRef.current = true;
    setBusy(true);
    setError('');
    try {
      const payload =
        mode === 'register'
          ? await api.register(cleanEmail, password)
          : await api.login(cleanEmail, password);
      if (payload.email_verification_required) {
        setPendingAuth(payload);
        setDevelopmentOtp(payload.development_otp ?? '');
        setOtp('');
        onNeedsVerification();
      } else {
        onAuthenticated(payload);
      }
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.detail
          : 'Sable could not open. Try again.',
      );
    } finally {
      operationRef.current = false;
      setBusy(false);
    }
  };

  const requestCode = async (purpose: CodePurpose, onSent: () => void) => {
    if (operationRef.current) return;
    operationRef.current = true;
    setBusy(true);
    setError('');
    try {
      const result =
        purpose === 'verify'
          ? await api.resendVerification(email.trim())
          : await api.forgotPassword(email.trim());
      setDevelopmentOtp(result.development_otp ?? '');
      setOtp('');
      onSent();
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.detail
          : 'The code could not be sent.',
      );
    } finally {
      operationRef.current = false;
      setBusy(false);
    }
  };

  const submitOtp = async (purpose: CodePurpose, onPasswordReset: () => void) => {
    if (operationRef.current) return;
    if (!/^\d{6}$/.test(otp)) {
      setError('Enter the six-digit code.');
      return;
    }
    operationRef.current = true;
    setBusy(true);
    setError('');
    try {
      if (purpose === 'verify') {
        await api.verifyEmail(email.trim(), otp);
        if (pendingAuth) {
          onAuthenticated({
            ...pendingAuth,
            user: {...pendingAuth.user, email_verified: true},
            email_verification_required: false,
          });
        } else {
          onAuthenticated(await api.login(email.trim(), password));
        }
      } else {
        if (password.length < 12) {
          setError('Create a password with at least 12 characters.');
          return;
        }
        await api.resetPassword(email.trim(), otp, password);
        setPassword('');
        setOtp('');
        setError('Password updated. Log in with your new password.');
        onPasswordReset();
      }
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.detail
          : 'That code could not be verified.',
      );
    } finally {
      operationRef.current = false;
      setBusy(false);
    }
  };

  const google = async () => {
    await GoogleSignin.hasPlayServices({showPlayServicesUpdateDialog: true});
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response) || !response.data.idToken) {
      throw new Error('Google did not return an identity token');
    }
    return api.google(response.data.idToken);
  };

  const apple = async () => {
    const nonce = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const response = await appleAuth.performRequest({
      requestedOperation: appleAuth.Operation.LOGIN,
      requestedScopes: [appleAuth.Scope.EMAIL, appleAuth.Scope.FULL_NAME],
      nonce,
    });
    if (!response.identityToken) {
      throw new Error('Apple did not return an identity token');
    }
    return api.apple(response.identityToken, nonce);
  };

  return (
    <Stack.Navigator
      initialRouteName="Welcome"
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        gestureEnabled: true,
        fullScreenGestureEnabled: true,
        contentStyle: {backgroundColor: colors.ink},
      }}
    >
      <Stack.Screen name="Welcome">
        {props => (
          <AuthWelcomeScreen
            busy={busy}
            error={error}
            onRegister={() => {
              setError('');
              props.navigation.navigate('Register');
            }}
            onLogin={() => {
              setError('');
              props.navigation.navigate('Login');
            }}
            onGoogle={() => runOAuth(google)}
            onApple={() => runOAuth(apple)}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="Login">
        {props => (
          <EmailAuthScreen
            mode="login"
            email={email}
            password={password}
            busy={busy}
            error={error}
            setEmail={setEmail}
            setPassword={setPassword}
            onModeChange={mode => props.navigation.replace(mode === 'login' ? 'Login' : 'Register')}
            onSubmit={() =>
              submitEmailAuth('login', () => props.navigation.navigate('Verify'))
            }
            onForgot={() => {
              setPassword('');
              setError('');
              props.navigation.navigate('Forgot');
            }}
            onBack={() => props.navigation.goBack()}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="Register">
        {props => (
          <EmailAuthScreen
            mode="register"
            email={email}
            password={password}
            busy={busy}
            error={error}
            setEmail={setEmail}
            setPassword={setPassword}
            onModeChange={mode => props.navigation.replace(mode === 'login' ? 'Login' : 'Register')}
            onSubmit={() =>
              submitEmailAuth('register', () => props.navigation.navigate('Verify'))
            }
            onBack={() => props.navigation.goBack()}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="Verify">
        {props => (
          <CodeScreen
            purpose="verify"
            email={email}
            password={password}
            otp={otp}
            developmentOtp={developmentOtp}
            busy={busy}
            error={error}
            setOtp={setOtp}
            setPassword={setPassword}
            onSubmit={() => submitOtp('verify', () => {})}
            onResend={() => requestCode('verify', () => {})}
            onBack={() => props.navigation.goBack()}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="Forgot">
        {props => (
          <ForgotScreen
            email={email}
            busy={busy}
            error={error}
            setEmail={setEmail}
            onSubmit={() =>
              requestCode('reset', () => props.navigation.replace('Reset'))
            }
            onBack={() => props.navigation.goBack()}
          />
        )}
      </Stack.Screen>
      <Stack.Screen name="Reset">
        {props => (
          <CodeScreen
            purpose="reset"
            email={email}
            password={password}
            otp={otp}
            developmentOtp={developmentOtp}
            busy={busy}
            error={error}
            setOtp={setOtp}
            setPassword={setPassword}
            onSubmit={() =>
              submitOtp('reset', () => props.navigation.replace('Login'))
            }
            onResend={() => requestCode('reset', () => {})}
            onBack={() => props.navigation.goBack()}
          />
        )}
      </Stack.Screen>
    </Stack.Navigator>
  );
}

function AuthWelcomeScreen({
  busy,
  error,
  onRegister,
  onLogin,
  onGoogle,
  onApple,
}: {
  busy: boolean;
  error: string;
  onRegister: () => void;
  onLogin: () => void;
  onGoogle: () => void;
  onApple: () => void;
}) {
  return (
    <Screen>
      <View style={styles.hero}>
        <Label>Sable</Label>
        <Title>A pause before you send.</Title>
        <Body muted>Open this before you do something you may regret.</Body>
      </View>
      <Button icon="register" disabled={busy} onPress={onRegister}>
        Create account
      </Button>
      <Button icon="login" secondary disabled={busy} onPress={onLogin}>
        Log in
      </Button>
      <Button icon="google" secondary disabled={busy} onPress={onGoogle}>
        Continue with Google
      </Button>
      {Platform.OS === 'ios' ? (
        <Button icon="apple" secondary disabled={busy} onPress={onApple}>
          Continue with Apple
        </Button>
      ) : null}
      <Message value={error} />
    </Screen>
  );
}

function EmailAuthScreen({
  mode,
  email,
  password,
  busy,
  error,
  setEmail,
  setPassword,
  onModeChange,
  onSubmit,
  onForgot,
  onBack,
}: {
  mode: EmailMode;
  email: string;
  password: string;
  busy: boolean;
  error: string;
  setEmail: (value: string) => void;
  setPassword: (value: string) => void;
  onModeChange: (mode: EmailMode) => void;
  onSubmit: () => void;
  onForgot?: () => void;
  onBack: () => void;
}) {
  return (
    <Screen>
      <ScreenHeader
        title={mode === 'register' ? 'Create account' : 'Log in'}
        onBack={onBack}
      />
      <Title>{mode === 'register' ? 'Create your account.' : 'Welcome back.'}</Title>
      <View style={styles.switch}>
        <View style={styles.half}>
          <Choice
            selected={mode === 'login'}
            label="Log in"
            icon="login"
            onPress={() => onModeChange('login')}
          />
        </View>
        <View style={styles.half}>
          <Choice
            selected={mode === 'register'}
            label="Create"
            icon="register"
            onPress={() => onModeChange('register')}
          />
        </View>
      </View>
      <Label>Email</Label>
      <Input
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      <Label>Password</Label>
      <Input
        secureTextEntry
        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
        value={password}
        onChangeText={setPassword}
      />
      {mode === 'register' ? <Body muted>Use at least 12 characters.</Body> : null}
      <Button
        icon={mode === 'register' ? 'register' : 'login'}
        disabled={busy}
        onPress={onSubmit}
      >
        {busy ? 'Opening' : mode === 'register' ? 'Create account' : 'Log in'}
      </Button>
      {mode === 'login' && onForgot ? (
        <Button icon="key" secondary onPress={onForgot}>Forgot password</Button>
      ) : null}
      <Message value={error} />
    </Screen>
  );
}

function ForgotScreen({
  email,
  busy,
  error,
  setEmail,
  onSubmit,
  onBack,
}: {
  email: string;
  busy: boolean;
  error: string;
  setEmail: (value: string) => void;
  onSubmit: () => void;
  onBack: () => void;
}) {
  return (
    <Screen>
      <ScreenHeader title="Password reset" onBack={onBack} />
      <Title>Reset your password.</Title>
      <Label>Email</Label>
      <Input
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      <Button
        icon="email"
        disabled={!email.includes('@') || busy}
        onPress={onSubmit}
      >
        Send reset code
      </Button>
      <Message value={error} />
    </Screen>
  );
}

function CodeScreen({
  purpose,
  email,
  password,
  otp,
  developmentOtp,
  busy,
  error,
  setOtp,
  setPassword,
  onSubmit,
  onResend,
  onBack,
}: {
  purpose: CodePurpose;
  email: string;
  password: string;
  otp: string;
  developmentOtp: string;
  busy: boolean;
  error: string;
  setOtp: (value: string) => void;
  setPassword: (value: string) => void;
  onSubmit: () => void;
  onResend: () => void;
  onBack: () => void;
}) {
  return (
    <Screen>
      <ScreenHeader
        title={purpose === 'verify' ? 'Verify email' : 'Password reset'}
        onBack={onBack}
      />
      <Title>{purpose === 'verify' ? 'Verify your email.' : 'Reset your password.'}</Title>
      <Body muted>Enter the six-digit code sent to {email}.</Body>
      <Label>Verification code</Label>
      <Input
        autoComplete="one-time-code"
        keyboardType="number-pad"
        value={otp}
        onChangeText={value => setOtp(value.replace(/\D/g, '').slice(0, 6))}
      />
      {developmentOtp ? <Body muted>Development code: {developmentOtp}</Body> : null}
      {purpose === 'reset' ? (
        <>
          <Label>New password</Label>
          <Input
            secureTextEntry
            autoComplete="new-password"
            value={password}
            onChangeText={setPassword}
          />
          <Body muted>Use at least 12 characters.</Body>
        </>
      ) : null}
      <Button
        icon="key"
        disabled={busy || otp.length !== 6}
        onPress={onSubmit}
      >
        {busy ? 'Checking' : purpose === 'verify' ? 'Verify email' : 'Reset password'}
      </Button>
      <Button icon="email" secondary disabled={busy} onPress={onResend}>
        Send a new code
      </Button>
      <Message value={error} />
    </Screen>
  );
}

function Message({value}: {value: string}) {
  return value ? (
    <Text accessibilityRole="alert" style={styles.error}>
      {value}
    </Text>
  ) : null;
}

const styles = StyleSheet.create({
  hero: {flex: 1, justifyContent: 'center'},
  switch: {flexDirection: 'row', gap: spacing.sm},
  half: {flex: 1},
  error: {color: colors.bone, marginTop: spacing.md},
});
