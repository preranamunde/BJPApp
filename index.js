/**
 * @format
 */

import 'react-native-reanimated';
import 'react-native-gesture-handler';
import { AppRegistry } from 'react-native';
import messaging from '@react-native-firebase/messaging';
import notifee, { AndroidImportance } from '@notifee/react-native';
import App from './App';
import { name as appName } from './app.json';

// ============================================================================
// ✅ NOTIFICATION CHANNEL — created ONCE at module load (not on every
// message). notifee.createChannel is idempotent, but there's no reason to
// call it repeatedly. Keep this ID in sync with the one used in App.js.
// ============================================================================
export const NOTIFICATION_CHANNEL_ID = 'leader_app_channel';

notifee.createChannel({
  id: NOTIFICATION_CHANNEL_ID,
  name: 'Leader App Notifications',
  importance: AndroidImportance.HIGH,
  vibration: true,
  sound: 'default',
});

// ============================================================================
// ✅ CRITICAL: Background/quit-state message handler
//
// IMPORTANT — avoiding duplicate notifications:
// If the backend push includes a `notification` block, Android/iOS auto-
// display a system tray notification for it while the app is backgrounded
// or killed — you do NOT need to call notifee.displayNotification() again
// for that. Doing so shows the same alert twice.
//
// This handler only displays manually when the payload is DATA-ONLY (no
// `notification` key), which is the one case Android/iOS won't show
// anything for on their own. If your backend always sends `notification` +
// `data` together, this will simply do nothing extra here — which is
// correct — and you can rely on the OS's automatic display.
// ============================================================================
messaging().setBackgroundMessageHandler(async (remoteMessage) => {
  console.log('📩 Background message received:', remoteMessage);

  const isDataOnly = !remoteMessage.notification;

  if (!isDataOnly) {
    console.log('ℹ️ notification block present — OS will auto-display, skipping manual call');
    return;
  }

  try {
    await notifee.displayNotification({
      title: remoteMessage.data?.title || 'Leader App',
      body: remoteMessage.data?.body || '',
      data: remoteMessage.data,
      android: {
        channelId: NOTIFICATION_CHANNEL_ID,
        smallIcon: 'ic_launcher',
        color: '#e16e2b',
        importance: AndroidImportance.HIGH,
        pressAction: {
          id: 'default',
        },
      },
    });

    console.log('✅ Background (data-only) notification displayed');
  } catch (error) {
    console.error('❌ Background notification error:', error);
  }
});

AppRegistry.registerComponent(appName, () => App);