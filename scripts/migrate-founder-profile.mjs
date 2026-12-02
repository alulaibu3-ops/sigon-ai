import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";

const MAX_BACKUP_BYTES = 500_000;

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseEnvironmentFile(contents) {
  const values = {};
  for (const line of contents.split(/\r?\n/)) {
    const separator = line.indexOf("=");
    if (separator <= 0 || line.trimStart().startsWith("#")) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) value = value.slice(1, -1);
    values[key] = value;
  }
  return values;
}

async function readLocalEnvironment() {
  try {
    return parseEnvironmentFile(await readFile(resolve(".env.local"), "utf8"));
  } catch (error) {
    if (isRecord(error) && error.code === "ENOENT") return {};
    throw error;
  }
}

async function migrate() {
  const backupPath = process.argv[2];
  if (!backupPath) {
    throw new Error("Usage: node scripts/migrate-founder-profile.mjs <memory-backup.json>");
  }
  const absoluteBackupPath = resolve(backupPath);
  const backupStats = await stat(absoluteBackupPath);
  if (backupStats.size > MAX_BACKUP_BYTES) throw new Error("The backup file is too large.");

  const backup = JSON.parse(await readFile(absoluteBackupPath, "utf8"));
  if (!isRecord(backup) || !isRecord(backup.profile)) {
    throw new Error("The backup does not contain a founder profile.");
  }

  const localEnvironment = await readLocalEnvironment();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || localEnvironment.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || localEnvironment.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the server environment or ignored .env.local.");
  }

  const endpoint = new URL("/rest/v1/founder_profile", supabaseUrl);
  const headers = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    Accept: "application/json",
  };
  const existingUrl = new URL(endpoint);
  existingUrl.searchParams.set("id", "eq.founder");
  existingUrl.searchParams.set("select", "id");
  const existingResponse = await fetch(existingUrl, { headers, cache: "no-store" });
  if (!existingResponse.ok) throw new Error(`Could not check the private profile table (HTTP ${existingResponse.status}).`);
  const existingRows = await existingResponse.json();
  if (!Array.isArray(existingRows)) throw new Error("Supabase returned an unexpected profile table response.");
  if (existingRows.length > 0) throw new Error("A founder profile is already stored; refusing to overwrite it.");

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      ...headers,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify({ id: "founder", profile: backup.profile }),
  });
  if (!response.ok) throw new Error(`Could not save the private founder profile (HTTP ${response.status}).`);
  console.info("Founder profile migration completed. Profile contents were not logged.");
}

try {
  await migrate();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Founder profile migration failed.");
  process.exitCode = 1;
}
