"use client";

export type SavedMemory = {
  id: string;
  category: string;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
  importance: "low" | "normal" | "high";
  tags: string[];
};

export type MemoryImport = {
  memories?: SavedMemory[];
};

const DB_NAME = "sigon-ai-local-memory";
const DB_VERSION = 1;

function createId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
}

function normalize(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9\u00c0-\u024f]+/gi, " ").trim();
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB is not available in this browser."));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("memories")) {
        const store = db.createObjectStore("memories", { keyPath: "id" });
        store.createIndex("categoryTitle", ["category", "title"], { unique: false });
        store.createIndex("updated_at", "updated_at");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open local memory."));
  });
}

async function getStore<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("memories", mode);
    const request = operation(transaction.objectStore("memories"));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Local memory operation failed."));
    transaction.oncomplete = () => db.close();
  });
}

export async function getMemories() {
  const memories = await getStore<SavedMemory[]>("readonly", (store) => store.getAll());
  return memories.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export async function upsertMemory(input: {
  category: string;
  title: string;
  content: string;
  importance?: SavedMemory["importance"];
  tags?: string[];
}) {
  const memories = await getMemories();
  const categoryKey = normalize(input.category);
  const titleKey = normalize(input.title);
  const existing = memories.find(
    (memory) => normalize(memory.category) === categoryKey && normalize(memory.title) === titleKey,
  );
  const now = new Date().toISOString();
  const memory: SavedMemory = {
    id: existing?.id ?? createId(),
    category: input.category.trim(),
    title: input.title.trim(),
    content: input.content.trim(),
    created_at: existing?.created_at ?? now,
    updated_at: now,
    importance: input.importance ?? existing?.importance ?? "normal",
    tags: input.tags ?? existing?.tags ?? [],
  };
  await getStore("readwrite", (store) => store.put(memory));
  return memory;
}

export async function updateMemory(id: string, input: Omit<SavedMemory, "id" | "created_at" | "updated_at">) {
  const memories = await getMemories();
  const existing = memories.find((memory) => memory.id === id);
  if (!existing) throw new Error("That memory was not found.");
  const memory: SavedMemory = {
    ...existing,
    ...input,
    updated_at: new Date().toISOString(),
  };
  await getStore("readwrite", (store) => store.put(memory));
  return memory;
}

export async function deleteMemory(id: string) {
  await getStore("readwrite", (store) => store.delete(id));
}

export async function clearMemories() {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction("memories", "readwrite");
    transaction.objectStore("memories").clear();
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
  db.close();
}

export async function exportLocalMemory() {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    memories: await getMemories(),
  };
}

export async function importLocalMemory(data: MemoryImport) {
  if (!data || typeof data !== "object") throw new Error("The import must contain a JSON object.");
  if (data.memories) {
    if (!Array.isArray(data.memories)) throw new Error("The imported memories must be an array.");
    for (const memory of data.memories) {
      if (
        typeof memory.category !== "string" ||
        typeof memory.title !== "string" ||
        typeof memory.content !== "string"
      ) continue;
      await upsertMemory({
        category: memory.category,
        title: memory.title,
        content: memory.content,
        importance: ["low", "normal", "high"].includes(memory.importance) ? memory.importance : "normal",
        tags: Array.isArray(memory.tags) ? memory.tags.filter((tag) => typeof tag === "string") : [],
      });
    }
  }
}

export async function getLocalMemoryContext(query: string) {
  const memories = await getMemories();
  const terms = normalize(query).split(" ").filter((term) => term.length > 2);
  const matches = memories
    .map((memory) => {
      const haystack = normalize(`${memory.category} ${memory.title} ${memory.content}`);
      const score = terms.reduce((total, term) => total + (haystack.includes(term) ? 1 : 0), 0);
      return { memory, score };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ memory }) => `- [${memory.category}] ${memory.title}: ${memory.content}`);
  return {
    memories,
    context: matches.length ? `Relevant saved memories:\n${matches.join("\n")}` : "",
  };
}

