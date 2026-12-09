type JsonRecord = Record<string, unknown>;

const GIRLFRIEND_NAMES = /\b(maya|mayah|raziah)\b/i;
const RELATIONSHIP_TERMS = /\b(girlfriend|partner|dem|mpenzi|mchumba)\b/i;
const FOUNDER_TERMS =
  /\b(founder|who made you|who built you|who created you|created you|developed you|who is behind|your creator|your owner|sigon)\b/i;
const PROFILE_FOLLOW_UP =
  /\b(he|him|his|she|her|hers|they|their|it|huyo|yeye|yake|wake)\b/i;
const GIRL_BEHIND_SIGON_SMILES =
  /\b(girl|msichana)\b.{0,50}\b(behind|nyuma)\b.{0,50}\b(sig[oó]n|smile|smiles|tabasamu)\b/i;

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

function hasBroadQuestion(query: string) {
  return /\b(tell me about|what do you know about|describe|background|overview)\b/i.test(query);
}

function isRelationshipQuestion(query: string) {
  return !/\bmaya\s+angelou\b/i.test(query) &&
    (GIRLFRIEND_NAMES.test(query) ||
    (RELATIONSHIP_TERMS.test(query) && /\b(sigon|ibrahim|founder|your)\b/i.test(query)) ||
    GIRL_BEHIND_SIGON_SMILES.test(query) ||
    /\b(dem|msichana)\b.{0,40}\b(sig[oó]n|ibrahim)\b/i.test(query));
}

export function isPrivateFounderProfileQuestion(query: string, recentHistory: string) {
  return isRelationshipQuestion(query) ||
    (!isRelationshipQuestion(query) &&
      isProfileFollowUp(query) &&
      (isRelationshipQuestion(recentHistory) ||
        isFounderQuestion(recentHistory) && RELATIONSHIP_TERMS.test(query)));
}

function isFounderQuestion(query: string) {
  const mentionsFounderName =
    /\bibrahim(?:\s+(?:alula(?:\s+makokha)?|makokha))?\b/i.test(query) &&
    !/\bibrahim\s+(?!alula\b|makokha\b)[a-z]+\b/i.test(query);
  return mentionsFounderName ||
    FOUNDER_TERMS.test(query) ||
    /\bsigon(?:\s+ai)?\b.{0,100}\b(created|developed|built|started|launched|development history|name|ni nani|alisomea|ametoka)\b/i.test(query);
}

function isProfileFollowUp(query: string) {
  return PROFILE_FOLLOW_UP.test(query) ||
    /\b(course|kozi|study|studied|anasoma|school|shule|university|chuo|from|county|where|wapi|when|lini|name|jina|dating|date|year|mwaka|project|projects|business|skill|skills|work|career|qualification|degree|interest)\b/i.test(query);
}

function selectIdentity(profile: JsonRecord, query: string, broadQuestion: boolean) {
  const identityFields: string[] = [];
  if (broadQuestion || /\b(who|nani|name|jina|creator|created|founder|behind)\b/i.test(query)) {
    identityFields.push("fullName", "nickname", "roles", "brand");
  }
  if (broadQuestion || /\b(from|origin|nationality|country|hometown|county|ametoka)\b/i.test(query)) {
    identityFields.push("nationality", "country", "homeArea");
  }
  if (/\b(current|currently|now|live|lives|based|location|town|living)\b/i.test(query)) {
    identityFields.push("currentLocation");
  }
  return selectFields(profile.identity, [...new Set(identityFields)]);
}

function selectEducation(profile: JsonRecord, query: string, broadQuestion: boolean) {
  if (!broadQuestion && !/\b(education|study|studied|university|school|qualification|degree|graduate|alisomea|course|kozi)\b/i.test(query)) {
    return {};
  }
  const educationFields = ["university", "qualification", "graduationYear"];
  if (broadQuestion || /\b(primary|secondary|schools|school|shule)\b/i.test(query)) {
    educationFields.push("primarySchool", "secondarySchool");
  }
  if (/\b(grade|grades|kcse|marks|results)\b/i.test(query)) educationFields.push("kcseGrades");
  return selectFields(profile.education, educationFields);
}

function selectProfessional(profile: JsonRecord, query: string, broadQuestion: boolean) {
  if (!broadQuestion && !/\b(work|worked|career|job|professional|experience|skill|skills|excel|word|access|typing)\b/i.test(query)) {
    return {};
  }
  const fields = ["experience"];
  if (broadQuestion || /\b(skill|skills|excel|word|access|typing)\b/i.test(query)) fields.push("skills");
  return selectFields(profile.professional, fields);
}

function selectSigonAi(profile: JsonRecord, query: string, broadQuestion: boolean) {
  if (!broadQuestion && !/\b(sigon|project|projects|develop|development|built|created|technology|technologies|website|github|repository|backend|frontend|name|vision|year)\b/i.test(query)) {
    return {};
  }
  const fields: string[] = ["founder"];
  if (broadQuestion || /\b(technology|technologies|stack|code)\b/i.test(query)) fields.push("technologies");
  if (/\b(project|projects|develop|development|built)\b/i.test(query)) fields.push("projects");
  if (/\b(why|name|origin|meaning|stand for)\b/i.test(query)) fields.push("nameOrigin", "originStory");
  if (/\b(vision|goal|ambition)\b/i.test(query)) fields.push("vision");
  if (/\b(when|year|date)\b/i.test(query)) fields.push("creationYear");
  if (/\b(website|frontend|backend|url|link|repository|github)\b/i.test(query)) {
    fields.push("repository", "frontend", "backend");
  }
  return selectFields(profile.sigonAi, [...new Set(fields)]);
}

function selectGirlfriend(profile: JsonRecord, query: string, broadQuestion: boolean, followUp: boolean) {
  const section = profile.girlfriend;
  const fields: string[] = [];
  const asksIdentity = broadQuestion || /\b(who|nani|name|jina|girlfriend|dem|mpenzi|mchumba)\b/i.test(query);
  if (asksIdentity) fields.push("knownNames", "relationship");
  if (
    broadQuestion ||
    /\b(university|study|studies|studied|where.*study|anasoma|chuo)\b/i.test(query)
  ) fields.push("university");
  if (
    broadQuestion ||
    /\b(course|kozi|pursu|studying|study)\b/i.test(query)
  ) fields.push("course");
  if (/\b(real|legal|canonical|birth)\b/i.test(query)) fields.push("canonicalName");
  if (/\b(year|academic|first year|which year|mwaka)\b/i.test(query)) fields.push("academicYear");
  if (
    broadQuestion ||
    /\b(from|origin|country|county|ametoka|anatoka)\b/i.test(query) ||
    /\b(ametoka|anatoka)\b.{0,20}\bwapi\b/i.test(query)
  ) {
    fields.push("country", "countyOfOrigin");
  }
  if (broadQuestion || /\b(primary|secondary|schools|school|shule)\b/i.test(query)) {
    if (/\b(primary|schools|school|shule)\b/i.test(query) || broadQuestion) fields.push("primarySchool");
    if (/\b(secondary|schools|school|shule)\b/i.test(query) || broadQuestion) fields.push("secondarySchool");
  }
  if (/\b(when|started|start|dating|date|lini|together)\b/i.test(query)) fields.push("relationshipStarted");
  if (/\b(behind|smile|smiles|tabasamu)\b/i.test(query)) fields.push("expression");
  if (followUp && fields.length === 0) fields.push("knownNames", "relationship");

  const girlfriend = selectFields(section, [...new Set(fields)]);
  const relationshipFields: string[] = [];
  const hasStructuredIdentity = isRecord(section) && section.knownNames !== undefined;
  const asksStudyDetails = broadQuestion ||
    /\b(university|study|studies|studied|course|kozi|anasoma)\b/i.test(query);
  const hasStructuredStudyDetails =
    isRecord(section) &&
    ((/\b(university|study|studies|studied|where.*study|anasoma|chuo)\b/i.test(query) &&
      section.university !== undefined) ||
      (/\b(course|kozi|pursu|studying|study)\b/i.test(query) && section.course !== undefined));
  if (
    (asksIdentity || (followUp && fields.includes("knownNames"))) &&
    !hasStructuredIdentity
  ) {
    relationshipFields.push("person");
  }
  if (asksStudyDetails && !hasStructuredStudyDetails) relationshipFields.push("context");
  if (broadQuestion || /\b(behind|smile|smiles|tabasamu)\b/i.test(query)) relationshipFields.push("note");
  const legacyRelationship = selectFields(profile.personalRelationship, relationshipFields);

  return {
    ...(Object.keys(girlfriend).length ? { girlfriend } : {}),
    ...(Object.keys(legacyRelationship).length ? { personalRelationship: legacyRelationship } : {}),
  };
}

export function isFounderKnowledgeQuestion(query: string, recentHistory: string) {
  const relationshipQuestion = isRelationshipQuestion(query);
  const relationshipFollowUp = !relationshipQuestion &&
    isProfileFollowUp(query) &&
    (isRelationshipQuestion(recentHistory) ||
      isFounderQuestion(recentHistory) && RELATIONSHIP_TERMS.test(query));
  const founderQuestion = isFounderQuestion(query);
  const founderFollowUp = !founderQuestion &&
    !relationshipQuestion &&
    !relationshipFollowUp &&
    isFounderQuestion(recentHistory) &&
    isProfileFollowUp(query);
  return relationshipQuestion || relationshipFollowUp || founderQuestion || founderFollowUp;
}

export function getRelevantFounderProfileContext(
  profile: JsonRecord,
  query: string,
  recentHistory: string,
): string | null {
  if (!isFounderKnowledgeQuestion(query, recentHistory)) return null;

  const relationshipQuestion = isRelationshipQuestion(query) ||
    (isProfileFollowUp(query) &&
      (isRelationshipQuestion(recentHistory) ||
        isFounderQuestion(recentHistory) && RELATIONSHIP_TERMS.test(query)));
  const founderQuestion = isFounderQuestion(query) ||
    (isFounderQuestion(recentHistory) && isProfileFollowUp(query));
  const broadQuestion = hasBroadQuestion(query);
  const founderOverview = broadQuestion ||
    (!relationshipQuestion && /\b(who|nani)\b/i.test(query) && founderQuestion);
  const relevant: JsonRecord = {};

  if (relationshipQuestion) {
    Object.assign(relevant, selectGirlfriend(profile, query, broadQuestion, true));
  }

  if (founderQuestion && (!relationshipQuestion || /\b(tell me about|background|overview)\b/i.test(query))) {
    const identity = selectIdentity(profile, query, founderOverview);
    if (Object.keys(identity).length) relevant.identity = identity;

    const education = selectEducation(profile, query, founderOverview);
    if (Object.keys(education).length) relevant.education = education;

    const professional = selectProfessional(profile, query, founderOverview);
    if (Object.keys(professional).length) relevant.professional = professional;

    const sigonAi = selectSigonAi(profile, query, founderOverview);
    if (Object.keys(sigonAi).length) relevant.sigonAi = sigonAi;

    if (founderOverview) {
      const interests = selectFields(profile.interestsAndAmbitions, ["interests", "longTermAmbition"]);
      if (Object.keys(interests).length) relevant.interestsAndAmbitions = interests;
    }
  }

  return Object.keys(relevant).length ? JSON.stringify(relevant) : JSON.stringify({});
}
