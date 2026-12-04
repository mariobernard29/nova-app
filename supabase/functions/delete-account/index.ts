// Deletes the calling user's account and, by cascade, every row they own (docs/PLAN.md §3.5).
// Required by App Store 5.1.1(v) and Google Play: account deletion from inside the app.
// verify_jwt = true: only a signed-in user can call it, and only for themselves.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: cors });

  const url = Deno.env.get('SUPABASE_URL')!;
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!jwt) return new Response(JSON.stringify({ error: 'missing token' }), { status: 401, headers: cors });

  // Resolve the caller from their own token (never trust a user id sent in the body).
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: who, error: whoErr } = await admin.auth.getUser(jwt);
  if (whoErr || !who.user) return new Response(JSON.stringify({ error: 'invalid token' }), { status: 401, headers: cors });

  // Revoke sessions first (deleting a user does not invalidate issued access tokens), then delete.
  await admin.auth.admin.signOut(jwt, 'global').catch(() => undefined);
  const { error } = await admin.auth.admin.deleteUser(who.user.id);
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: cors });

  return new Response(JSON.stringify({ deleted: true }), { headers: { ...cors, 'Content-Type': 'application/json' } });
});
