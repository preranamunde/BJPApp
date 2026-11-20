import React, { useState, useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { Alert, Platform, PermissionsAndroid, AppState } from 'react-native';
import SplashScreen from 'react-native-splash-screen';
import EncryptedStorage from 'react-native-encrypted-storage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import DeviceService from './src/services/DeviceService';
import ConfigService from './src/services/ConfigService';
import ApiService from './src/services/ApiService';
import StaticBannerSplash from './src/components/StaticBannerSplash';
import LogoSplash from './src/components/LogoSplash';
import YouTubeSplash from './src/components/YouTubeSplash';
import AppNavigator from './src/navigation/AppNavigator';
import { generateAppKey } from './src/utils/generateAppKey';
import messaging from '@react-native-firebase/messaging';
import crashlytics from '@react-native-firebase/crashlytics';
import notifee, { AndroidImportance } from '@notifee/react-native';
import { TranslationProvider } from './src/context/TranslationContext';
import UpdateStatusService from './src/services/UpdateStatusService';
import LocalStorageService from './src/services/LocalStorageService';

import { NOTIFICATION_CHANNEL_ID } from './index';

// Global variables for user state - Centralized Management
let loggedin_email = '';
let owner_emailid = '';
let owner_mobile = '';
let owner_name = '';
let userRole = 'user';
let isAppBootstrapped = false;

// ============================================================================
// ✅ DISPLAY A LOCAL NOTIFICATION (foreground)
// ============================================================================
const displayForegroundNotification = async (remoteMessage) => {
  try {
    const title =
      remoteMessage?.notification?.title || remoteMessage?.data?.title || 'Leader App';
    const body =
      remoteMessage?.notification?.body || remoteMessage?.data?.body || '';

    await notifee.displayNotification({
      title,
      body,
      data: remoteMessage?.data,
      android: {
        channelId: NOTIFICATION_CHANNEL_ID,
        smallIcon: 'ic_launcher',
        color: '#e16e2b',
        importance: AndroidImportance.HIGH,
        pressAction: { id: 'default' },
      },
      ios: {
        sound: 'default',
      },
    });

    console.log('🔔 [Notifee] Foreground notification displayed:', title);
  } catch (error) {
    console.error('❌ [Notifee] Error displaying foreground notification:', error);
  }
};

// ============================================================================
// ✅ NOTIFICATION PERMISSION (Android 13+ / iOS)
// Moved to MODULE scope (was previously trapped inside the App component)
// so it can be called from updateUserLoginStatus() too, not just on mount.
// ============================================================================
const requestNotificationPermission = async () => {
  const authStatus = await messaging().requestPermission();
  const iosEnabled =
    authStatus === messaging.AuthorizationStatus.AUTHORIZED ||
    authStatus === messaging.AuthorizationStatus.PROVISIONAL;

  let androidEnabled = true;
  if (Platform.OS === 'android' && Platform.Version >= 33) {
    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
    );
    androidEnabled = result === PermissionsAndroid.RESULTS.GRANTED;
  }

  return Platform.OS === 'android' ? androidEnabled : iosEnabled;
};

// ============================================================================
// ✅ FCM TOKEN SYNC — talks to POST {{base_url}}/api/notification/save-token
// ============================================================================
const saveFcmTokenToServer = async (token, emailOverride = null) => {
  try {
    if (!token) {
      console.warn('⚠️ [FCM] No FCM token provided, skipping save-token call');
      return { success: false, message: 'No FCM token provided' };
    }

    console.log('📡 [FCM] Syncing token to server...');

    const endpoints = await ConfigService.getApiEndpoints();

    if (!endpoints || !endpoints.notification || !endpoints.notification.saveToken) {
      console.error(
        '❌ [FCM] notification.saveToken endpoint is missing from ConfigService.getApiEndpoints(). ' +
        'Did you update ConfigService.js and restart Metro with --reset-cache?'
      );
      return { success: false, message: 'notification.saveToken endpoint missing from ConfigService' };
    }

    const leaderMobile =
      (await EncryptedStorage.getItem('OWNER_MOBILE')) ||
      owner_mobile ||
      '';

    const userEmail =
      emailOverride ||
      (await AsyncStorage.getItem('userEmail')) ||
      (await EncryptedStorage.getItem('LOGGED_IN_EMAIL')) ||
      loggedin_email ||
      '';

    const requestBody = {
      leader_regd_mobile_no: leaderMobile,
      user_email_id: userEmail,
      fcm_token: token,
    };

    console.log('📤 [FCM] save-token request body:', JSON.stringify(requestBody, null, 2));

    const result = await ApiService.authPost(endpoints.notification.saveToken, requestBody);

    if (result.success) {
      console.log('✅ [FCM] Token saved to server successfully:', result.data);
      await AsyncStorage.setItem('LAST_SYNCED_FCM_TOKEN', token);
      await AsyncStorage.setItem('LAST_SYNCED_FCM_EMAIL', userEmail || '');
    } else {
      console.warn('⚠️ [FCM] Failed to save token to server:', result.message || result.error);
    }

    return result;
  } catch (error) {
    console.error('❌ [FCM] Error saving token to server:', error);
    return { success: false, error: error.message };
  }
};

// ============================================================================
// ✅ CENTRAL FCM SYNC — the ONE function every trigger point should call.
//
// Key fix: it ALWAYS asks Firebase directly for the current token via
// messaging().getToken() instead of trusting whatever is cached in
// AsyncStorage under 'FCM_TOKEN'. There is no "already synced, skip it"
// check anywhere — every call to this function results in a POST to
// /api/notification/save-token, unconditionally.
//
// Call this from:
//   1. App start          -> initializeFCM()
//   2. Every foreground    -> AppState listener (covers app "launches" where
//                             the process/JS context wasn't fully killed)
//   3. Every login          -> updateUserLoginStatus()
//   4. Token rotation       -> messaging().onTokenRefresh()
// ============================================================================
export const syncFcmToken = async (reason = 'unknown', emailOverride = null) => {
  try {
    console.log(`📡 [FCM] syncFcmToken() triggered by: ${reason}`);

    // Guard: the save-token endpoint requires a valid Authorization header.
    // Calling it before anyone is logged in (e.g. app-start with no prior
    // session) just produces a 401 and can incorrectly trigger a forced
    // logout via the 401 -> refresh-fails -> triggerSessionExpiry chain.
    // Skip silently in that case instead of spamming a doomed request.
    if (reason === 'app-start' || reason === 'app-foregrounded') {
      const hasToken = await AsyncStorage.getItem('jwt_token');
      if (!hasToken) {
        console.log(`ℹ️ [FCM] (${reason}) No logged-in session yet — skipping sync until login`);
        return { success: false, message: 'Not logged in yet' };
      }
    }

    const enabled = await requestNotificationPermission();
    if (!enabled) {
      console.log(`🚫 [FCM] (${reason}) Notification permission not granted — skipping sync`);
      return { success: false, message: 'Permission not granted' };
    }

    // Always fetch fresh from Firebase — never trust a possibly-stale cache.
    const token = await messaging().getToken();
    if (!token) {
      console.warn(`⚠️ [FCM] (${reason}) messaging().getToken() returned empty — skipping sync`);
      return { success: false, message: 'No token from Firebase' };
    }

    await AsyncStorage.setItem('FCM_TOKEN', token);

    const result = await saveFcmTokenToServer(token, emailOverride);
    console.log(
      `📡 [FCM] syncFcmToken(${reason}) result:`,
      result.success ? '✅ success' : `❌ failed - ${result.message || result.error}`
    );
    return result;
  } catch (error) {
    console.error(`❌ [FCM] syncFcmToken(${reason}) error:`, error);
    return { success: false, error: error.message };
  }
};

const App = () => {
  const [stage, setStage] = useState('static');
  const [isBootstrapped, setIsBootstrapped] = useState(false);

  useEffect(() => {
    SplashScreen.hide();
    initializeConfiguration();
  }, []);

  const initializeConfiguration = async () => {
    try {
      console.log('🔧 Initializing configuration...');
      await ConfigService.initializeConfig();
      console.log('✅ Configuration initialized successfully');
    } catch (error) {
      console.error('❌ Error initializing configuration:', error);
    }
  };

  const initializeCrashlytics = async () => {
    try {
      await crashlytics().setCrashlyticsCollectionEnabled(true);
      await crashlytics().setAttribute('app_name', 'Leader App');
      await crashlytics().setAttribute('environment', __DEV__ ? 'development' : 'production');
      crashlytics().log('Crashlytics initialized successfully');
      console.log('✅ Firebase Crashlytics initialized');

      try {
        const userEmail = await AsyncStorage.getItem('userEmail');
        if (userEmail) {
          await crashlytics().setUserId(userEmail);
          crashlytics().log(`User identified: ${userEmail}`);
        }
      } catch (err) {
        console.log('Could not set user ID:', err);
      }

      if (__DEV__) {
        console.log('🎉 Crashlytics Ready - Test crash button available in HomeScreen');
      }
    } catch (error) {
      console.error('❌ Crashlytics initialization error:', error);
    }
  };

  // ✅ Handle notification tap - Navigate to Home
  useEffect(() => {
    const unsubscribeFcm = messaging().onNotificationOpenedApp(remoteMessage => {
      console.log('📲 Notification opened app from background:', remoteMessage);
    });

    messaging()
      .getInitialNotification()
      .then(remoteMessage => {
        if (remoteMessage) {
          console.log('📲 Notification opened app from quit state:', remoteMessage);
        }
      });

    const unsubscribeNotifee = notifee.onForegroundEvent(({ type, detail }) => {
      if (type === notifee.EventType?.PRESS) {
        console.log('📲 Local notification tapped:', detail.notification);
      }
    });

    return () => {
      unsubscribeFcm();
      unsubscribeNotifee();
    };
  }, []);

  // ============================================================================
  // ✅ NEW: re-sync the FCM token every time the app comes to the foreground,
  // not just on the very first mount. This is what covers "every launch" in
  // real-world Android/iOS behavior, where the OS often resumes an existing
  // JS context instead of tearing it down and recreating it — so the old
  // "only runs once in a useEffect on mount" logic silently stopped firing
  // after the first cold start.
  // ============================================================================
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active' && stage === 'app') {
        syncFcmToken('app-foregrounded');
      }
    });

    return () => subscription.remove();
  }, [stage]);

  const validateBootstrapResponse = (data) => {
    console.log('🔍 Validating API response structure...');

    if (!data) {
      console.log('❌ Response data is null or undefined');
      return { isValid: false, message: 'No data received from server' };
    }

    if (typeof data !== 'object') {
      console.log('❌ Response data is not an object:', typeof data);
      return { isValid: false, message: 'Invalid response format' };
    }

    if (data.AppOwnerInfo) {
      console.log('✅ AppOwnerInfo found in response');
      console.log('📋 AppOwnerInfo structure:', Object.keys(data.AppOwnerInfo));
      return { isValid: true, message: 'Valid response with AppOwnerInfo' };
    } else {
      console.log('⚠️ AppOwnerInfo not found in response');
      console.log('📋 Available keys in response:', Object.keys(data));
      return { isValid: false, message: 'AppOwnerInfo missing from response' };
    }
  };

  const setupGlobalVariablesFromBootstrap = async (appOwnerInfo) => {
    try {
      console.log('🔧 Setting up global variables from bootstrap...');

      if (appOwnerInfo && typeof appOwnerInfo === 'object') {
        console.log('📋 Available keys in AppOwnerInfo:', Object.keys(appOwnerInfo));
      } else {
        console.log('❌ AppOwnerInfo is not a valid object!');
      }

      const possibleEmailFields = [
        'emailid', 'email', 'email_id', 'owner_email', 'ownerEmail',
        'Email', 'EmailId', 'EMAILID', 'EMAIL', 'userEmail', 'adminEmail',
        'mail', 'Mail', 'MAIL', 'e_mail', 'eMail', 'emailAddress',
        'email_address', 'EmailAddress', 'owner_mail', 'ownerMail',
        'user_email', 'admin_email', 'login_email', 'loginEmail',
        'contact_email', 'contactEmail', 'primary_email', 'primaryEmail'
      ];

      let extractedOwnerEmail = '';
      let foundEmailField = '';

      for (const field of possibleEmailFields) {
        if (appOwnerInfo[field] && typeof appOwnerInfo[field] === 'string') {
          const emailValue = appOwnerInfo[field].trim();
          if (emailValue.includes('@')) {
            extractedOwnerEmail = emailValue.toLowerCase();
            foundEmailField = field;
            console.log(`✅ FOUND OWNER EMAIL in field '${field}': ${extractedOwnerEmail}`);
            break;
          }
        }
      }

      if (!extractedOwnerEmail && appOwnerInfo) {
        Object.keys(appOwnerInfo).forEach(key => {
          const value = appOwnerInfo[key];
          if (typeof value === 'string' && value.includes('@') && value.includes('.')) {
            if (!extractedOwnerEmail) {
              extractedOwnerEmail = value.trim().toLowerCase();
              foundEmailField = key;
            }
          }
        });
      }

      if (!extractedOwnerEmail) {
        console.error('❌ No owner email found in AppOwnerInfo');
        Alert.alert(
          '⚠️ Debug: No Owner Email Found',
          `AppOwnerInfo received but no email field found.\n\n` +
          `Available fields: ${appOwnerInfo ? Object.keys(appOwnerInfo).join(', ') : 'None'}\n\n` +
          `Please check your API response structure.`,
          [{ text: 'Continue' }]
        );
      }

      owner_emailid = extractedOwnerEmail;

      const possibleMobileFields = [
        'mobile_no', 'mobile_number', 'phone', 'mobileNo', 'regdMobileNo',
        'Mobile', 'MobileNo', 'MOBILE', 'phoneNumber', 'contactNumber',
        'mobile', 'cell', 'cellular', 'contact', 'phone_number',
        'client_mobile'
      ];

      let extractedOwnerMobile = '';
      for (const field of possibleMobileFields) {
        if (appOwnerInfo[field] && (typeof appOwnerInfo[field] === 'string' || typeof appOwnerInfo[field] === 'number')) {
          extractedOwnerMobile = String(appOwnerInfo[field]).trim();
          break;
        }
      }

      owner_mobile = extractedOwnerMobile;

      const possibleNameFields = [
        'client_name', 'name', 'owner_name', 'ownerName', 'fullName',
        'full_name', 'Name', 'CLIENT_NAME', 'clientName', 'leaderName',
        'leader_name', 'userName', 'user_name'
      ];

      let extractedOwnerName = '';
      for (const field of possibleNameFields) {
        if (appOwnerInfo[field] && typeof appOwnerInfo[field] === 'string') {
          extractedOwnerName = appOwnerInfo[field].trim();
          break;
        }
      }

      owner_name = extractedOwnerName;
      await EncryptedStorage.setItem('OWNER_NAME', owner_name || '');

      const possibleAppNameFields = [
        'client_app_name', 'app_name', 'appName', 'application_name',
        'CLIENT_APP_NAME', 'AppName', 'clientAppName'
      ];

      let extractedAppName = '';
      for (const field of possibleAppNameFields) {
        if (appOwnerInfo[field] && typeof appOwnerInfo[field] === 'string') {
          extractedAppName = appOwnerInfo[field].trim();
          break;
        }
      }

      global.client_app_name = extractedAppName;
      await EncryptedStorage.setItem('CLIENT_APP_NAME', extractedAppName || 'Leader App');

      if (owner_emailid) {
        await EncryptedStorage.setItem('OWNER_EMAIL', owner_emailid);
      } else {
        await EncryptedStorage.setItem('OWNER_EMAIL', '');
      }

      if (owner_mobile) {
        await EncryptedStorage.setItem('OWNER_MOBILE', owner_mobile);
      }

      await EncryptedStorage.setItem('AppOwnerInfo', JSON.stringify(appOwnerInfo));

      const storedLoginEmail = await AsyncStorage.getItem('userEmail') ||
                              await EncryptedStorage.getItem('LOGGED_IN_EMAIL');
      const accessToken = await AsyncStorage.getItem('userAccessToken') ||
                         await EncryptedStorage.getItem('ACCESS_TOKEN');

      if (storedLoginEmail && accessToken) {
        const processedLoginEmail = storedLoginEmail.trim().toLowerCase();
        loggedin_email = processedLoginEmail;

        if (owner_emailid && processedLoginEmail === owner_emailid) {
          userRole = 'admin';
        } else {
          userRole = 'user';
        }
      } else {
        loggedin_email = '';
        userRole = 'user';
      }

      await EncryptedStorage.setItem('USER_ROLE', userRole);

      global.loggedin_email = loggedin_email;
      global.owner_emailid = owner_emailid;
      global.owner_mobile = owner_mobile;
      global.owner_name = owner_name;
      global.userRole = userRole;
      global.isAppBootstrapped = true;
      isAppBootstrapped = true;

      return {
        loggedin_email,
        owner_emailid,
        owner_mobile,
        owner_name,
        userRole,
        isBootstrapped: true
      };

    } catch (error) {
      console.error('❌ Error setting up global variables:', error);
    }
  };

  const callBootstrapAPI = async (appKey) => {
    console.log('📡 Starting bootstrap API call...');

    try {
      const baseUrl = await ConfigService.getBaseUrl();
      const bootstrapUrl = `${baseUrl}/api/bootstrap`;

      const deviceFingerprint = await DeviceService.getDeviceFingerprint();

      const userEmail = await AsyncStorage.getItem('userEmail') ||
                       await EncryptedStorage.getItem('LOGGED_IN_EMAIL') ||
                       'null';

      const deviceInfo = await DeviceService.getCompleteDeviceInfo();

      const requestBody = {
        user_email_id: userEmail,
        ...deviceInfo
      };

      const isServerReachable = await ConfigService.testConnection(baseUrl, 5000);

      if (!isServerReachable) {
        console.warn('⚠️ Server connectivity test failed, but attempting bootstrap anyway...');
      }

      const response = await axios.post(
        bootstrapUrl,
        requestBody,
        {
          headers: {
            'x-app-key': appKey,
            'x-device-fingerprint': deviceFingerprint,
            'Content-Type': 'application/json'
          },
          timeout: 10000
        }
      );

      console.log('✅ Bootstrap API Request Successful! Status:', response.status);

      const validation = validateBootstrapResponse(response.data);

      if (validation.isValid) {
        const globalSetup = await setupGlobalVariablesFromBootstrap(response.data.AppOwnerInfo);

        Alert.alert(
          '🎉 Bootstrap Success!',
          `✅ App initialized successfully!\n\n` +
          `Status: ${response.status}\n` +
          `Base URL: ${baseUrl}\n\n` +
          `🏛️ APP OWNER INFO:\n` +
          `Owner Email: ${globalSetup.owner_emailid || 'Not found'}\n` +
          `Owner Mobile: ${globalSetup.owner_mobile || 'Not found'}\n\n` +
          `👤 CURRENT USER STATUS:\n${globalSetup.userRole === 'admin' ? '👑 ADMIN' : '👤 USER'}`,
          [{ text: 'Continue', onPress: () => setStage('app') }]
        );

        return { success: true, data: response.data, globalSetup };
      } else {
        Alert.alert(
          '⚠️ Bootstrap Warning',
          `API call succeeded but response structure is unexpected:\n\n${validation.message}\n\nStatus: ${response.status}\n\nThe app will continue but some features may not work correctly.`,
          [
            {
              text: 'View Response',
              onPress: () => console.log('Full Response:', JSON.stringify(response.data, null, 2))
            },
            { text: 'Continue Anyway', onPress: () => setStage('app') }
          ]
        );

        return { success: false, error: validation.message, data: response.data };
      }

    } catch (error) {
      console.error('❌ Bootstrap API Error:', error.message);

      if (error.response) {
        Alert.alert(
          '❌ Bootstrap Failed',
          `Server returned an error:\n\nStatus: ${error.response.status}\nMessage: ${error.response.data?.message || 'Unknown error'}\n\nWould you like to configure a different server?`,
          [
            { text: 'Configure Server', onPress: () => showServerConfigDialog() },
            { text: 'Continue Anyway', onPress: () => setStage('app') }
          ]
        );
      } else if (error.request) {
        const baseUrl = await ConfigService.getBaseUrl();

        Alert.alert(
          '❌ Network Error',
          `Could not reach the server at:\n${baseUrl}\n\nPlease check:\n• Your internet connection\n• Server URL is correct\n• Server is running\n\nWould you like to configure a different server?`,
          [
            { text: 'Configure Server', onPress: () => showServerConfigDialog() },
            { text: 'Continue Anyway', onPress: () => setStage('app') }
          ]
        );
      } else {
        Alert.alert(
          '❌ Bootstrap Error',
          `An error occurred during bootstrap:\n${error.message}`,
          [{ text: 'Continue', onPress: () => setStage('app') }]
        );
      }

      return { success: false, error: error.message };
    }
  };

  const showServerConfigDialog = async () => {
    try {
      const currentBaseUrl = await ConfigService.getBaseUrl();

      Alert.prompt(
        '🔧 Configure Server URL',
        'Enter the base URL of your server (e.g., https://your-server.com or http://192.168.1.100:5000):',
        [
          { text: 'Cancel', style: 'cancel', onPress: () => setStage('app') },
          {
            text: 'Save & Retry',
            onPress: async (url) => {
              if (url) {
                const result = await ConfigService.updateBaseUrl(url.trim());

                if (result.success) {
                  Alert.alert(
                    '✅ Server Updated',
                    `Server URL updated to: ${url}\n\nRetrying bootstrap...`,
                    [{ text: 'OK', onPress: () => bootstrapFlow() }]
                  );
                } else {
                  Alert.alert(
                    '❌ Invalid Server URL',
                    result.message,
                    [
                      { text: 'Try Again', onPress: () => showServerConfigDialog() },
                      { text: 'Continue', onPress: () => setStage('app') }
                    ]
                  );
                }
              } else {
                setStage('app');
              }
            }
          }
        ],
        'plain-text',
        currentBaseUrl
      );
    } catch (error) {
      console.error('❌ Error getting current base URL:', error);

      Alert.prompt(
        '🔧 Configure Server URL',
        'Enter the base URL of your server (e.g., https://your-server.com or http://192.168.1.100:5000):',
        [
          { text: 'Cancel', style: 'cancel', onPress: () => setStage('app') },
          {
            text: 'Save & Retry',
            onPress: async (url) => {
              if (url) {
                const result = await ConfigService.updateBaseUrl(url.trim());

                if (result.success) {
                  Alert.alert(
                    '✅ Server Updated',
                    `Server URL updated to: ${url}\n\nRetrying bootstrap...`,
                    [{ text: 'OK', onPress: () => bootstrapFlow() }]
                  );
                } else {
                  Alert.alert(
                    '❌ Invalid Server URL',
                    result.message,
                    [
                      { text: 'Try Again', onPress: () => showServerConfigDialog() },
                      { text: 'Continue', onPress: () => setStage('app') }
                    ]
                  );
                }
              } else {
                setStage('app');
              }
            }
          }
        ],
        'plain-text',
        ''
      );
    }
  };

  const bootstrapFlow = async () => {
    try {
      console.log('🚀 Starting bootstrap flow...');

      const existingAppKey = await EncryptedStorage.getItem('APP_KEY');
      const existingAppOwnerInfo = await EncryptedStorage.getItem('AppOwnerInfo');
      const existingOwnerEmail = await EncryptedStorage.getItem('OWNER_EMAIL');

      if (existingAppKey && existingAppOwnerInfo && existingOwnerEmail) {
        console.log('✅ Bootstrap data found in storage - Using cached data');

        try {
          const appOwnerInfo = JSON.parse(existingAppOwnerInfo);
          const globalSetup = await setupGlobalVariablesFromBootstrap(appOwnerInfo);

          console.log('🎉 Bootstrap completed using cached data!', globalSetup);

          setIsBootstrapped(true);
          setStage('app');

          return;

        } catch (parseError) {
          console.warn('⚠️ Failed to parse cached AppOwnerInfo:', parseError);
          console.log('🔄 Will fetch fresh data from API...');
        }
      } else {
        console.log('ℹ️ Bootstrap data not found in storage — calling bootstrap API...');
      }

      const appKey = await generateAppKey();

      if (appKey && typeof appKey === 'string' && appKey.length > 0) {
        try {
          await EncryptedStorage.setItem('APP_KEY', appKey);

          const apiResult = await callBootstrapAPI(appKey);

          if (apiResult.success) {
            setIsBootstrapped(true);
          } else {
            setIsBootstrapped(true);
            userRole = 'user';
            await EncryptedStorage.setItem('USER_ROLE', 'user');
            global.userRole = 'user';
          }

        } catch (storageError) {
          console.error('❌ Failed to store app key:', storageError.message);
          Alert.alert(
            '❌ Storage Error',
            `Failed to store app key:\n${storageError.message}`,
            [{ text: 'Continue', onPress: () => setStage('app') }]
          );
          setIsBootstrapped(true);
        }
      } else {
        console.error('❌ App key generation failed - received:', typeof appKey, appKey);
        Alert.alert(
          '❌ Key Generation Failed',
          'App key generation failed. Please check console for details.',
          [{ text: 'Continue', onPress: () => setStage('app') }]
        );
        setIsBootstrapped(true);
      }

    } catch (err) {
      console.error('❌ Bootstrap flow failed:', err.message);

      Alert.alert(
        '❌ Bootstrap Error',
        `Bootstrap failed:\n${err.message}`,
        [{ text: 'Continue', onPress: () => setStage('app') }]
      );

      setIsBootstrapped(true);
    }
  };

  useEffect(() => {
    if (stage === 'app') {
      initializeFCM();
      initializeCrashlytics();
    }
  }, [stage]);

  // ============================================================================
  // ✅ FCM INITIALIZATION — App-start sync (now via the central syncFcmToken)
  // + foreground display + refresh listener
  // ============================================================================
  const initializeFCM = async () => {
    try {
      console.log('🔔 [FCM] Initializing...');

      // 1️⃣ APP START: always fetch fresh + always POST. No permission/token
      // duplication here anymore — syncFcmToken() does both.
      await syncFcmToken('app-start');

      // 2️⃣ FOREGROUND MESSAGES: FCM does NOT auto-display a notification
      // while the app is open — show it manually.
      messaging().onMessage(async remoteMessage => {
        console.log('📩 [FCM] Foreground message received:', remoteMessage);
        await displayForegroundNotification(remoteMessage);
      });

      // 3️⃣ TOKEN REFRESH: Firebase can rotate the token at any time — push
      // the new token to the backend the moment that happens.
      messaging().onTokenRefresh(async (newToken) => {
        console.log('🔄 [FCM] Token refreshed by Firebase:', newToken);
        await AsyncStorage.setItem('FCM_TOKEN', newToken);
        await saveFcmTokenToServer(newToken);
      });
    } catch (error) {
      console.error('❌ [FCM] Initialization error:', error);
    }
  };

  if (stage === 'static') {
    return <StaticBannerSplash onComplete={() => setStage('logo')} />;
  }

  if (stage === 'logo') {
    return <LogoSplash onComplete={() => setStage('youtube')} />;
  }

  if (stage === 'youtube') {
    return <YouTubeSplash onComplete={() => bootstrapFlow()} />;
  }

  if (stage === 'app') {
    return (
      <TranslationProvider>
        <NavigationContainer>
        <AppNavigator />
      </NavigationContainer>
      </TranslationProvider>
    );
  }

  return null;
};

// ============================================================================
// ✅ LOGIN: re-sync the FCM token, tagged to whichever user just logged in.
// Now routes through the central syncFcmToken() so it always fetches a FRESH
// token from Firebase and always POSTs — it no longer depends on whatever
// happens to already be sitting in AsyncStorage's 'FCM_TOKEN' key.
// ============================================================================
export const updateUserLoginStatus = async (email, accessToken, userData = null) => {
  try {
    console.log('🔄 === UPDATING USER LOGIN STATUS ===');

    const processedEmail = email.trim().toLowerCase();

    await AsyncStorage.setItem('userEmail', processedEmail);
    await AsyncStorage.setItem('user_email_id', processedEmail);
    await AsyncStorage.setItem('userAccessToken', accessToken);
    await AsyncStorage.setItem('jwt_token', accessToken);
    await EncryptedStorage.setItem('LOGGED_IN_EMAIL', processedEmail);
    await EncryptedStorage.setItem('ACCESS_TOKEN', accessToken);

    if (userData) {
      userData.email = userData.email || processedEmail;
      await AsyncStorage.setItem('userData', JSON.stringify(userData));
    }

    loggedin_email = processedEmail;
    global.loggedin_email = processedEmail;

    const storedOwnerEmail = await EncryptedStorage.getItem('OWNER_EMAIL');

    if (storedOwnerEmail && processedEmail === storedOwnerEmail) {
      userRole = 'admin';
    } else {
      userRole = 'user';
    }

    await EncryptedStorage.setItem('USER_ROLE', userRole);
    global.userRole = userRole;

    console.log('✅ === LOGIN STATUS UPDATE COMPLETE ===', { processedEmail, userRole });

    // ✅ Every login unconditionally re-POSTs the token for this user.
    try {
      console.log('📡 [FCM] Re-syncing token for newly logged-in user:', processedEmail);
      await syncFcmToken('user-login', processedEmail);
    } catch (fcmError) {
      console.error('❌ [FCM] Error syncing token after login:', fcmError);
    }

    return {
      success: true,
      userRole,
      loggedin_email: processedEmail,
      isAdmin: userRole === 'admin',
      owner_emailid: storedOwnerEmail
    };

  } catch (error) {
    console.error('❌ Error updating login status:', error);
    return { success: false, error: error.message };
  }
};

export const logoutUser = async () => {
  try {
    await AsyncStorage.removeItem('userEmail');
    await AsyncStorage.removeItem('userAccessToken');
    await AsyncStorage.removeItem('userData');
    await EncryptedStorage.removeItem('LOGGED_IN_EMAIL');
    await EncryptedStorage.removeItem('ACCESS_TOKEN');

    loggedin_email = '';
    userRole = 'user';
    global.loggedin_email = '';
    global.userRole = 'user';

    await EncryptedStorage.setItem('USER_ROLE', 'user');

    console.log('✅ User logged out successfully');

    return { success: true };

  } catch (error) {
    console.error('❌ Error logging out user:', error);
    return { success: false, error: error.message };
  }
};

export const getCurrentUserRole = async () => {
  try {
    const role = await EncryptedStorage.getItem('USER_ROLE') || userRole || 'user';
    const loggedInEmail = await AsyncStorage.getItem('userEmail') ||
                         await EncryptedStorage.getItem('LOGGED_IN_EMAIL') ||
                         loggedin_email || '';

    const ownerEmail = await EncryptedStorage.getItem('OWNER_EMAIL') || owner_emailid;
    const ownerMobile = await EncryptedStorage.getItem('OWNER_MOBILE') || owner_mobile;
    const ownerName = await EncryptedStorage.getItem('OWNER_NAME') || owner_name || '';
    const clientAppName = await EncryptedStorage.getItem('CLIENT_APP_NAME') || 'Leader App';

    return {
      userRole: role,
      loggedin_email: loggedInEmail,
      owner_emailid: ownerEmail,
      owner_mobile: ownerMobile,
      owner_name: ownerName,
      client_app_name: clientAppName,
      isAdmin: role === 'admin',
      isLoggedIn: !!loggedInEmail,
      isAppBootstrapped: global.isAppBootstrapped || isAppBootstrapped
    };
  } catch (error) {
    console.error('❌ Error getting user role:', error);
    return {
      userRole: 'user',
      loggedin_email: '',
      owner_emailid: '',
      owner_mobile: '',
      owner_name: '',
      client_app_name: 'Leader App',
      isAdmin: false,
      isLoggedIn: false,
      isAppBootstrapped: false
    };
  }
};

export const checkIfCurrentUserIsAdmin = async () => {
  try {
    const currentRole = await getCurrentUserRole();
    return {
      isAdmin: currentRole.isAdmin,
      reason: currentRole.isAdmin
        ? 'Owner is currently logged in'
        : 'User is not the app owner or not logged in',
      userRole: currentRole.userRole,
      loggedin_email: currentRole.loggedin_email,
      owner_emailid: currentRole.owner_emailid
    };
  } catch (error) {
    console.error('❌ Error checking admin status:', error);
    return {
      isAdmin: false,
      reason: 'Error checking admin status',
      userRole: 'user',
      loggedin_email: '',
      owner_emailid: ''
    };
  }
};

export const getServerConfig = async () => {
  try {
    const baseUrl = await ConfigService.getBaseUrl();
    const endpoints = await ConfigService.getApiEndpoints();

    return {
      baseUrl,
      endpoints,
      bootstrapUrl: `${baseUrl}/api/bootstrap`
    };
  } catch (error) {
    console.error('❌ Error getting server config:', error);
    return null;
  }
};

export const updateServerUrl = async (newUrl) => {
  try {
    const result = await ConfigService.updateBaseUrl(newUrl);
    return result;
  } catch (error) {
    console.error('❌ Error updating server URL:', error);
    return { success: false, message: error.message };
  }
};

export const getGlobalVariablesDebug = () => {
  return {
    loggedin_email,
    owner_emailid,
    owner_mobile,
    userRole,
    isAppBootstrapped,
    global_loggedin_email: global.loggedin_email,
    global_owner_emailid: global.owner_emailid,
    global_owner_mobile: global.owner_mobile,
    global_userRole: global.userRole,
    global_isAppBootstrapped: global.isAppBootstrapped
  };
};

export const getUserDataForDrawer = () => {
  return {
    name: global.currentUserName || 'User',
    email: global.currentUserEmail || '',
    mobile: global.currentUserMobile || '',
    city: global.currentUserCity || '',
    profileImage: global.currentUserProfileImage || null,
    isLoggedIn: global.isUserLoggedin || false,
    isAdmin: global.isUserAdmin || false,
    fullUserData: global.currentUser || null
  };
};

export const initializeUserDataOnAppStart = async () => {
  try {
    const isLoggedin = await AsyncStorage.getItem('isLoggedin');
    const userData = await AsyncStorage.getItem('userData');

    if (isLoggedin === 'TRUE' && userData) {
      const parsedUserData = JSON.parse(userData);

      global.currentUser = parsedUserData;
      global.currentUserName = parsedUserData.name || parsedUserData.fullName;
      global.currentUserEmail = parsedUserData.email;
      global.isUserAdmin = parsedUserData.isAdmin || false;
      global.isUserLoggedin = true;
      global.currentUserMobile = parsedUserData.mobile || parsedUserData.mobileNo;
      global.currentUserCity = parsedUserData.city;
      global.currentUserProfileImage = parsedUserData.profile_image;

      return parsedUserData;
    }
  } catch (error) {
    console.log('❌ Error initializing user data on app start:', error);
  }
  return null;
};

export default App;