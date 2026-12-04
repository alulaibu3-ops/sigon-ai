import "server-only";

import {
  getRelevantFounderProfileContext,
  isFounderKnowledgeQuestion,
} from "@/lib/supabase/founder-profile-query";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function loadFounderProfile(): Promise<JsonRecord> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Founder profile storage is not configured.");
  }

  const endpoint = new URL("/rest/v1/founder_profile", supabaseUrl);
  endpoint.searchParams.set("id", "eq.founder");
  endpoint.searchParams.set("select", "profile");
  const response = await fetch(endpoint, {
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      Accept: "application/json",
    },
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Could not retrieve the founder profile.");

  const rows: unknown = await response.json();
  if (!Array.isArray(rows) || !isRecord(rows[0]) || !isRecord(rows[0].profile)) {
    throw new Error("The founder profile has not been migrated.");
  }
  return rows[0].profile;
}

export async function getFounderProfileContext(query: string, recentHistory: string): Promise<string | null> {
  if (!isFounderKnowledgeQuestion(query, recentHistory)) return null;
  const profile = await loadFounderProfile();
  return getRelevantFounderProfileContext(profile, query, recentHistory);
}
