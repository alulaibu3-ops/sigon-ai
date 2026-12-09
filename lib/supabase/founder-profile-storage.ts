import {
  getRelevantFounderProfileContext,
  isFounderKnowledgeQuestion,
  isPrivateFounderProfileQuestion,
} from "./founder-profile-query.ts";
import {
  DIRECT_FOUNDER_IDENTITY_RESPONSE,
  getRelevantFounderKnowledge,
  isDirectFounderIdentityQuestion,
  isFounderKnowledgeQuestion as isPublicFounderKnowledgeQuestion,
  type FounderKnowledgeRecord,
} from "./founder-knowledge-query.ts";

type JsonRecord = Record<string, unknown>;
type FounderKnowledgeDatabaseRow = Omit<FounderKnowledgeRecord, "visibility"> & {
  visibility: "public" | "private";
};

export type FounderProfileStorageErrorCode =
  | "configuration"
  | "permission"
  | "table_missing"
  | "profile_missing"
  | "profile_incomplete"
  | "timeout"
  | "network"
  | "upstream"
  | "invalid_response";

export class FounderProfileStorageError extends Error {
  readonly code: FounderProfileStorageErrorCode;
  readonly httpStatus?: number;
  readonly databaseCode?: string;
  readonly diagnostic?: string;

  constructor(
    code: FounderProfileStorageErrorCode,
    httpStatus?: number,
    databaseCode?: string,
    diagnostic?: string,
  ) {
    super(code);
    this.name = "FounderProfileStorageError";
    this.code = code;
    this.httpStatus = httpStatus;
    this.databaseCode = databaseCode;
    this.diagnostic = diagnostic;
  }
}

const PROFILE_REQUEST_TIMEOUT_MS = 5_000;
const PROFILE_RETRY_DELAYS_MS = [200, 500];

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFounderKnowledgeDatabaseRow(value: unknown): value is FounderKnowledgeDatabaseRow {
  return isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.category === "string" &&
    typeof value.title === "string" &&
    typeof value.content === "string" &&
    Array.isArray(value.tags) &&
    value.tags.every((tag) => typeof tag === "string") &&
    (value.visibility === "public" || value.visibility === "private");
}

function getServiceCredential() {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (serviceRoleKey) {
    return {
      apiKey: serviceRoleKey,
      authorization: `Bearer ${serviceRoleKey}`,
    };
  }
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (secretKey) {
    return {
      apiKey: secretKey,
      ...(secretKey.startsWith("sb_secret_")
        ? {}
        : { authorization: `Bearer ${secretKey}` }),
    };
  }
  return null;
}

function getPublicCredential() {
  const apiKey =
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!apiKey) return null;
  return {
    apiKey,
    ...(!apiKey.startsWith("sb_publishable_")
      ? { authorization: `Bearer ${apiKey}` }
      : {}),
  };
}

function isRetryable(error: unknown): error is FounderProfileStorageError {
  return error instanceof FounderProfileStorageError &&
    (error.code === "network" || error.code === "timeout" || error.code === "upstream");
}

async function waitBeforeRetry(delayMs: number) {
  await new Promise((resolve) => setTimeout(resolve, delayMs));
}

async function readDatabaseError(response: Response) {
  try {
    const body: unknown = await response.clone().json();
    if (!isRecord(body)) return {};
    return {
      ...(typeof body.code === "string" ? { databaseCode: body.code.slice(0, 40) } : {}),
      ...(typeof body.message === "string" ? { diagnostic: body.message.slice(0, 300) } : {}),
    };
  } catch {
    return {};
  }
}

async function loadFounderProfile(): Promise<JsonRecord> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const credential = getServiceCredential();
  if (!supabaseUrl || !credential) {
    throw new FounderProfileStorageError("configuration");
  }

  let endpoint: URL;
  try {
    endpoint = new URL("/rest/v1/founder_profile", supabaseUrl);
    if (endpoint.protocol !== "https:" && endpoint.hostname !== "localhost") {
      throw new Error("Invalid Supabase protocol.");
    }
  } catch {
    throw new FounderProfileStorageError("configuration");
  }
  endpoint.searchParams.set("id", "eq.founder");
  endpoint.searchParams.set("select", "profile");

  for (let attempt = 0; attempt <= PROFILE_RETRY_DELAYS_MS.length; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), PROFILE_REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(endpoint, {
        headers: {
          apikey: credential.apiKey,
          ...(credential.authorization ? { Authorization: credential.authorization } : {}),
          Accept: "application/json",
        },
        cache: "no-store",
        signal: controller.signal,
      });

      const databaseError = response.ok ? {} : await readDatabaseError(response);
      if (response.status === 401 || response.status === 403) {
        throw new FounderProfileStorageError("permission", response.status, databaseError.databaseCode, databaseError.diagnostic);
      }
      if (response.status === 404) {
        throw new FounderProfileStorageError(
          databaseError.databaseCode === "PGRST205" ? "table_missing" : "upstream",
          response.status,
          databaseError.databaseCode,
          databaseError.diagnostic,
        );
      }
      if (response.status === 408 || response.status === 429 || response.status >= 500) {
        throw new FounderProfileStorageError("upstream", response.status, databaseError.databaseCode, databaseError.diagnostic);
      }
      if (!response.ok) {
        throw new FounderProfileStorageError("upstream", response.status, databaseError.databaseCode, databaseError.diagnostic);
      }

      let rows: unknown;
      try {
        rows = await response.json();
      } catch {
        throw new FounderProfileStorageError("invalid_response", response.status);
      }
      if (!Array.isArray(rows)) {
        throw new FounderProfileStorageError("invalid_response", response.status);
      }
      if (rows.length === 0) throw new FounderProfileStorageError("profile_missing");
      if (!isRecord(rows[0]) || !isRecord(rows[0].profile)) {
        throw new FounderProfileStorageError("invalid_response", response.status);
      }
      return rows[0].profile;
    } catch (error) {
      const storageError = error instanceof FounderProfileStorageError
        ? error
        : new FounderProfileStorageError(
            controller.signal.aborted ? "timeout" : "network",
          );
      if (!isRetryable(storageError) || attempt >= PROFILE_RETRY_DELAYS_MS.length) {
        throw storageError;
      }
    } finally {
      clearTimeout(timeout);
    }
    await waitBeforeRetry(PROFILE_RETRY_DELAYS_MS[attempt]);
  }

  throw new FounderProfileStorageError("upstream");
}

async function loadPublicFounderKnowledge(): Promise<FounderKnowledgeRecord[]> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const credential = getPublicCredential();
  if (!supabaseUrl || !credential) {
    throw new FounderProfileStorageError("configuration");
  }

  let endpoint: URL;
  try {
    endpoint = new URL("/rest/v1/founder_knowledge", supabaseUrl);
    if (endpoint.protocol !== "https:" && endpoint.hostname !== "localhost") {
      throw new Error("Invalid Supabase protocol.");
    }
  } catch {
    throw new FounderProfileStorageError("configuration");
  }
  endpoint.searchParams.set("visibility", "eq.public");
  endpoint.searchParams.set("select", "id,category,title,content,tags,visibility");

  for (let attempt = 0; attempt <= PROFILE_RETRY_DELAYS_MS.length; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), PROFILE_REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(endpoint, {
        headers: {
          apikey: credential.apiKey,
          ...(credential.authorization ? { Authorization: credential.authorization } : {}),
          Accept: "application/json",
        },
        cache: "no-store",
        signal: controller.signal,
      });
      const databaseError = response.ok ? {} : await readDatabaseError(response);
      if (response.status === 401 || response.status === 403) {
        throw new FounderProfileStorageError("permission", response.status, databaseError.databaseCode, databaseError.diagnostic);
      }
      if (response.status === 404) {
        throw new FounderProfileStorageError(
          databaseError.databaseCode === "PGRST205" ? "table_missing" : "upstream",
          response.status,
          databaseError.databaseCode,
          databaseError.diagnostic,
        );
      }
      if (response.status === 408 || response.status === 429 || response.status >= 500) {
        throw new FounderProfileStorageError("upstream", response.status, databaseError.databaseCode, databaseError.diagnostic);
      }
      if (!response.ok) {
        throw new FounderProfileStorageError("upstream", response.status, databaseError.databaseCode, databaseError.diagnostic);
      }

      let rows: unknown;
      try {
        rows = await response.json();
      } catch {
        throw new FounderProfileStorageError("invalid_response", response.status);
      }
      if (!Array.isArray(rows) || !rows.every(isFounderKnowledgeDatabaseRow)) {
        throw new FounderProfileStorageError("invalid_response", response.status);
      }
      return rows
        .filter((row) => row.visibility === "public")
        .map((row) => ({
          id: row.id,
          category: row.category,
          title: row.title,
          content: row.content,
          tags: row.tags,
          visibility: "public" as const,
        }));
    } catch (error) {
      const storageError = error instanceof FounderProfileStorageError
        ? error
        : new FounderProfileStorageError(
            controller.signal.aborted ? "timeout" : "network",
          );
      if (!isRetryable(storageError) || attempt >= PROFILE_RETRY_DELAYS_MS.length) {
        throw storageError;
      }
    } finally {
      clearTimeout(timeout);
    }
    await waitBeforeRetry(PROFILE_RETRY_DELAYS_MS[attempt]);
  }

  throw new FounderProfileStorageError("upstream");
}

export async function getFounderProfileContext(query: string, recentHistory: string): Promise<string | null> {
  if (!isFounderKnowledgeQuestion(query, recentHistory)) return null;
  const profile = await loadFounderProfile();
  const context = getRelevantFounderProfileContext(profile, query, recentHistory);
  if (!context || context === "{}") {
    throw new FounderProfileStorageError("profile_incomplete");
  }
  return context;
}

export async function getFounderKnowledgeContext(
  query: string,
  recentHistory: string,
): Promise<string | null> {
  if (!isPublicFounderKnowledgeQuestion(query, recentHistory)) return null;
  const records = await loadPublicFounderKnowledge();
  const relevant = getRelevantFounderKnowledge(records, query, recentHistory);
  if (!relevant.length) {
    throw new FounderProfileStorageError("profile_incomplete");
  }
  return JSON.stringify(relevant.map(({ id, category, title, content }) => ({
    id,
    category,
    title,
    content,
  })));
}

export {
  DIRECT_FOUNDER_IDENTITY_RESPONSE,
  isDirectFounderIdentityQuestion,
  isPrivateFounderProfileQuestion,
};
