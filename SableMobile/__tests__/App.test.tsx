/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
jest.mock('react-native-gesture-handler',()=>({}));
jest.mock('../src/components/SableIcon',()=>({SableIcon:()=>null}));
jest.mock('react-native-nitro-sqlite',()=>({open:jest.fn()}));
jest.mock('@react-native-community/netinfo',()=>({fetch:jest.fn(async()=>({isConnected:false}))}));
jest.mock('react-native-keychain',()=>({getGenericPassword:jest.fn(),setGenericPassword:jest.fn(),resetGenericPassword:jest.fn(),ACCESSIBLE:{WHEN_UNLOCKED_THIS_DEVICE_ONLY:'device'}}));
jest.mock('@react-native-google-signin/google-signin',()=>({GoogleSignin:{configure:jest.fn(),hasPlayServices:jest.fn(),signIn:jest.fn()},isSuccessResponse:jest.fn()}));
jest.mock('@invertase/react-native-apple-authentication',()=>({appleAuth:{Operation:{LOGIN:1},Scope:{EMAIL:1,FULL_NAME:2},performRequest:jest.fn()}}));
jest.mock('react-native-config',()=>({API_BASE_URL:'http://127.0.0.1:8000'}));
import App from '../App';

test('renders correctly', async () => {
  await ReactTestRenderer.act(() => {
    ReactTestRenderer.create(<App />);
  });
});
