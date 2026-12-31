import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env, featureFlags } from '../config/env.js';
import { AppError } from './errors.js';

let authClient: SupabaseClient | null = null;
let adminClient: SupabaseClient | null = null;

export function getSupabaseAuthClient(): SupabaseClient {
  if (!featureFlags.supabaseConfigured || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    throw new AppError(
      503,
      'SUPABASE_NOT_CONFIGURED',
      'Supabase Auth is not configured yet. Set SUPABASE_URL and SUPABASE_ANON_KEY in backend/.env.',
    );
  }
  if (!authClient) {
    authClient = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return authClient;
}

export function getSupabaseAdminClient(): SupabaseClient {
  if (!featureFlags.supabaseAdminConfigured || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new AppError(
      503,
      'SUPABASE_ADMIN_NOT_CONFIGURED',
      'Supabase service role is not configured yet. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env.',
    );
  }
  if (!adminClient) {
    adminClient = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return adminClient;
}
