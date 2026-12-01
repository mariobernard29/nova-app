import { Redirect } from 'expo-router';

/**
 * Web dev helper: Expo CLI serves exactly "/" without the COOP/COEP headers that expo-sqlite web needs.
 * Loading "/home" gets them, and this client-side redirect keeps the isolated document.
 */
export default function Home() {
  return <Redirect href="/" />;
}
