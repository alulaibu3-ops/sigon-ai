import assert from "node:assert/strict";
import test from "node:test";
import { POST } from "../app/api/image/route.ts";

const originalFetch = globalThis.fetch;
const originalAccountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const originalApiToken = process.env.CLOUDFLARE_API_TOKEN;

function setConfiguration() {
  process.env.CLOUDFLARE_ACCOUNT_ID = "test-account";
  process.env.CLOUDFLARE_API_TOKEN = "test-token";
}

function restoreConfiguration() {
  if (originalAccountId === undefined) delete process.env.CLOUDFLARE_ACCOUNT_ID;
  else process.env.CLOUDFLARE_ACCOUNT_ID = originalAccountId;
  if (originalApiToken === undefined) delete process.env.CLOUDFLARE_API_TOKEN;
  else process.env.CLOUDFLARE_API_TOKEN = originalApiToken;
}

function makeRequest(prompt) {
  return new Request("http://sigon-ai.local/api/image", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt }),
  });
}

test.after(() => {
  globalThis.fetch = originalFetch;
  restoreConfiguration();
});

test("rejects an empty prompt", async () => {
  setConfiguration();
  const response = await POST(makeRequest("   "));
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /prompt/i);
});

test("reports missing server configuration without exposing credentials", async () => {
  delete process.env.CLOUDFLARE_ACCOUNT_ID;
  delete process.env.CLOUDFLARE_API_TOKEN;
  const response = await POST(makeRequest("A cyan ocean"));
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /not configured/i);
});

test("returns Cloudflare binary PNG bytes and sends only the prompt", async () => {
  setConfiguration();
  let requestUrl = "";
  let requestInit;
  globalThis.fetch = async (url, init) => {
    requestUrl = String(url);
    requestInit = init;
    return new Response(
      Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]),
      { status: 200, headers: { "Content-Type": "image/png" } },
    );
  };

  const response = await POST(makeRequest("A blue planet"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/png");
  assert.equal(requestUrl, "https://api.cloudflare.com/client/v4/accounts/test-account/ai/run/@cf/black-forest-labs/flux-1-schnell");
  assert.equal(requestInit.headers.Authorization, "Bearer test-token");
  assert.deepEqual(JSON.parse(requestInit.body), { prompt: "A blue planet" });
  assert.deepEqual(
    Array.from(new Uint8Array(await response.arrayBuffer())),
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3],
  );
});

test("maps Cloudflare rate limits to a clear response", async () => {
  setConfiguration();
  globalThis.fetch = async () => new Response(
    JSON.stringify({ success: false, errors: [{ code: 10000, message: "rate limit" }] }),
    { status: 429, headers: { "Content-Type": "application/json" } },
  );
  const response = await POST(makeRequest("A red moon"));
  assert.equal(response.status, 429);
  assert.match((await response.json()).error, /rate limiting/i);
});

test("does not expose Cloudflare credential failures", async () => {
  setConfiguration();
  globalThis.fetch = async () => new Response(
    JSON.stringify({ success: false, errors: [{ code: 10000, message: "invalid token" }] }),
    { status: 401, headers: { "Content-Type": "application/json" } },
  );
  const response = await POST(makeRequest("A green forest"));
  assert.equal(response.status, 502);
  assert.doesNotMatch((await response.json()).error, /test-token|invalid token/i);
});

test("reports exhausted free allowance", async () => {
  setConfiguration();
  globalThis.fetch = async () => new Response(
    JSON.stringify({ success: false, errors: [{ code: 10001, message: "free allowance exhausted" }] }),
    { status: 402, headers: { "Content-Type": "application/json" } },
  );
  const response = await POST(makeRequest("A golden sunrise"));
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /free image allowance/i);
});

test("reports Cloudflare timeouts", async () => {
  setConfiguration();
  globalThis.fetch = async () => {
    throw new DOMException("The operation was aborted.", "AbortError");
  };
  const response = await POST(makeRequest("A silver mountain"));
  assert.equal(response.status, 504);
  assert.match((await response.json()).error, /too long/i);
});
