export type FounderKnowledgeRecord = {
  id: string;
  category: string;
  title: string;
  content: string;
  tags: string[];
  visibility: "public";
};

const MODEL_QUESTION =
  /\b(underlying|base|foundation)\s+(?:ai\s+)?model\b|\b(?:ai\s+)?model\s+(?:provider|developer|creator|maker|author)\b|\bwho\s+(?:developed|created|built|made)\s+(?:the\s+)?(?:underlying\s+)?(?:ai\s+)?model\b/i;
const FOUNDER_QUESTION =
  /\b(founder|creator|owner|ownership|who made you|who built you|who created you|created you|developed you|who is behind|who developed sigon ai)\b/i;
const FOUNDER_NAME = /\bibrahim(?:\s+alula)?(?:\s+makokha)?\b/i;
const SIGON_MENTION = /\bsigon(?:\s+ai| online services| pay)?\b/i;
const BROAD_QUESTION =
  /\b(tell me about|tell about|what do you know about|describe|background|overview|niambie(?:\s+kuhusu)?|nieleze(?:\s+kuhusu)?|eleza(?:\s+kuhusu)?)\b/i;
const FOLLOW_UP =
  /\b(he|him|his|she|her|hers|they|their|it|huyo|yeye|yake|wake|when|where|what|which|lini|wapi|gani|ipi)\b/i;

function isFounderQuestion(query: string) {
  return FOUNDER_QUESTION.test(query) ||
    FOUNDER_NAME.test(query) ||
    (SIGON_MENTION.test(query) &&
      (BROAD_QUESTION.test(query) ||
        /\b(what|who|when|where|why|created|developed|built|origin|name|project|service|vision|mission|inspired|meaning|nani|lini|wapi|kwa nini|maana)\b/i.test(query)));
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

  const intent = `${query}\n${recentHistory}`;
  const broad = BROAD_QUESTION.test(query);
  const founderBio = FOUNDER_NAME.test(intent) ||
    /\babout (?:the )?founder\b/i.test(intent);
  const mentionsSeparateProject = /\bsigon\s+(?:pay|online services)\b/i.test(query);
  const brandOverview = SIGON_MENTION.test(query) &&
    !mentionsSeparateProject &&
    (broad || /\b(what is|what's|explain|tell|about|ni nini|niambie|nieleze)\b/i.test(query));
  const asksIdentity = founderBio ||
    brandOverview ||
    /\b(who|nani|creator|owner|ownership|made you|built you|created you|developed you|behind)\b/i.test(query) ||
    (FOUNDER_QUESTION.test(query) &&
      /\b(where|from|nationality|home|base|based|live|lives|come|ametoka|anatoka|wapi)\b/i.test(query));
  const asksEducation = /\b(education|study|studied|university|school|qualification|degree|graduate|alisomea|kozi|shule|chuo)\b/i.test(intent);
  const asksProfessional = /\b(work|worked|career|job|professional|experience|skill|skills|excel|word|access|typing)\b/i.test(intent);
  const asksHistory = /\b(when|date|year|created|creation|first publication|published|inspired|motivat|origin|meaning|name|why|lini|maana|kwa nini)\b/i.test(intent);
  const asksVision = /\b(vision|mission|goal|ambition|future|ambitious|aim|purpose)\b/i.test(intent);
  const asksProjects = /\b(project|projects|business|brand|services|sigon pay|online services)\b/i.test(intent);

  return records.filter(({ id }) => {
    if (id === "founder-identity") return asksIdentity || brandOverview || (broad && founderBio);
    if (id === "founder-education") return asksEducation || (broad && founderBio);
    if (id === "founder-professional-background") return asksProfessional || (broad && founderBio);
    if (id === "sigon-ai-origin") return asksHistory || brandOverview;
    if (id === "sigon-ai-vision") return asksVision || brandOverview;
    if (id === "sigon-online-services") {
      return /\bsigon\s+online services\b/i.test(intent) ||
        (asksProjects && /\b(online services|brand|services)\b/i.test(intent)) ||
        (asksProjects && !/\bsigon\s+pay\b/i.test(intent)) ||
        brandOverview;
    }
    if (id === "sigon-pay") {
      return /\bsigon\s+pay\b/i.test(intent) || asksProjects || brandOverview;
    }
    return false;
  });
}
