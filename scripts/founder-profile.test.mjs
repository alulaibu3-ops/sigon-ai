import assert from "node:assert/strict";
import test from "node:test";
import {
  getRelevantFounderProfileContext,
  isFounderKnowledgeQuestion,
} from "../lib/supabase/founder-profile-query.ts";
import {
  DIRECT_FOUNDER_IDENTITY_RESPONSE,
  getRelevantFounderKnowledge,
  isDirectFounderIdentityQuestion,
  isFounderKnowledgeQuestion as isPublicFounderKnowledgeQuestion,
} from "../lib/supabase/founder-knowledge-query.ts";
import {
  FounderProfileStorageError,
  getFounderKnowledgeContext,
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

async function withPublicMockedDatabase(fetchMock, callback) {
  const originalFetch = globalThis.fetch;
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const originalPublishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://database.example";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
  delete process.env.SUPABASE_PUBLISHABLE_KEY;
  globalThis.fetch = fetchMock;
  try {
    await callback();
  } finally {
    globalThis.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    if (originalAnonKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalAnonKey;
    if (originalPublishableKey === undefined) delete process.env.SUPABASE_PUBLISHABLE_KEY;
    else process.env.SUPABASE_PUBLISHABLE_KEY = originalPublishableKey;
  }
}

const publicKnowledgeRecords = [
  { id: "founder-identity", category: "founder", title: "Founder", content: "Ibrahim Alula Makokha is the founder.", tags: [], visibility: "public" },
  { id: "founder-education", category: "founder", title: "Education", content: "University of Eldoret, BIT, 2026.", tags: [], visibility: "public" },
  { id: "founder-professional-background", category: "founder", title: "Professional", content: "Approximately two years in cyber cafes.", tags: [], visibility: "public" },
  { id: "sigon-ai-origin", category: "history", title: "Origin", content: "Named for his nickname; created 15 October 2026.", tags: [], visibility: "public" },
  { id: "sigon-ai-vision", category: "vision", title: "Vision", content: "Useful AI in different languages.", tags: [], visibility: "public" },
  { id: "sigon-pay", category: "project", title: "SIGON PAY", content: "Separate payment project; operational status not confirmed.", tags: [], visibility: "public" },
  { id: "sigon-online-services", category: "project", title: "SIGON Online Services", content: "Separate technology and digital services brand.", tags: [], visibility: "public" },
];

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

test("recognizes founder knowledge prompts, follow-ups, Kiswahili, and model-provider distinction", () => {
  const questions = [
    "Who developed you?",
    "Who is your founder?",
    "Tell me about Ibrahim Alula Makokha.",
    "What inspired SIGON AI?",
    "When was SIGON AI created?",
    "What other projects does your founder have?",
    "Tell me about SIGON AI in Kiswahili.",
    "What is SIGON AI?",
  ];
  for (const question of questions) {
    assert.equal(isPublicFounderKnowledgeQuestion(question, ""), true, question);
  }
  assert.equal(isPublicFounderKnowledgeQuestion("Who developed your underlying AI model?", ""), false);
  assert.equal(
    isPublicFounderKnowledgeQuestion("Who developed your underlying AI model?", "Who created you?"),
    false,
  );
  assert.deepEqual(
    getRelevantFounderKnowledge(publicKnowledgeRecords, "Who developed your underlying AI model?", ""),
    [],
  );
  assert.deepEqual(
    getRelevantFounderKnowledge(publicKnowledgeRecords, "What other projects does your founder have?", "")
      .map(({ id }) => id),
    ["sigon-pay", "sigon-online-services"],
  );
  assert.deepEqual(
    getRelevantFounderKnowledge(publicKnowledgeRecords, "Tell me about SIGON AI in Kiswahili.", "")
      .map(({ id }) => id),
    ["sigon-ai-vision"],
  );
  assert.deepEqual(
    getRelevantFounderKnowledge(publicKnowledgeRecords, "What is SIGON AI?", "")
      .map(({ id }) => id),
    ["sigon-ai-vision"],
  );
  assert.ok(
    getRelevantFounderKnowledge(publicKnowledgeRecords, "When was it created?", "Who created SIGON AI?")
      .some(({ id }) => id === "sigon-ai-origin"),
  );
});

test("retrieves only the requested founder detail for progressive follow-ups", () => {
  const history = "Who is the founder of SIGON AI?";
  assert.equal(
    DIRECT_FOUNDER_IDENTITY_RESPONSE,
    "SIGON AI was founded and created by Ibrahim Alula Makokha, popularly known as Sigon.",
  );
  assert.equal(isDirectFounderIdentityQuestion(history), true);
  assert.deepEqual(
    getRelevantFounderKnowledge(publicKnowledgeRecords, history, "").map(({ id }) => id),
    ["founder-identity"],
  );
  assert.deepEqual(
    getRelevantFounderKnowledge(publicKnowledgeRecords, "Tell me about Ibrahim Alula Makokha.", "")
      .map(({ id }) => id),
    ["founder-identity"],
  );
  assert.deepEqual(
    getRelevantFounderKnowledge(publicKnowledgeRecords, "Tell me more about him.", history)
      .map(({ id }) => id),
    ["founder-identity"],
  );
  assert.deepEqual(
    getRelevantFounderKnowledge(publicKnowledgeRecords, "Where is he from?", history)
      .map(({ id }) => id),
    ["founder-identity"],
  );
  assert.deepEqual(
    getRelevantFounderKnowledge(publicKnowledgeRecords, "What did he study?", history)
      .map(({ id }) => id),
    ["founder-education"],
  );
  assert.deepEqual(
    getRelevantFounderKnowledge(publicKnowledgeRecords, "When did he create SIGON AI?", history)
      .map(({ id }) => id),
    ["sigon-ai-origin"],
  );
  assert.deepEqual(
    getRelevantFounderKnowledge(publicKnowledgeRecords, "Why did he create it?", history)
      .map(({ id }) => id),
    ["sigon-ai-origin"],
  );
  assert.deepEqual(
    getRelevantFounderKnowledge(publicKnowledgeRecords, "What other projects has he created?", history)
      .map(({ id }) => id),
    ["sigon-pay", "sigon-online-services"],
  );
  assert.equal(isDirectFounderIdentityQuestion("Tell me about the founder."), false);
});

test("loads only public founder records using a public key and never a service credential", async () => {
  let requestUrl;
  let requestHeaders;
  await withPublicMockedDatabase(async (url, init) => {
    requestUrl = new URL(url);
    requestHeaders = new Headers(init.headers);
    return new Response(JSON.stringify([
      { ...publicKnowledgeRecords[0], visibility: "public" },
      { ...publicKnowledgeRecords[0], id: "private-record", content: "private data", visibility: "private" },
    ]), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }, async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const context = await getFounderKnowledgeContext("Who developed you?", "");
    assert.equal(requestUrl.pathname, "/rest/v1/founder_knowledge");
    assert.equal(requestUrl.searchParams.get("visibility"), "eq.public");
    assert.equal(requestHeaders.get("apikey"), "test-anon-key");
    assert.equal(requestHeaders.get("authorization"), "Bearer test-anon-key");
    assert.deepEqual(JSON.parse(context), [{
      id: "founder-identity",
      category: "founder",
      title: "Founder",
      content: "Ibrahim Alula Makokha is the founder.",
    }]);
  });
});

test("public knowledge does not fall back to a service-role key", async () => {
  await withMockedDatabase(async () => {
    throw new Error("Public retrieval must not make a service-role request.");
  }, async () => {
    await assert.rejects(
      getFounderKnowledgeContext("Who developed you?", ""),
      (error) => error instanceof FounderProfileStorageError && error.code === "configuration",
    );
  });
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
