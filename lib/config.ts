// The publishable key is meant to be public: it ships to browsers anyway, and
// the database only lets it read FPL data. The secret key never goes in code.
export const SUPABASE_URL =
  process.env.SUPABASE_URL ?? "https://rbangqizjxgjszixlkwx.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable__kOxcC9MrxzV_QZt5llEHA_gTNT1zl-";
