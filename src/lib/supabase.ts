/**
 * Supabase client (M6). Uses the publishable key only (safe to ship; data is protected by RLS).
 * The session is persisted with Expo's localStorage polyfill (expo-sqlite), as in Supabase's Expo guide.
 * The secret key never reaches the app: it lives only in Edge Functions.
 */
import 'react-native-url-polyfill/auto';
import 'expo-sqlite/localStorage/install';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** null when the app was built without Supabase env vars: the app keeps working 100 % local. */
export const supabase: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: {
          storage: localStorage,
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: false,
        },
      })
    : null;

export const cloudConfigured = supabase !== null;
