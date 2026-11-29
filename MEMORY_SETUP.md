# Persistent memory setup

1. Create a Supabase project and enable email/password authentication. Configure the site's URL and allowed redirect URLs for the deployed app.
2. Run `supabase/migrations/20261129000000_founder_memory.sql` in the Supabase SQL Editor (or apply it with the Supabase CLI).
3. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SIGON_FOUNDER_EMAIL`, and `GROQ_API_KEY` in the local environment and deployment environment. `.env.example` lists the variable names. `SIGON_FOUNDER_EMAIL` must be the verified email used by Ibrahim to sign in.
4. Restart/redeploy, open **Manage persistent memory**, create or sign in to that email account, and confirm the email if requested.

Only the Supabase public/anonymous key belongs in the client environment. Do not add a service-role key. Row-level security scopes profile and memory records to `auth.uid()`; the founder profile is created only for the verified, configured founder email. Other signed-in users can manage only their own memories. Without Supabase configuration and the migration, chat remains available but persistent memory is not.

Useful facts stated in a chat may be extracted and saved automatically. The memory panel lets the signed-in user inspect, edit, or delete saved memories and lets the founder edit the structured profile. Conversation history remains in browser storage, separately from persistent memory.
