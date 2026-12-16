import assert from "node:assert/strict";
import test from "node:test";
import { AuthError, createWorkerAuthenticator } from "../src/worker-auth.js";

const validUser = { user: { id: "12345678901234567", username: "pilot", global_name: "Pilot" } };

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" }
  });
}

test("Worker authenticator validates profile and unbanned status without logging or persisting the session", async () => {
  const calls = [];
  const authenticate = createWorkerAuthenticator({
    workerUrl: "https://auth.example.test",
    timeoutMs: 100,
    fetchImpl: async (url, options) => {
      calls.push({ url: String(url), authorization: options.headers.Authorization });
      return calls.length === 1 ? jsonResponse(validUser) : jsonResponse({ banned: false, reason: "" });
    }
  });

  const identity = await authenticate("session-token-that-is-long-enough");
  assert.deepEqual(identity, { discordId: "12345678901234567", displayName: "Pilot" });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, "https://auth.example.test/api/me");
  assert.equal(calls[1].url, "https://auth.example.test/api/player/status");
  assert.ok(calls.every((call) => call.authorization === "Bearer session-token-that-is-long-enough"));
});

test("missing or expired sessions fail closed", async (t) => {
  const unusedFetch = async () => { throw new Error("fetch should not run"); };
  const authenticate = createWorkerAuthenticator({ workerUrl: "https://auth.example.test", fetchImpl: unusedFetch });
  await t.test("missing session", async () => {
    await assert.rejects(authenticate(""), (error) => error instanceof AuthError && error.code === "AUTH_REQUIRED");
  });

  const expired = createWorkerAuthenticator({
    workerUrl: "https://auth.example.test",
    fetchImpl: async () => jsonResponse({ error: "unauthorized" }, 401)
  });
  await t.test("expired session", async () => {
    await assert.rejects(expired("session-token-that-is-long-enough"), (error) => error.code === "INVALID_SESSION");
  });
});

test("banned players are rejected after profile validation", async () => {
  let callCount = 0;
  const authenticate = createWorkerAuthenticator({
    workerUrl: "https://auth.example.test",
    fetchImpl: async () => {
      callCount += 1;
      return callCount === 1 ? jsonResponse(validUser) : jsonResponse({ banned: true, reason: "test" });
    }
  });
  await assert.rejects(
    authenticate("session-token-that-is-long-enough"),
    (error) => error instanceof AuthError && error.code === "PLAYER_BANNED"
  );
});

test("Worker failures fail closed without exposing error details", async () => {
  const authenticate = createWorkerAuthenticator({
    workerUrl: "https://auth.example.test",
    fetchImpl: async () => jsonResponse({ error: "internal" }, 503)
  });
  await assert.rejects(
    authenticate("session-token-that-is-long-enough"),
    (error) => error instanceof AuthError && error.code === "AUTH_SERVICE_UNAVAILABLE"
  );
});
