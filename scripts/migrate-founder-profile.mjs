import { readFile, realpath, stat, writeFile } from "node:fs/promises";
import { basename, dirname, relative, resolve, sep } from "node:path";
import { mergeProfile } from "./profile-merge.mjs";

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
  const updatePath = process.argv[2];
  const existingProfileBackupPath = process.argv[3];
  const legacyProfileExportPath = process.argv[4];
  if (!updatePath) {
    throw new Error(
      "Usage: node scripts/migrate-founder-profile.mjs <founder-profile-update.json> [existing-profile-backup.json] [legacy-profile-export.json]",
    );
  }
  const absoluteUpdatePath = resolve(updatePath);
  const updateStats = await stat(absoluteUpdatePath);
  if (updateStats.size > MAX_BACKUP_BYTES) throw new Error("The founder profile update file is too large.");

  const update = JSON.parse(await readFile(absoluteUpdatePath, "utf8"));
  if (!isRecord(update) || !isRecord(update.profile)) {
    throw new Error("The update file does not contain a founder profile.");
  }

  let legacyProfile = {};
  if (legacyProfileExportPath) {
    const absoluteLegacyPath = resolve(legacyProfileExportPath);
    if (absoluteLegacyPath === absoluteUpdatePath) {
      throw new Error("The update and legacy export paths must be different.");
    }
    const legacyStats = await stat(absoluteLegacyPath);
    if (legacyStats.size > MAX_BACKUP_BYTES) throw new Error("The legacy profile export is too large.");
    const legacyExport = JSON.parse(await readFile(absoluteLegacyPath, "utf8"));
    if (!isRecord(legacyExport)) throw new Error("The legacy export must contain a JSON object.");
    if (legacyExport.profile !== undefined) {
      if (!isRecord(legacyExport.profile)) throw new Error("The legacy profile must be a JSON object.");
      legacyProfile = legacyExport.profile;
    }
  }

  const localEnvironment = await readLocalEnvironment();
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || localEnvironment.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    localEnvironment.SUPABASE_SERVICE_ROLE_KEY;
  const secretKey =
    process.env.SUPABASE_SECRET_KEY ||
    localEnvironment.SUPABASE_SECRET_KEY;
  const databaseKey = serviceRoleKey || secretKey;
  if (!supabaseUrl || !databaseKey) {
    throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEY in the server environment or ignored .env.local.");
  }

  const endpoint = new URL("/rest/v1/founder_profile", supabaseUrl);
  const headers = {
    apikey: databaseKey,
    ...(!serviceRoleKey && databaseKey.startsWith("sb_secret_")
      ? {}
      : { Authorization: `Bearer ${databaseKey}` }),
    Accept: "application/json",
  };
  const existingUrl = new URL(endpoint);
  existingUrl.searchParams.set("id", "eq.founder");
  existingUrl.searchParams.set("select", "id,profile,updated_at");
  const existingResponse = await fetch(existingUrl, { headers, cache: "no-store" });
  if (!existingResponse.ok) {
    let diagnostic = "";
    try {
      const errorBody = await existingResponse.json();
      if (isRecord(errorBody)) {
        diagnostic = [errorBody.code, errorBody.message]
          .filter((part) => typeof part === "string")
          .join(": ");
      }
    } catch {
      diagnostic = "";
    }
    const tableMissing = existingResponse.status === 404 && diagnostic.includes("PGRST205");
    if (tableMissing) {
      throw new Error("The public.founder_profile table is missing. Apply the private-founder-profile schema migration before importing profile data.");
    }
    throw new Error(
      `Could not check the private profile table (HTTP ${existingResponse.status}${diagnostic ? `; ${diagnostic}` : ""}).`,
    );
  }
  const existingRows = await existingResponse.json();
  if (!Array.isArray(existingRows)) throw new Error("Supabase returned an unexpected profile table response.");
  if (existingRows.length > 1) throw new Error("Supabase returned multiple founder profiles; refusing to update them.");

  let mergedProfile = mergeProfile(legacyProfile, update.profile);
  if (existingRows.length === 1) {
    const existing = existingRows[0];
    if (!isRecord(existing) || !isRecord(existing.profile) || typeof existing.updated_at !== "string") {
      throw new Error("The existing Supabase profile is incomplete; refusing to update it.");
    }
    if (!existingProfileBackupPath) {
      throw new Error("An existing profile was found. Supply a backup path outside the repository before merging.");
    }
    const absoluteExistingBackupPath = resolve(existingProfileBackupPath);
    if (
      absoluteExistingBackupPath === absoluteUpdatePath ||
      absoluteExistingBackupPath === resolve(legacyProfileExportPath || "")
    ) {
      throw new Error("The existing profile backup must use a separate path.");
    }
    const backupStats = await stat(absoluteExistingBackupPath).catch((error) => {
      if (isRecord(error) && error.code === "ENOENT") return null;
      throw error;
    });
    if (backupStats) throw new Error("The existing profile backup path already exists; choose a new path.");
    const repositoryRoot = await realpath(resolve("."));
    const backupDirectory = await realpath(dirname(absoluteExistingBackupPath));
    const verifiedBackupPath = resolve(backupDirectory, basename(absoluteExistingBackupPath));
    const backupRelativePath = relative(repositoryRoot, verifiedBackupPath);
    if (
      backupRelativePath === "" ||
      (backupRelativePath !== ".." && !backupRelativePath.startsWith(`..${sep}`))
    ) {
      throw new Error("Store the existing profile backup outside the repository.");
    }
    const backupContent = JSON.stringify(
      { exportedAt: new Date().toISOString(), profile: existing.profile },
      null,
      2,
    );
    if (Buffer.byteLength(backupContent, "utf8") > MAX_BACKUP_BYTES) {
      throw new Error("The existing profile is too large to back up safely.");
    }
    await writeFile(
      verifiedBackupPath,
      backupContent,
      { encoding: "utf8", flag: "wx" },
    );
    mergedProfile = mergeProfile(
      mergeProfile(legacyProfile, existing.profile),
      update.profile,
    );

    const updateUrl = new URL(endpoint);
    updateUrl.searchParams.set("id", "eq.founder");
    updateUrl.searchParams.set("updated_at", `eq.${existing.updated_at}`);
    const updateResponse = await fetch(updateUrl, {
      method: "PATCH",
      headers: {
        ...headers,
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify({ profile: mergedProfile, updated_at: new Date().toISOString() }),
    });
    if (!updateResponse.ok) {
      throw new Error(`Could not merge the private founder profile (HTTP ${updateResponse.status}).`);
    }
    const updatedRows = await updateResponse.json();
    if (!Array.isArray(updatedRows) || updatedRows.length !== 1) {
      throw new Error("The founder profile changed during migration. The backup was preserved; retry the merge.");
    }
    console.info(`Founder profile merged. Existing profile backup saved to ${verifiedBackupPath}.`);
    return;
  }

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      ...headers,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify({ id: "founder", profile: mergedProfile }),
  });
  if (!response.ok) throw new Error(`Could not save the private founder profile (HTTP ${response.status}).`);
  const insertedRows = await response.json();
  if (!Array.isArray(insertedRows) || insertedRows.length !== 1) {
    throw new Error("Supabase did not confirm the founder profile insert.");
  }
  console.info("Founder profile initialized. Profile contents were not logged.");
}

try {
  await migrate();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Founder profile migration failed.");
  process.exitCode = 1;
}
