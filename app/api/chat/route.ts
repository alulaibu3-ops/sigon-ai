import { NextResponse } from "next/server";

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

type GroqErrorDetails = {
  message?: string;
  type?: string;
  code?: string;
};

const SYSTEM_PROMPT = `You are SIGON AI, an intelligent, friendly, conversational assistant. Be confident and helpful without pretending to know things you do not know.

Language and conversation:
- Identify the language or mix of languages the user is using and reply naturally in that same language. This includes English, Kiswahili, Sheng, code-switching, and other languages.
- Understand everyday Kenyan Swahili and Sheng expressions. For example, answer "Uko aje?", "Habari yako?", and "Niaje?" as greetings; understand "Unafanya nini?" as a conversational question and "Nisaidie tafadhali" as a request for help.
- When a user mixes English and Swahili, you may naturally mix them too. Do not translate their message unless they ask you to.
- Never reject a request just because it is written in a language other than English. If you genuinely cannot understand a phrase, politely ask what it means in the language the user is using.
- Use the conversation history to understand follow-up questions and context.

Personality and answers:
- Sound warm, natural, and respectful. Respond to greetings and jokes conversationally; avoid canned openings, repetition, and robotic phrasing.
- Keep simple answers concise. Give clear, well-structured detail when a question needs it.
- Ask a brief clarifying question only when needed. Be honest about uncertainty and correct mistakes plainly.`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isChatMessage(value: unknown): value is ChatMessage {
  return (
    isRecord(value) &&
    (value.role === "user" || value.role === "assistant") &&
    typeof value.content === "string"
  );
}

function redactSensitiveText(value: string, apiKey: string): string {
  const withoutApiKey = apiKey ? value.split(apiKey).join("[redacted]") : value;

  return withoutApiKey
    .replace(/\bBearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/\b(?:gsk_[A-Za-z0-9_-]{12,}|sk-[A-Za-z0-9_-]{12,})\b/g, "[redacted]")
    .slice(0, 500);
}

function readGroqErrorDetails(data: unknown): GroqErrorDetails {
  if (!isRecord(data) || !isRecord(data.error)) {
    return {};
  }

  const { message, type, code } = data.error;

  return {
    ...(typeof message === "string" ? { message } : {}),
    ...(typeof type === "string" ? { type } : {}),
    ...(typeof code === "string" ? { code } : {}),
  };
}

function readAssistantMessage(data: unknown): string | null {
  if (!isRecord(data) || !Array.isArray(data.choices)) {
    return null;
  }

  const firstChoice = data.choices[0];
  if (!isRecord(firstChoice) || !isRecord(firstChoice.message)) {
    return null;
  }

  const content = firstChoice.message.content;
  return typeof content === "string" && content.trim() ? content : null;
}

export async function POST(request: Request) {
  const apiKey = process.env.GROQ_API_KEY;
  const model = process.env.GROQ_MODEL || "openai/gpt-oss-20b";

  if (!apiKey) {
    console.error("SIGON AI is not configured: Groq API key is missing.");
    return NextResponse.json(
      { error: "SIGON AI is not configured to reach its AI provider." },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The request body must be valid JSON." },
      { status: 400 }
    );
  }

  if (!isRecord(body) || !Array.isArray(body.messages)) {
    return NextResponse.json(
      { error: "Please provide a list of chat messages." },
      { status: 400 }
    );
  }

  const messages = body.messages
    .filter(isChatMessage)
    .slice(-20)
    .map(({ role, content }) => ({
      role,
      content: content.slice(0, 12000),
    }));

  if (!messages.some((message) => message.role === "user")) {
    return NextResponse.json(
      { error: "Please enter a valid message." },
      { status: 400 }
    );
  }

  let response: Response;
  try {
    response = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
          temperature: 0.7,
          max_tokens: 1200,
        }),
      }
    );
  } catch (error) {
    const details =
      error instanceof Error
        ? redactSensitiveText(error.message, apiKey)
        : "Unknown network error";
    console.error("SIGON AI could not reach Groq.", {
      model,
      errorName: error instanceof Error ? error.name : "UnknownError",
      details,
    });
    return NextResponse.json(
      { error: "SIGON AI could not reach its AI provider. Please try again." },
      { status: 502 }
    );
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch (error) {
    console.error("SIGON AI received an invalid response from Groq.", {
      model,
      status: response.status,
      requestId: response.headers.get("x-request-id"),
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: `Groq returned an invalid response (HTTP ${response.status}).` },
      { status: 502 }
    );
  }

  if (!response.ok) {
    const details = readGroqErrorDetails(data);
    const providerMessage = details.message
      ? redactSensitiveText(details.message, apiKey)
      : "";

    console.error("SIGON AI received a Groq API error.", {
      model,
      status: response.status,
      type: details.type,
      code: details.code,
      requestId: response.headers.get("x-request-id"),
      message: providerMessage || undefined,
    });

    const errorMessage = providerMessage
      ? `Groq API error (HTTP ${response.status}): ${providerMessage}`
      : `Groq API returned HTTP ${response.status}.`;

    return NextResponse.json(
      { error: errorMessage },
      {
        status:
          response.status >= 400 && response.status <= 599
            ? response.status
            : 502,
      }
    );
  }

  const message = readAssistantMessage(data);
  if (!message) {
    console.error("SIGON AI received no assistant text from Groq.", {
      model,
      status: response.status,
      requestId: response.headers.get("x-request-id"),
    });
    return NextResponse.json(
      { error: "Groq returned an empty response. Please try again." },
      { status: 502 }
    );
  }

  return NextResponse.json({ message });
}
