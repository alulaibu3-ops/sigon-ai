import { NextResponse } from "next/server";
import {
  getMemoryContext,
  getSignedInUser,
  isFounderAccount,
  isMemoryInput,
} from "@/lib/memory/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const MAX_MEMORY_REQUEST_BYTES = 60_000;

class MemoryRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function readMemoryBody(request: Request): Promise<unknown> {
  const contentType = request.headers
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();
  if (contentType !== "application/json") {
    throw new MemoryRequestError("Send memory updates as JSON.", 415);
  }
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_MEMORY_REQUEST_BYTES) {
    throw new MemoryRequestError("The memory update is too large.", 413);
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_MEMORY_REQUEST_BYTES) {
    throw new MemoryRequestError("The memory update is too large.", 413);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new MemoryRequestError("The memory update must be valid JSON.", 400);
  }
}

function errorResponse(error: unknown) {
  if (error instanceof MemoryRequestError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error("SIGON AI memory request failed.", {
    errorName: error instanceof Error ? error.name : "UnknownError",
    message: error instanceof Error ? error.message.slice(0, 200) : undefined,
  });
  return NextResponse.json(
    { error: "Persistent memory is unavailable. Please try again." },
    { status: 503 },
  );
}

export async function GET() {
  try {
    const result = await getMemoryContext("show profile and saved memories");
    if (!result) {
      return NextResponse.json({ error: "Sign in to manage your memories." }, { status: 401 });
    }
    return NextResponse.json({
      profile: result.profile,
      isFounder: result.isFounder,
      memories: result.memories,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const client = await createSupabaseServerClient();
    const user = await getSignedInUser(client);
    if (!user) {
      return NextResponse.json({ error: "Sign in to save a memory." }, { status: 401 });
    }

    const body: unknown = await readMemoryBody(request);
    if (!body || typeof body !== "object" || !("memory" in body) || !isMemoryInput(body.memory)) {
      return NextResponse.json({ error: "Enter a valid memory." }, { status: 400 });
    }
    const memory = body.memory;
    const { data, error } = await client
      .from("memories")
      .upsert(
        {
          user_id: user.id,
          category: memory.category.trim(),
          title: memory.title.trim(),
          content: memory.content.trim(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,category_key,title_key" },
      )
      .select("id, category, title, content, updated_at")
      .single();
    if (error) throw error;
    return NextResponse.json({ memory: data });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const client = await createSupabaseServerClient();
    const user = await getSignedInUser(client);
    if (!user) {
      return NextResponse.json({ error: "Sign in to update a memory." }, { status: 401 });
    }

    const body: unknown = await readMemoryBody(request);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Enter a valid update." }, { status: 400 });
    }
    const record = body as Record<string, unknown>;
    if (record.profile !== undefined) {
      if (!isFounderAccount(user) || !record.profile || typeof record.profile !== "object" || Array.isArray(record.profile)) {
        return NextResponse.json({ error: "This profile cannot be updated." }, { status: 403 });
      }
      const serialized = JSON.stringify(record.profile);
      if (serialized.length > 50_000) {
        return NextResponse.json({ error: "The profile is too large." }, { status: 413 });
      }
      const { error } = await client
        .from("user_profiles")
        .upsert(
          {
            user_id: user.id,
            profile: record.profile,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" },
        );
      if (error) throw error;
      return NextResponse.json({ profile: record.profile });
    }

    if (
      typeof record.id !== "string" ||
      !isMemoryInput(record.memory)
    ) {
      return NextResponse.json({ error: "Enter a valid memory update." }, { status: 400 });
    }
    const memory = record.memory;
    const { data, error } = await client
      .from("memories")
      .update({
        category: memory.category.trim(),
        title: memory.title.trim(),
        content: memory.content.trim(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", record.id)
      .eq("user_id", user.id)
      .select("id, category, title, content, updated_at")
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      return NextResponse.json({ error: "That memory was not found." }, { status: 404 });
    }
    return NextResponse.json({ memory: data });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const client = await createSupabaseServerClient();
    const user = await getSignedInUser(client);
    if (!user) {
      return NextResponse.json({ error: "Sign in to delete a memory." }, { status: 401 });
    }
    const id = new URL(request.url).searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Choose a memory to delete." }, { status: 400 });
    }
    const { data, error } = await client
      .from("memories")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      return NextResponse.json({ error: "That memory was not found." }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return errorResponse(error);
  }
}
