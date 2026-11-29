"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  clearMemories,
  deleteMemory,
  exportLocalMemory,
  getFounderProfile,
  getMemories,
  importLocalMemory,
  initializeLocalMemory,
  saveFounderProfile,
  updateMemory,
  upsertMemory,
  type SavedMemory,
} from "@/lib/memory/local";

type MemoryDraft = {
  category: string;
  title: string;
  content: string;
  importance: SavedMemory["importance"];
  tags: string;
};

export default function MemoryManager({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [memories, setMemories] = useState<SavedMemory[]>([]);
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null);
  const [profileDraft, setProfileDraft] = useState("");
  const [editingProfile, setEditingProfile] = useState(false);
  const [draft, setDraft] = useState<MemoryDraft>({
    category: "", title: "", content: "", importance: "normal", tags: "",
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setIsLoading(true);
    setError("");
    void Promise.all([initializeLocalMemory(), getFounderProfile(), getMemories()])
      .then(([, nextProfile, nextMemories]) => {
        if (!active) return;
        setProfile(nextProfile);
        setProfileDraft(JSON.stringify(nextProfile, null, 2));
        setMemories(nextMemories);
      })
      .catch((caught) => {
        if (active) setError(caught instanceof Error ? caught.message : "Could not open local memory.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => { active = false; };
  }, [open]);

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
      const input = {
        category: draft.category.trim(),
        title: draft.title.trim(),
        content: draft.content.trim(),
        importance: draft.importance,
        tags: draft.tags.split(",").map((tag) => tag.trim()).filter(Boolean),
      };
      const saved = editingId
        ? await updateMemory(editingId, input)
        : await upsertMemory(input);
      setMemories(await getMemories());
      setEditingId(null);
      setDraft({ category: "", title: "", content: "", importance: "normal", tags: "" });
      setNotice(editingId ? "Memory updated." : `Memory saved: ${saved.title}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save this memory.");
    } finally {
      setIsSaving(false);
    }
  }

  async function removeMemory(memory: SavedMemory) {
    if (!window.confirm(`Delete "${memory.title}" from local memory?`)) return;
    await deleteMemory(memory.id);
    setMemories(await getMemories());
    setNotice("Memory deleted.");
  }

  async function clearAll() {
    if (!window.confirm("Clear all saved memories? The founder profile will be kept.")) return;
    await clearMemories();
    setMemories([]);
    setNotice("All saved memories cleared.");
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const nextProfile: unknown = JSON.parse(profileDraft);
      if (!nextProfile || typeof nextProfile !== "object" || Array.isArray(nextProfile)) {
        throw new Error("Profile must be a JSON object.");
      }
      await saveFounderProfile(nextProfile as Record<string, unknown>);
      setProfile(nextProfile as Record<string, unknown>);
      setEditingProfile(false);
      setNotice("Founder profile updated locally.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update the profile.");
    }
  }

  async function exportMemories() {
    const data = await exportLocalMemory();
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `sigon-ai-memory-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function importMemories(file: File) {
    setError("");
    setNotice("");
    try {
      if (file.size > 500_000) throw new Error("The import file is too large.");
      const data: unknown = JSON.parse(await file.text());
      await importLocalMemory(data as { profile?: Record<string, unknown>; memories?: SavedMemory[] });
      setMemories(await getMemories());
      setProfile(await getFounderProfile());
      setProfileDraft(JSON.stringify(await getFounderProfile(), null, 2));
      setNotice("Memory backup imported.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not import memory.");
    }
  }

  if (!open) return null;

  const filtered = memories.filter((memory) =>
    `${memory.category} ${memory.title} ${memory.content} ${memory.tags.join(" ")}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );

  return (
    <div className="memory-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="memory-panel" role="dialog" aria-modal="true" aria-labelledby="memory-title">
        <header className="memory-panel-header">
          <div>
            <p className="memory-eyebrow">LOCAL PERSONALIZATION</p>
            <h2 id="memory-title">Persistent memory</h2>
            <p>Stored only in this browser with IndexedDB. It does not sync across devices.</p>
          </div>
          <button type="button" className="memory-close" onClick={onClose} aria-label="Close memory panel">×</button>
        </header>

        {error && <p className="memory-alert" role="alert">{error}</p>}
        {notice && <p className="memory-notice" role="status">{notice}</p>}
        {isLoading ? (
          <p className="memory-state">Loading local memory…</p>
        ) : (
          <div className="memory-content">
            {profile && (
              <section className="founder-profile-section">
                <div className="memory-section-heading">
                  <div><h3>Founder profile</h3><p>Used only when relevant to a chat.</p></div>
                  {!editingProfile && (
                    <button type="button" className="memory-text-button" onClick={() => setEditingProfile(true)}>Edit profile</button>
                  )}
                </div>
                {editingProfile ? (
                  <form onSubmit={saveProfile}>
                    <textarea className="profile-json-editor" aria-label="Founder profile JSON" value={profileDraft} onChange={(event) => setProfileDraft(event.target.value)} spellCheck={false} />
                    <div className="memory-form-actions">
                      <button className="memory-primary-button" disabled={isSaving}>Save profile</button>
                      <button type="button" className="memory-text-button" onClick={() => setEditingProfile(false)}>Cancel</button>
                    </div>
                  </form>
                ) : <pre className="profile-summary">{JSON.stringify(profile, null, 2)}</pre>}
              </section>
            )}

            <section className="saved-memory-section">
              <div className="memory-section-heading">
                <div><h3>Saved memories</h3><p>Add, edit, search, import, export, or delete facts.</p></div>
                <div className="memory-form-actions">
                  <button type="button" className="memory-text-button" onClick={() => void exportMemories()}>Export</button>
                  <button type="button" className="memory-text-button" onClick={() => fileInputRef.current?.click()}>Import</button>
                  <button type="button" className="memory-text-button danger" onClick={() => void clearAll()}>Clear all</button>
                  <input ref={fileInputRef} type="file" accept="application/json" hidden onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void importMemories(file);
                    event.target.value = "";
                  }} />
                </div>
              </div>

              <label className="memory-search">
                Search memories
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search category, title, or content" />
              </label>

              <form className="memory-entry-form" onSubmit={saveMemory}>
                <div className="memory-form-grid">
                  <label>Category<input maxLength={60} required value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })} placeholder="e.g. Career" /></label>
                  <label>Title<input maxLength={120} required value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} placeholder="e.g. Preferred work" /></label>
                </div>
                <label>Memory<textarea maxLength={2000} required value={draft.content} onChange={(event) => setDraft({ ...draft, content: event.target.value })} placeholder="What should SIGON AI remember?" /></label>
                <div className="memory-form-grid">
                  <label>Importance
                    <select value={draft.importance} onChange={(event) => setDraft({ ...draft, importance: event.target.value as SavedMemory["importance"] })}>
                      <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option>
                    </select>
                  </label>
                  <label>Tags (comma separated)<input value={draft.tags} onChange={(event) => setDraft({ ...draft, tags: event.target.value })} placeholder="remote, skills" /></label>
                </div>
                <div className="memory-form-actions">
                  <button className="memory-primary-button" disabled={isSaving}>{editingId ? "Update memory" : "Save memory"}</button>
                  {editingId && <button type="button" className="memory-text-button" onClick={() => {
                    setEditingId(null);
                    setDraft({ category: "", title: "", content: "", importance: "normal", tags: "" });
                  }}>Cancel edit</button>}
                </div>
              </form>

              <div className="saved-memory-list">
                {filtered.length === 0 ? (
                  <p className="memory-state">{memories.length ? "No memories match this search." : "No saved memories yet."}</p>
                ) : filtered.map((memory) => (
                  <article className="saved-memory-card" key={memory.id}>
                    <div className="saved-memory-copy">
                      <span className="saved-memory-category">{memory.category} · {memory.importance}</span>
                      <h4>{memory.title}</h4>
                      <p>{memory.content}</p>
                      {memory.tags.length > 0 && <small>{memory.tags.join(" · ")}</small>}
                    </div>
                    <div className="saved-memory-actions">
                      <button type="button" className="memory-text-button" onClick={() => {
                        setEditingId(memory.id);
                        setDraft({
                          category: memory.category,
                          title: memory.title,
                          content: memory.content,
                          importance: memory.importance,
                          tags: memory.tags.join(", "),
                        });
                      }}>Edit</button>
                      <button type="button" className="memory-text-button danger" onClick={() => void removeMemory(memory)}>Delete</button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
            <p className="memory-privacy-note">Avoid saving passwords, API keys, tokens, payment details, or unnecessary private secrets.</p>
          </div>
        )}
      </section>
    </div>
  );
}
