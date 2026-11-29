import type { User } from "@supabase/supabase-js";
import { founderProfile } from "@/lib/memory/founder-profile";
import {
  createSupabaseServerClient,
  type SupabaseServerClient,
} from "@/lib/supabase/server";

export type SavedMemory = {
  id: string;
  category: string;
  title: string;
  content: string;
  updated_at: string;
};

function getSearchTerms(query: string) {
  const terms = new Set(
    query
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, " ")
      .split(/\s+/)
      .filter((term) => term.length > 2),
  );
  const normalizedQuery = query.toLowerCase();
  if (/\b(cv|resume|resumes|curriculum vitae)\b/.test(normalizedQuery)) {
    ["education", "professional", "identity", "experience", "skills"].forEach((term) =>
      terms.add(term),
    );
  }
  if (/\b(job|jobs|career|employment|scholarship|remote work)\b/.test(normalizedQuery)) {
    ["professional", "education", "careerandfinancialcontext", "skills", "work"].forEach(
      (term) => terms.add(term),
    );
  }
  if (/\b(sigon ai|project|website|app|development|code)\b/.test(normalizedQuery)) {
    ["sigonai", "interestsandambitions", "project", "website"].forEach((term) =>
      terms.add(term),
    );
  }
  return terms;
}

function isFounder(user: User) {
  const configuredEmail = process.env.SIGON_FOUNDER_EMAIL?.trim().toLowerCase();
  return Boolean(
    configuredEmail &&
      user.email_confirmed_at &&
      user.email?.toLowerCase() === configuredEmail,
  );
}

function relevantText(value: unknown, query: string, limit: number) {
  if (!value || typeof value !== "object" || !query.trim()) return "";
  const queryLower = query.toLowerCase();
  const terms = getSearchTerms(query);
  const showFullProfile = /\b(who am i|about me|my profile|what do you know about me)\b/.test(
    queryLower,
  );
  const relationshipRequested =
    /\b(mayah|raziah|girlfriend|relationship|smiles)\b/.test(queryLower);
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([key]) => relationshipRequested || key !== "personalRelationship")
    .map(([key, detail]) => {
      const text = JSON.stringify(detail);
      const searchable = `${key} ${text}`.toLowerCase();
      const score = showFullProfile
        ? 1
        : [...terms].reduce(
            (total, term) => total + (searchable.includes(term) ? 1 : 0),
            0,
          );
      return { key, text, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return entries
    .map(({ key, text }) => `${key}: ${text}`)
    .join("\n");
}

export async function getMemoryContext(query: string) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError?.name === "AuthSessionMissingError") return null;
  if (authError) throw authError;
  if (!user) return null;

  let profile: unknown = null;
  if (isFounder(user)) {
    const { error: seedError } = await supabase
      .from("user_profiles")
      .upsert(
        { user_id: user.id, profile: founderProfile },
        { onConflict: "user_id", ignoreDuplicates: true },
      );
    if (seedError) throw seedError;

    const { data, error } = await supabase
      .from("user_profiles")
      .select("profile")
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) throw error;
    profile = data?.profile ?? null;
  }

  const { data: memories, error: memoriesError } = await supabase
    .from("memories")
    .select("id, category, title, content, updated_at")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(100);
  if (memoriesError) throw memoriesError;

  const profileContext = relevantText(profile, query, 5);
  const terms = getSearchTerms(query);
  const matchingMemories = ((memories ?? []) as SavedMemory[])
    .map((memory) => ({
      memory,
      score: [...terms].reduce(
        (total, term) =>
          total +
          (`${memory.category} ${memory.title} ${memory.content}`
            .toLowerCase()
            .includes(term)
            ? 1
            : 0),
        0,
      ),
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ memory }) => memory);
  const profileText = profileContext
    ? `Relevant founder profile facts:\n${profileContext}`
    : "";
  const memoriesText = matchingMemories.length
    ? `Relevant saved memories:\n${matchingMemories
        .map(({ category, title, content }) => `- [${category}] ${title}: ${content}`)
        .join("\n")}`
    : "";

  return {
    supabase,
    user,
    isFounder: isFounder(user),
    profile: profile as Record<string, unknown> | null,
    memories: ((memories ?? []) as SavedMemory[]),
    context: [profileText, memoriesText].filter(Boolean).join("\n"),
  };
}

export function isFounderAccount(user: User) {
  return isFounder(user);
}

export async function getSignedInUser(client: SupabaseServerClient) {
  const { data: { user }, error } = await client.auth.getUser();
  if (error?.name === "AuthSessionMissingError") return null;
  if (error) throw error;
  return user;
}

export function isMemoryInput(value: unknown): value is {
  category: string;
  title: string;
  content: string;
} {
  if (!value || typeof value !== "object") return false;
  const memory = value as Record<string, unknown>;
  return (
    typeof memory.category === "string" &&
    memory.category.trim().length > 0 &&
    memory.category.trim().length <= 60 &&
    typeof memory.title === "string" &&
    memory.title.trim().length > 0 &&
    memory.title.trim().length <= 120 &&
    typeof memory.content === "string" &&
    memory.content.trim().length > 0 &&
    memory.content.trim().length <= 2000
  );
}
