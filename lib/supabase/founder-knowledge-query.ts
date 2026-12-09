export type FounderKnowledgeRecord = {
  id: string;
  category: string;
  title: string;
  content: string;
  tags: string[];
  visibility: "public";
};

export const DIRECT_FOUNDER_IDENTITY_RESPONSE =
  "SIGON AI was founded and created by Ibrahim Alula Makokha, popularly known as Sigon.";

const MODEL_QUESTION =
  /\b(underlying|base|foundation)\s+(?:ai\s+)?model\b|\b(?:ai\s+)?model\s+(?:provider|developer|creator|maker|author)\b|\bwho\s+(?:developed|created|built|made)\s+(?:the\s+)?(?:underlying\s+)?(?:ai\s+)?model\b/i;
const FOUNDER_QUESTION =
  /\b(founder|creator|owner|ownership|who made you|who built you|who created you|created you|developed you|who is behind|who developed sigon ai)\b/i;
const FOUNDER_NAME = /\bibrahim(?:\s+alula)?(?:\s+makokha)?\b/i;
const SIGON_MENTION = /\bsigon(?:\s+ai| online services| pay)?\b/i;
const BROAD_QUESTION =
  /\b(tell me about|tell me more about|tell about|what do you know about|describe|background|overview|niambie(?:\s+kuhusu)?|nieleze(?:\s+kuhusu)?|eleza(?:\s+kuhusu)?)\b/i;
const FOLLOW_UP =
  /\b(he|him|his|she|her|hers|they|their|it|huyo|yeye|yake|wake|when|where|what|which|lini|wapi|gani|ipi)\b/i;
const IDENTITY_ONLY_QUESTION =
  /^(?:who\s+is\s+(?:the\s+)?founder\s+of\s+sigon(?:\s+ai)?|who\s+founded\s+sigon(?:\s+ai)?|who\s+(?:created|developed|built|made)\s+you|who\s+is\s+your\s+(?:founder|creator))\s*[?.!]*$/i;

export function isDirectFounderIdentityQuestion(query: string) {
  return IDENTITY_ONLY_QUESTION.test(query.trim());
}

function isFounderQuestion(query: string) {
  return FOUNDER_QUESTION.test(query) ||
    FOUNDER_NAME.test(query) ||
    (SIGON_MENTION.test(query) &&
      (BROAD_QUESTION.test(query) ||
        /\b(what|who|when|where|why|created|developed|built|origin|name|project|service|vision|mission|inspired|meaning|from|nationality|home|base|live|lives|come|ametoka|anatoka|nani|lini|wapi|kwa nini|maana)\b/i.test(query)));
}

export function isFounderKnowledgeQuestion(query: string, recentHistory: string) {
  if (MODEL_QUESTION.test(query)) return false;
  return isFounderQuestion(query) ||
    (isFounderQuestion(recentHistory) && FOLLOW_UP.test(query));
}

export function getRelevantFounderKnowledge(
  records: FounderKnowledgeRecord[],
  query: string,
  recentHistory: string,
): FounderKnowledgeRecord[] {
  if (!isFounderKnowledgeQuestion(query, recentHistory)) return [];

  const contextualFounderFollowUp =
    isFounderQuestion(recentHistory) && FOLLOW_UP.test(query);
  const broad = BROAD_QUESTION.test(query);
  const mentionsFounder =
    FOUNDER_NAME.test(query) ||
    FOUNDER_QUESTION.test(query) ||
    contextualFounderFollowUp ||
    (SIGON_MENTION.test(query) &&
      /\b(from|nationality|home|base|live|lives|come|ametoka|anatoka|wapi)\b/i.test(query));
  const mentionsSeparateProject = /\bsigon\s+(?:pay|online services)\b/i.test(query);
  const brandOverview = SIGON_MENTION.test(query) &&
    !mentionsSeparateProject &&
    (broad || /\b(what is|what's|explain|tell|about|ni nini|niambie|nieleze)\b/i.test(query));
  const asksIdentity =
    (FOUNDER_NAME.test(query) && /\b(who|tell|about)\b/i.test(query)) ||
    (mentionsFounder &&
      (/\bwho\b.{0,40}\b(founder|creator|owner)\b|\bnani\b.{0,40}\b(founder|creator|owner)\b/i.test(query) ||
        /\b(who made you|who built you|who created you|who developed you|created you|developed you|who is behind)\b/i.test(query))) ||
    (mentionsFounder && /\b(where|from|nationality|home|base|based|live|lives|come|ametoka|anatoka|wapi)\b/i.test(query)) ||
    (broad && mentionsFounder);
  const asksEducation = /\b(education|study|studied|university|school|qualification|degree|graduate|alisomea|kozi|shule|chuo)\b/i.test(query);
  const asksProfessional = /\b(work|worked|career|job|professional|experience|skill|skills|excel|word|access|typing)\b/i.test(query);
  const asksProjects = /\b(project|projects|business|brand|services|sigon pay|online services)\b/i.test(query);
  const historyIntent = /\b(when|date|year|create|created|creation|first publication|published|inspired|motivat|origin|meaning|name|why|lini|maana|kwa nini)\b/i.test(query);
  const asksHistory = historyIntent &&
    (!asksProjects || /\b(when|date|year|inspired|motivat|origin|meaning|name|why|lini|maana|kwa nini)\b/i.test(query));
  const asksVision = /\b(vision|mission|goal|ambition|future|ambitious|aim|purpose)\b/i.test(query);

  return records.filter(({ id }) => {
    if (id === "founder-identity") return asksIdentity;
    if (id === "founder-education") return asksEducation;
    if (id === "founder-professional-background") return asksProfessional;
    if (id === "sigon-ai-origin") return asksHistory;
    if (id === "sigon-ai-vision") return asksVision || brandOverview;
    if (id === "sigon-online-services") {
      return /\bsigon\s+online services\b/i.test(query) ||
        (asksProjects && /\b(online services|brand|services)\b/i.test(query)) ||
        (asksProjects && !/\bsigon\s+pay\b/i.test(query));
    }
    if (id === "sigon-pay") {
      return /\bsigon\s+pay\b/i.test(query) || asksProjects;
    }
    return false;
  });
}
