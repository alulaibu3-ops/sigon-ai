import assert from "node:assert/strict";
import test from "node:test";
import {
  getRelevantFounderProfileContext,
  isFounderKnowledgeQuestion,
} from "../lib/supabase/founder-profile-query.ts";
import {
  FounderProfileStorageError,
  getFounderProfileContext,
} from "../lib/supabase/founder-profile-storage.ts";
import { mergeProfile } from "./profile-merge.mjs";

const profile = {
  identity: {
    fullName: "Founder Example",
    nickname: "Example",
    homeArea: "Origin Town",
    currentLocation: "Current Town",
  },
  education: {
    university: "Sample University",
    qualification: "Sample Degree",
    primarySchool: "Sample Primary",
    secondarySchool: "Sample Secondary",
  },
  sigonAi: {
    founder: "Founder Example",
    creationYear: 2024,
    nameOrigin: "The brand uses its founder's nickname.",
    originStory: "A sample origin story.",
    projects: ["Sample AI", "Sample Payment App"],
  },
  personalRelationship: {
    person: "Alias A (Alias B)",
    context: "Studies a sample course at Sample University.",
  },
  girlfriend: {
    knownNames: ["Maya", "Mayah", "Raziah"],
    relationship: "Girlfriend of Founder Example",
    relationshipStarted: 2020,
    country: "Sample Country",
    university: "Sample University",
    course: "Sample Course",
    countyOfOrigin: "Sample County",
    primarySchool: "Sample Primary",
    secondarySchool: "Sample Secondary",
    expression: "Sample expression.",
  },
};

function readContext(query, history = "") {
  const context = getRelevantFounderProfileContext(profile, query, history);
  return context ? JSON.parse(context) : null;
}

async function withMockedDatabase(fetchMock, callback) {
  const originalFetch = globalThis.fetch;
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const originalSecretKey = process.env.SUPABASE_SECRET_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://database.example";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role";
  delete process.env.SUPABASE_SECRET_KEY;
  globalThis.fetch = fetchMock;
  try {
    await callback();
  } finally {
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    if (originalServiceKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = originalServiceKey;
    if (originalSecretKey === undefined) delete process.env.SUPABASE_SECRET_KEY;
    else process.env.SUPABASE_SECRET_KEY = originalSecretKey;
  }
}

test("keeps ordinary questions separate from founder knowledge", () => {
  assert.equal(isFounderKnowledgeQuestion("What is photosynthesis?", ""), false);
  assert.equal(isFounderKnowledgeQuestion("What does Maya Angelou write about?", ""), false);
  assert.equal(isFounderKnowledgeQuestion("Who is Ibrahim Pasha?", ""), false);
  assert.equal(isFounderKnowledgeQuestion("My girlfriend likes gardening; suggest a plant.", ""), false);
  assert.equal(readContext("What is photosynthesis?"), null);
});

test("recognizes the girlfriend without disclosing unrelated profile sections", () => {
  assert.deepEqual(readContext("Who is Maya?"), {
    girlfriend: {
      knownNames: ["Maya", "Mayah", "Raziah"],
      relationship: "Girlfriend of Founder Example",
    },
  });
});

test("retrieves only study details for a Kiswahili question", () => {
  assert.deepEqual(readContext("Maya anasoma wapi?"), {
    girlfriend: { university: "Sample University" },
  });
});

test("recognizes Sheng aliases and the girl-behind-the-smiles expression", () => {
  assert.deepEqual(readContext("Dem wa Sigon anaitwa nani?").girlfriend.knownNames, [
    "Maya",
    "Mayah",
    "Raziah",
  ]);
  assert.equal(
    readContext("Huyo msichana wa nyuma ya smile za Sigon ni nani?").girlfriend.expression,
    "Sample expression.",
  );
});

test("uses a recent relationship question to resolve follow-ups", () => {
  assert.deepEqual(readContext("What course is she pursuing?", "Who is Maya?"), {
    girlfriend: { course: "Sample Course" },
  });
  assert.deepEqual(readContext("Who is his girlfriend?", "Who created you?").girlfriend.knownNames, [
    "Maya",
    "Mayah",
    "Raziah",
  ]);
});

test("does not claim a canonical name that is not stored", () => {
  const result = readContext("What is her real name?", "Who is Maya?");
  assert.deepEqual(result.girlfriend, {
    knownNames: ["Maya", "Mayah", "Raziah"],
    relationship: "Girlfriend of Founder Example",
  });
  assert.equal("canonicalName" in result.girlfriend, false);
});

test("retrieves founder education and projects without girlfriend details", () => {
  const creator = readContext("Who created you?");
  assert.equal(creator.identity.fullName, "Founder Example");

  const hometown = readContext("Where is Sigon from?");
  assert.equal(hometown.identity.homeArea, "Origin Town");
  assert.equal("currentLocation" in hometown.identity, false);

  const currentTown = readContext("Where does Sigon currently live?");
  assert.equal(currentTown.identity.currentLocation, "Current Town");

  const education = readContext("Sigon alisomea course gani?");
  assert.equal(education.education.qualification, "Sample Degree");
  assert.equal("girlfriend" in education, false);

  const projects = readContext("What projects has he developed?", "Who created you?");
  assert.deepEqual(projects.sigonAi.projects, ["Sample AI", "Sample Payment App"]);
  assert.equal("girlfriend" in projects, false);

  const brandOrigin = readContext("Why is your name SIGON?");
  assert.equal(brandOrigin.sigonAi.nameOrigin, "The brand uses its founder's nickname.");
  assert.equal(brandOrigin.sigonAi.originStory, "A sample origin story.");
  assert.equal("creationYear" in brandOrigin.sigonAi, false);

  const creationYear = readContext("When was SIGON AI created?");
  assert.equal(creationYear.sigonAi.creationYear, 2024);
});

test("retrieves only requested girlfriend education and relationship facts", () => {
  assert.deepEqual(readContext("Where is Maya from?").girlfriend, {
    country: "Sample Country",
    countyOfOrigin: "Sample County",
  });
  assert.deepEqual(readContext("Which primary and secondary schools did Maya attend?").girlfriend, {
    primarySchool: "Sample Primary",
    secondarySchool: "Sample Secondary",
  });
  assert.deepEqual(readContext("When did Ibrahim and Maya start dating?").girlfriend, {
    relationshipStarted: 2020,
  });
});

test("deep-merges updates while retaining existing facts and additions", () => {
  assert.deepEqual(
    mergeProfile(
      { identity: { fullName: "Old value", verifiedDetail: "Keep me" }, projects: ["Existing project"] },
      { identity: { fullName: "Founder correction" }, projects: ["New project"] },
    ),
    {
      identity: { fullName: "Founder correction", verifiedDetail: "Keep me" },
      projects: ["Existing project", "New project"],
    },
  );
});

test("retries a transient database failure and injects retrieved facts", async () => {
  let requests = 0;
  await withMockedDatabase(async () => {
    requests += 1;
    if (requests === 1) throw new Error("temporary network failure");
    return new Response(JSON.stringify([{ profile }]), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }, async () => {
    const context = await getFounderProfileContext("Who is Maya?", "");
    assert.equal(requests, 2);
    assert.deepEqual(JSON.parse(context), {
      girlfriend: {
        knownNames: ["Maya", "Mayah", "Raziah"],
        relationship: "Girlfriend of Founder Example",
      },
    });
  });
});

test("supports a server-only Supabase secret key without sending it as a bearer token", async () => {
  let requestHeaders;
  await withMockedDatabase(async (_url, init) => {
    requestHeaders = new Headers(init.headers);
    return new Response(JSON.stringify([{ profile }]), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }, async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    process.env.SUPABASE_SECRET_KEY = "sb_secret_test-only";
    await getFounderProfileContext("Who is Maya?", "");
    assert.equal(requestHeaders.get("apikey"), "sb_secret_test-only");
    assert.equal(requestHeaders.get("authorization"), null);
  });
});

test("distinguishes a missing table, missing row, and permission failure", async () => {
  const cases = [
    { status: 404, code: "PGRST205", expected: "table_missing" },
    { status: 200, body: [], expected: "profile_missing" },
    { status: 403, code: "42501", expected: "permission" },
  ];
  for (const current of cases) {
    await withMockedDatabase(async () => new Response(
      JSON.stringify(current.body ?? { code: current.code, message: "safe database diagnostic" }),
      { status: current.status, headers: { "Content-Type": "application/json" } },
    ), async () => {
      await assert.rejects(
        getFounderProfileContext("Who is Maya?", ""),
        (error) => error instanceof FounderProfileStorageError &&
          error.code === current.expected &&
          (current.code ? error.databaseCode === current.code : true),
      );
    });
  }
});

test("reports incomplete records and retries transient HTTP errors", async () => {
  await withMockedDatabase(async () => new Response(JSON.stringify([{ profile: {} }]), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  }), async () => {
    await assert.rejects(
      getFounderProfileContext("Who is Maya?", ""),
      (error) => error instanceof FounderProfileStorageError && error.code === "profile_incomplete",
    );
  });

  let requests = 0;
  await withMockedDatabase(async () => {
    requests += 1;
    return new Response(JSON.stringify({ code: "50000", message: "temporary outage" }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }, async () => {
    await assert.rejects(
      getFounderProfileContext("Who is Maya?", ""),
      (error) => error instanceof FounderProfileStorageError && error.code === "upstream",
    );
    assert.equal(requests, 3);
  });
});
