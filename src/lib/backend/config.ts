export type DataMode = 'local' | 'supabase';

export const dataMode: DataMode = import.meta.env.VITE_DATA_MODE === 'supabase' ? 'supabase' : 'local';
export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? '';
export const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
export const supabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

if (dataMode === 'supabase' && !supabaseConfigured) {
  throw new Error('DEVNOOR OS: Supabase mode requires VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.');
}
