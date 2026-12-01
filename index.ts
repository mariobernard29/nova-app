// App entry: register background services first, then hand over to Expo Router (must stay last).
import { AppRegistry, Platform } from 'react-native';

import { backgroundSyncTask } from './src/background/task';

// Headless JS exists only on Android (react-native-web has no registerHeadlessTask).
if (Platform.OS === 'android') AppRegistry.registerHeadlessTask('NovaBackgroundSync', () => backgroundSyncTask);

// eslint-disable-next-line import/first
import 'expo-router/entry';
