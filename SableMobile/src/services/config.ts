import Config from 'react-native-config';
import {Platform} from 'react-native';
type RuntimeGlobal = typeof globalThis & {process?: {env?: Record<string, string | undefined>}};
const env = (globalThis as RuntimeGlobal).process?.env ?? {};
const developmentApiBaseUrl = Platform.OS === 'android'
  ? 'http://192.168.0.224:8000'
  : 'http://192.168.0.224:8000';
export const config = {
  apiBaseUrl: (
    Config.API_BASE_URL ??
    env.EXPO_PUBLIC_API_BASE_URL ??
    developmentApiBaseUrl
  ).replace(/\/$/, ''),
  mockCrisisCheck: env.EXPO_PUBLIC_MOCK_CRISIS_CHECK !== 'false',
  googleWebClientId: Config.GOOGLE_WEB_CLIENT_ID ?? env.GOOGLE_WEB_CLIENT_ID ?? '',
  googleIosClientId: Config.GOOGLE_IOS_CLIENT_ID ?? env.GOOGLE_IOS_CLIENT_ID ?? '',
};
