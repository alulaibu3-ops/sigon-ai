"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type Memory = {
  id: string;
  category: string;
  title: string;
  content: string;
  updated_at: string;
};

type MemoryDraft = Pick<Memory, "category" | "title" | "content">;

type MemoryManagerProps = {
  open: boolean;
  onClose: () => void;
};

async function readError(response: Response) {
  const data: unknown = await response.json();
  return data &&
    typeof data === "object" &&
    "error" in data &&
    typeof data.error === "string"
    ? data.error
    : "The request could not be completed.";
}

export default function MemoryManager({ open, onClose }: MemoryManagerProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authMode, setAuthMode] = useState<"signIn" | "signUp">("signIn");
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [isFounder, setIsFounder] = useState(false);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null);
  const [profileDraft, setProfileDraft] = useState("");
  const [editingProfile, setEditingProfile] = useState(false);
  const [draft, setDraft] = useState<MemoryDraft>({
    category: "",
    title: "",
    content: "",
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const clientRef = useRef<ReturnType<typeof createSupabaseBrowserClient> | null>(null);

  async function loadMemories() {
    const response = await fetch("/api/memories", { cache: "no-store" });
    if (!response.ok) throw new Error(await readError(response));
    const data: unknown = await response.json();
    if (!data || typeof data !== "object") {
      throw new Error("SIGON AI returned an unexpected memory response.");
    }
    const result = data as {
      memories?: Memory[];
      profile?: Record<string, unknown> | null;
      isFounder?: boolean;
    };
    setMemories(Array.isArray(result.memories) ? result.memories : []);
    setProfile(result.profile && typeof result.profile === "object" ? result.profile : null);
    setProfileDraft(
      result.profile && typeof result.profile === "object"
        ? JSON.stringify(result.profile, null, 2)
        : "",
    );
    setIsFounder(result.isFounder === true);
  }

  useEffect(() => {
    if (!open) return;
    let active = true;

    async function initialize() {
      setIsLoading(true);
      setError("");
      try {
        const client = createSupabaseBrowserClient();
        clientRef.current = client;
        const { data, error: sessionError } = await client.auth.getSession();
        if (sessionError) throw sessionError;
        if (!active) return;
        const signedIn = Boolean(data.session);
        setIsSignedIn(signedIn);
        setEmail(data.session?.user.email ?? "");
        if (signedIn) await loadMemories();
      } catch (caught) {
        if (active) {
          setError(
            caught instanceof Error
              ? caught.message
              : "Could not connect to persistent memory.",
          );
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }

    void initialize();
    return () => {
      active = false;
    };
  }, [open]);

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const client = clientRef.current;
    if (!client) {
      setError("Supabase authentication is not configured for this deployment.");
      return;
    }
    setIsLoading(true);
    setError("");
    setNotice("");
    try {
      const { data, error: authError } =
        authMode === "signIn"
          ? await client.auth.signInWithPassword({ email, password })
          : await client.auth.signUp({ email, password });
      if (authError) throw authError;
      if (!data.session) {
        setNotice("Check your email to confirm your account, then sign in.");
        return;
      }
      setIsSignedIn(true);
      setEmail(data.session.user.email ?? email);
      setPassword("");
      await loadMemories();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Authentication failed.");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSignOut() {
    const client = clientRef.current;
    if (!client) return;
    const { error: signOutError } = await client.auth.signOut();
    if (signOutError) {
      setError(signOutError.message);
      return;
    }
    setIsSignedIn(false);
    setIsFounder(false);
    setMemories([]);
    setProfile(null);
    setNotice("You have been signed out.");
  }

  async function saveMemory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.category.trim() || !draft.title.trim() || !draft.content.trim()) {
      setError("Enter a category, title, and memory.");
      return;
    }
    setIsSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/memories", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingId ? { id: editingId, memory: draft } : { memory: draft },
        ),
      });
      if (!response.ok) throw new Error(await readError(response));
      const data = (await response.json()) as { memory: Memory };
      setMemories((current) => [
        data.memory,
        ...current.filter((memory) => memory.id !== data.memory.id),
      ]);
      setDraft({ category: "", title: "", content: "" });
      setEditingId(null);
      setNotice("Memory saved to your account.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save this memory.");
    } finally {
      setIsSaving(false);
    }
  }

  async function deleteMemory(memory: Memory) {
    if (!window.confirm(`Delete "${memory.title}" from your saved memories?`)) return;
    setError("");
    try {
      const response = await fetch(`/api/memories?id=${encodeURIComponent(memory.id)}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error(await readError(response));
      setMemories((current) => current.filter((item) => item.id !== memory.id));
      if (editingId === memory.id) {
        setEditingId(null);
        setDraft({ category: "", title: "", content: "" });
      }
      setNotice("Memory deleted.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete this memory.");
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let updatedProfile: unknown;
    try {
      updatedProfile = JSON.parse(profileDraft);
    } catch {
      setError("Profile must be valid JSON.");
      return;
    }
    if (!updatedProfile || typeof updatedProfile !== "object" || Array.isArray(updatedProfile)) {
      setError("Profile must be a JSON object.");
      return;
    }
    setIsSaving(true);
    setError("");
    try {
      const response = await fetch("/api/memories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile: updatedProfile }),
      });
      if (!response.ok) throw new Error(await readError(response));
      setProfile(updatedProfile as Record<string, unknown>);
      setEditingProfile(false);
      setNotice("Founder profile updated.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update the profile.");
    } finally {
      setIsSaving(false);
    }
  }

  if (!open) return null;

  return (
    <div className="memory-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section
        className="memory-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="memory-title"
      >
        <header className="memory-panel-header">
          <div>
            <p className="memory-eyebrow">PERSONALIZATION</p>
            <h2 id="memory-title">Persistent memory</h2>
            <p>Private to your signed-in account and available in future chats.</p>
          </div>
          <button type="button" className="memory-close" onClick={onClose} aria-label="Close memory panel">×</button>
        </header>

        {error && <p className="memory-alert" role="alert">{error}</p>}
        {notice && <p className="memory-notice" role="status">{notice}</p>}
        {isLoading ? (
          <p className="memory-state">Loading your secure memory…</p>
        ) : !isSignedIn ? (
          <form className="memory-auth-form" onSubmit={handleAuth}>
            <p>Sign in to save and manage memories across conversations and devices.</p>
            <label>
              Email
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label>
              Password
              <input
                type="password"
                autoComplete={authMode === "signIn" ? "current-password" : "new-password"}
                minLength={8}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            <button className="memory-primary-button" disabled={isLoading}>
              {authMode === "signIn" ? "Sign in" : "Create account"}
            </button>
            <button
              type="button"
              className="memory-text-button"
              onClick={() => setAuthMode((mode) => mode === "signIn" ? "signUp" : "signIn")}
            >
              {authMode === "signIn" ? "Create an account" : "I already have an account"}
            </button>
          </form>
        ) : (
          <div className="memory-content">
            <div className="memory-account-row">
              <span>Signed in as <strong>{email}</strong>{isFounder ? " · Founder profile active" : ""}</span>
              <button type="button" className="memory-text-button" onClick={handleSignOut}>Sign out</button>
            </div>

            {isFounder && profile && (
              <section className="founder-profile-section">
                <div className="memory-section-heading">
                  <div>
                    <h3>Founder profile</h3>
                    <p>Structured background used when it is relevant to your question.</p>
                  </div>
                  {!editingProfile && (
                    <button
                      type="button"
                      className="memory-text-button"
                      onClick={() => {
                        setProfileDraft(JSON.stringify(profile, null, 2));
                        setEditingProfile(true);
                      }}
                    >
                      Edit profile
                    </button>
                  )}
                </div>
                {editingProfile ? (
                  <form onSubmit={saveProfile}>
                    <textarea
                      className="profile-json-editor"
                      aria-label="Founder profile JSON"
                      value={profileDraft}
                      onChange={(event) => setProfileDraft(event.target.value)}
                      spellCheck={false}
                    />
                    <div className="memory-form-actions">
                      <button className="memory-primary-button" disabled={isSaving}>Save profile</button>
                      <button type="button" className="memory-text-button" onClick={() => setEditingProfile(false)}>Cancel</button>
                    </div>
                  </form>
                ) : (
                  <pre className="profile-summary">{JSON.stringify(profile, null, 2)}</pre>
                )}
              </section>
            )}

            <section className="saved-memory-section">
              <div className="memory-section-heading">
                <div>
                  <h3>Your saved memories</h3>
                  <p>Useful preferences and facts from chats; edit or remove anything here.</p>
                </div>
              </div>
              <form className="memory-entry-form" onSubmit={saveMemory}>
                <div className="memory-form-grid">
                  <label>
                    Category
                    <input
                      maxLength={60}
                      required
                      value={draft.category}
                      onChange={(event) => setDraft({ ...draft, category: event.target.value })}
                      placeholder="e.g. Work preference"
                    />
                  </label>
                  <label>
                    Title
                    <input
                      maxLength={120}
                      required
                      value={draft.title}
                      onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                      placeholder="e.g. Preferred tools"
                    />
                  </label>
                </div>
                <label>
                  Memory
                  <textarea
                    maxLength={2000}
                    required
                    value={draft.content}
                    onChange={(event) => setDraft({ ...draft, content: event.target.value })}
                    placeholder="What should SIGON AI remember?"
                  />
                </label>
                <div className="memory-form-actions">
                  <button className="memory-primary-button" disabled={isSaving}>
                    {editingId ? "Update memory" : "Save memory"}
                  </button>
                  {editingId && (
                    <button
                      type="button"
                      className="memory-text-button"
                      onClick={() => {
                        setEditingId(null);
                        setDraft({ category: "", title: "", content: "" });
                      }}
                    >
                      Cancel edit
                    </button>
                  )}
                </div>
              </form>
              <div className="saved-memory-list">
                {memories.length === 0 ? (
                  <p className="memory-state">No saved memories yet. SIGON AI can remember useful details you share.</p>
                ) : memories.map((memory) => (
                  <article className="saved-memory-card" key={memory.id}>
                    <div className="saved-memory-copy">
                      <span className="saved-memory-category">{memory.category}</span>
                      <h4>{memory.title}</h4>
                      <p>{memory.content}</p>
                    </div>
                    <div className="saved-memory-actions">
                      <button
                        type="button"
                        className="memory-text-button"
                        onClick={() => {
                          setEditingId(memory.id);
                          setDraft({
                            category: memory.category,
                            title: memory.title,
                            content: memory.content,
                          });
                        }}
                      >
                        Edit
                      </button>
                      <button type="button" className="memory-text-button danger" onClick={() => void deleteMemory(memory)}>
                        Delete
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
            <p className="memory-privacy-note">Memories are private to this account. Avoid saving passwords, payment details, or other secrets.</p>
          </div>
        )}
      </section>
    </div>
  );
}
