import assert from "node:assert/strict";
import test from "node:test";
import {
  getRelevantFounderProfileContext,
  isFounderKnowledgeQuestion,
} from "../lib/supabase/founder-profile-query.ts";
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
