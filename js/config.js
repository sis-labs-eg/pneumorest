// Supabase publishable configuration for Pneumorest request storage.
//
// The anon (publishable) key is safe to commit: Row Level Security lets
// anonymous visitors ONLY insert a new request. They can never read orders.
// NEVER put a service_role key or any server secret in this file, in this
// repo, or anywhere in the front-end.
//
// Activation steps (see supabase/README-SETUP.md):
// 1) Create the Supabase project and run supabase/schema.sql in SQL Editor.
// 2) Create the team Auth users and add their emails to public.team_members.
// 3) Paste the Project URL and anon/publishable key below.
window.PNEUMOREST_SUPABASE = {
  url: '',
  anonKey: ''
};
