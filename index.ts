// App entry: register background services first, then hand over to Expo Router (must stay last).
import { AppRegistry } from 'react-native';

import { backgroundSyncTask } from './src/background/task';

AppRegistry.registerHeadlessTask('NovaBackgroundSync', () => backgroundSyncTask);

// eslint-disable-next-line import/first
import 'expo-router/entry';
