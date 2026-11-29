# Browser-local persistent memory

1. Set `GROQ_API_KEY` in `.env.local` for local development or in the deployment environment.
2. Optionally set `GROQ_MODEL`; the default is `openai/gpt-oss-20b`.
3. Restart or redeploy the application.
4. Open **Manage persistent memory** to view, edit, search, import, export, or clear memories.

SIGON AI stores the founder profile and long-term memories in IndexedDB in the current browser. Conversation history remains in browser local storage. Browser-local memory does not synchronize across browsers or devices and is not account-level security.

Useful facts stated in a chat may be extracted and saved locally. The memory panel lets the user inspect, edit, or delete saved facts and edit the structured founder profile.
