export const runtime = "nodejs";

const CLOUDFLARE_MODEL = "@cf/black-forest-labs/flux-1-schnell";
const CLOUDFLARE_TIMEOUT_MS = 60_000;
const MAX_PROMPT_LENGTH = 2_000;
const MAX_REQUEST_BYTES = 8 * 1024;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

type CloudflareErrorDetails = {
  message?: string;
  code?: string | number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readCloudflareErrorDetails(value: unknown): CloudflareErrorDetails {
  if (!isRecord(value)) return {};
  const errors = value.errors;
  if (!Array.isArray(errors) || !isRecord(errors[0])) return {};
  const error = errors[0];
  return {
    ...(typeof error.message === "string" ? { message: error.message } : {}),
    ...(typeof error.code === "string" || typeof error.code === "number"
      ? { code: error.code }
      : {}),
  };
}

function cloudflareFailureResponse(
  status: number,
  details: CloudflareErrorDetails,
): Response {
  const diagnostic = details.message?.toLowerCase() ?? "";
  const allowanceExhausted =
    status === 402 ||
    /\b(quota|allowance|billing|credits?|exhausted|limit exceeded)\b/.test(diagnostic);

  console.error("[image] Cloudflare image generation failed.", {
    status,
    ...(details.code !== undefined ? { code: details.code } : {}),
    ...(details.message ? { message: details.message } : {}),
  });

  if (status === 401 || status === 403) {
    return Response.json(
      { error: "The image provider rejected the server credentials." },
      { status: 502 },
    );
  }
  if (status === 429) {
    return Response.json(
      { error: "Cloudflare is rate limiting image generation. Please try again shortly." },
      { status: 429 },
    );
  }
  if (allowanceExhausted) {
    return Response.json(
      { error: "The Cloudflare free image allowance is exhausted. Add billing or try again later." },
      { status: 503 },
    );
  }
  return Response.json(
    { error: "Cloudflare could not generate the image. Please try again." },
    { status: 502 },
  );
}

async function readRequestBody(request: Request): Promise<unknown> {
  const contentLength = request.headers.get("content-length");
  if (contentLength && Number(contentLength) > MAX_REQUEST_BYTES) {
    throw new Error("request_too_large");
  }
  if (!request.body) throw new Error("invalid_json");

  let bytesRead = 0;
  const boundedBody = request.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        bytesRead += chunk.byteLength;
        if (bytesRead > MAX_REQUEST_BYTES) {
          controller.error(new Error("request_too_large"));
          return;
        }
        controller.enqueue(chunk);
      },
    }),
  );
  const text = new TextDecoder().decode(await new Response(boundedBody).arrayBuffer());
  return JSON.parse(text);
}

function isPng(bytes: Uint8Array) {
  return bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a;
}

export async function POST(request: Request) {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!accountId || !apiToken) {
    console.error("[image] Cloudflare image generation is not configured.");
    return Response.json(
      { error: "Image generation is not configured on this server." },
      { status: 503 },
    );
  }

  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    return Response.json(
      { error: "Send image prompts as JSON." },
      { status: 415 },
    );
  }

  let body: unknown;
  try {
    body = await readRequestBody(request);
  } catch (error) {
    const message = error instanceof Error && error.message === "request_too_large"
      ? "The image request is too large."
      : "The request body must be valid JSON.";
    return Response.json({ error: message }, { status: 400 });
  }

  if (!isRecord(body) || typeof body.prompt !== "string") {
    return Response.json({ error: "Please provide an image prompt." }, { status: 400 });
  }
  const prompt = body.prompt.trim();
  if (!prompt) {
    return Response.json({ error: "Please enter a prompt before generating an image." }, { status: 400 });
  }
  if (prompt.length > MAX_PROMPT_LENGTH) {
    return Response.json(
      { error: `Keep the image prompt to ${MAX_PROMPT_LENGTH.toLocaleString()} characters or fewer.` },
      { status: 400 },
    );
  }

  const endpoint =
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}` +
    `/ai/run/${CLOUDFLARE_MODEL}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CLOUDFLARE_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
        Accept: "image/png",
      },
      body: JSON.stringify({ prompt }),
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timeout);
    if (error instanceof Error && error.name === "AbortError") {
      return Response.json(
        { error: "Cloudflare took too long to generate the image. Please try again." },
        { status: 504 },
      );
    }
    console.error("[image] Cloudflare network request failed.", {
      message: error instanceof Error ? error.message : "unknown network error",
    });
    return Response.json(
      { error: "Cloudflare could not be reached. Please try again." },
      { status: 502 },
    );
  }

  const responseContentType =
    response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
  if (!response.ok) {
    let details: CloudflareErrorDetails = {};
    try {
      details = readCloudflareErrorDetails(JSON.parse(await response.text()));
    } catch {
      // The status-specific fallback remains safe when Cloudflare returns a non-JSON error.
    } finally {
      clearTimeout(timeout);
    }
    return cloudflareFailureResponse(response.status, details);
  }

  if (responseContentType === "application/json") {
    clearTimeout(timeout);
    console.error("[image] Cloudflare returned JSON for a binary image request.");
    return Response.json(
      { error: "Cloudflare returned an unexpected image response." },
      { status: 502 },
    );
  }
  if (responseContentType !== "image/png" && responseContentType !== "application/octet-stream") {
    clearTimeout(timeout);
    console.error("[image] Cloudflare returned an unsupported content type.", {
      contentType: responseContentType || "missing",
    });
    return Response.json(
      { error: "Cloudflare returned an unsupported image response." },
      { status: 502 },
    );
  }

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await response.arrayBuffer());
  } catch {
    clearTimeout(timeout);
    return Response.json(
      { error: "Cloudflare's image response could not be read." },
      { status: 502 },
    );
  } finally {
    clearTimeout(timeout);
  }
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES || !isPng(bytes)) {
    console.error("[image] Cloudflare returned an invalid PNG response.", {
      bytes: bytes.length,
    });
    return Response.json(
      { error: "Cloudflare returned an invalid image." },
      { status: 502 },
    );
  }

  const imageBuffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(imageBuffer).set(bytes);
  return new Response(imageBuffer, {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
