# Persistent memory and private founder profile

1. Set `GROQ_API_KEY` in `.env.local` for local development or in the deployment environment.
2. Optionally set `GROQ_MODEL`; the default is `openai/gpt-oss-20b`.
3. Set `TAVILY_API_KEY` in `.env.local` or the deployment environment to enable live web search. Keep it server-side; never use a `NEXT_PUBLIC_` prefix or commit the key. Tavily's free tier currently includes 1,000 search credits per month.
4. Configure `SUPABASE_SERVICE_ROLE_KEY` only in the server environment (for example, Render Environment Variables). Never use a `NEXT_PUBLIC_` prefix or commit this key.
5. Apply `supabase/migrations/20261202170000_private_founder_profile.sql` to the Supabase project using an authorized Supabase administrative session.
6. Before deploying the profile changes, export the current memory backup from the existing app and store it outside the repository. For the one-time import, place the service-role key in the ignored local `.env.local` alongside `NEXT_PUBLIC_SUPABASE_URL`, then run:

   `node scripts/migrate-founder-profile.mjs "<path-to-exported-memory-backup.json>"`

The migration reads only the `profile` field from the old backup, never prints its contents, and refuses to overwrite a profile already in Supabase. Remove the local service-role key after the import if it is not needed for development.

The founder profile is stored in `public.founder_profile` with row-level security enabled and access revoked from `anon` and `authenticated`. Only the server-side chat data-access module and one-time local migration script use the service-role key. There is no public profile API or website editor; profile changes must be made through an authorized Supabase administrative session. Chat retrieves selected sections only for founder-related questions and sends those relevant facts to Groq as private model context. The raw profile is never returned to the browser.

Long-term chat memories remain in IndexedDB in the current browser and can still be managed under **Manage persistent memory**. Conversation history remains in browser local storage. Useful facts stated in chat may still be extracted and saved locally. Live-search results are requested by the server only when Groq determines fresh web information or a public-figure lookup is relevant; ordinary conversation continues without a Tavily request. Search sources are stored with their chat response in browser local storage. If Tavily is not configured or a search fails, SIGON AI reports that current information could not be verified.
