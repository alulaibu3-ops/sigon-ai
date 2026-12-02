import "server-only";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function selectFields(section: unknown, fields: string[]) {
  if (!isRecord(section)) return {};
  const selected: JsonRecord = {};
  for (const field of fields) {
    if (section[field] !== undefined) selected[field] = section[field];
  }
  return selected;
}

function selectRelevantSections(profile: JsonRecord, query: string) {
  const lower = query.toLowerCase();
  const broadQuestion = /\b(tell me about|what do you know about|describe|background|overview)\b/i.test(lower);
  const relevant: JsonRecord = {};
  const identityFields = new Set<string>();
  if (broadQuestion) {
    for (const field of ["fullName", "nickname", "nationality", "country", "homeArea", "currentLocation", "roles", "brand"]) {
      identityFields.add(field);
    }
  } else {
    if (/\b(ibrahim|founder|creator|developer|who made you|who built you|who created you|created you|who is behind)\b/i.test(lower)) {
      for (const field of ["fullName", "nickname", "roles", "brand"]) identityFields.add(field);
    }
    if (/\b(from|origin|nationality|country|hometown|where)\b/i.test(lower)) {
      for (const field of ["nationality", "country", "homeArea"]) identityFields.add(field);
    }
    if (/\b(current|currently|now|live|lives|based|location)\b/i.test(lower)) {
      identityFields.add("currentLocation");
    }
  }
  const identity = selectFields(profile.identity, [...identityFields]);
  if (Object.keys(identity).length > 0) relevant.identity = identity;

  if (broadQuestion || /\b(education|study|studied|university|school|qualification|degree|graduate)\b/i.test(lower)) {
    const educationFields = ["university", "qualification", "graduationYear"];
    if (broadQuestion || /\b(primary|secondary|school)\b/i.test(lower)) {
      educationFields.push("primarySchool", "secondarySchool");
    }
    if (/\b(grade|grades|kcse|marks|results)\b/i.test(lower)) educationFields.push("kcseGrades");
    const education = selectFields(profile.education, educationFields);
    if (Object.keys(education).length > 0) relevant.education = education;
  }

  if (broadQuestion || /\b(work|worked|career|job|professional|experience|skill|skills|project|projects|business)\b/i.test(lower)) {
    const professionalFields = ["experience"];
    if (/\b(skill|skills|excel|word|access|typing)\b/i.test(lower)) professionalFields.push("skills");
    const professional = selectFields(profile.professional, professionalFields);
    if (Object.keys(professional).length > 0) relevant.professional = professional;
  }

  if (broadQuestion || /\b(sigon|project|projects|develop|development|built|created|technology|technologies|website|github|repository|backend|frontend)\b/i.test(lower)) {
    const sigonFields = ["founder"];
    const asksWhen = /\b(when|year|date)\b/i.test(lower);
    if (
      broadQuestion ||
      /\b(technology|technologies|stack|code)\b/i.test(lower) ||
      (!asksWhen && /\b(develop|development|built)\b/i.test(lower))
    ) {
      sigonFields.push("technologies");
    }
    if (/\b(website|frontend|backend|url|link|repository|github)\b/i.test(lower)) {
      sigonFields.push("repository", "frontend", "backend");
    }
    const sigonAi = selectFields(profile.sigonAi, sigonFields);
    if (Object.keys(sigonAi).length > 0) relevant.sigonAi = sigonAi;
  }

  if (broadQuestion || /\b(interest|interests|ambition|ambitions|goal|goals)\b/i.test(lower)) {
    const interests = selectFields(profile.interestsAndAmbitions, ["interests", "longTermAmbition"]);
    if (Object.keys(interests).length > 0) relevant.interestsAndAmbitions = interests;
  }
  return relevant;
}

function isFounderQuestion(query: string) {
  return /\b(ibrahim|founder|creator|developer|personal background|who made you|who built you|who created you|created you|developed you|who is behind)\b/i.test(query) ||
    /\bsigon(?:\s+ai)?\b.{0,100}\b(created|developed|built|started|launched|development history)\b/i.test(query);
}

function isFounderFollowUp(query: string) {
  return /\b(he|him|his|she|her|they|their|it|that person)\b/i.test(query);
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
  const directFounderQuestion = isFounderQuestion(query);
  if (!directFounderQuestion && !(isFounderFollowUp(query) && isFounderQuestion(recentHistory))) return null;
  const profile = await loadFounderProfile();
  const relevant = selectRelevantSections(profile, query);
  if (Object.keys(relevant).length === 0) return null;
  return JSON.stringify(relevant);
}
