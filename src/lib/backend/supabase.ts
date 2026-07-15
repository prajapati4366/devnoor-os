import { createClient } from '@supabase/supabase-js';
import { supabaseConfigured, supabasePublishableKey, supabaseUrl } from './config';

export const supabase = supabaseConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;
