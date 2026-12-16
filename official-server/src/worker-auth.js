const DEFAULT_WORKER_URL = "https://solovwar-discord-auth.solovwar-auth.workers.dev";
const DISCORD_ID_PATTERN = /^\d{17,20}$/;
const MAX_SESSION_LENGTH = 8192;

export class AuthError extends Error {
  constructor(code) {
    super(code);
    this.name = "AuthError";
    this.code = code;
  }
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    throw new AuthError("AUTH_SERVICE_UNAVAILABLE");
  }
}

function safeDisplayName(user) {
  const value = typeof user?.global_name === "string" && user.global_name.trim()
    ? user.global_name
    : typeof user?.username === "string" && user.username.trim()
      ? user.username
      : "特戰員";
  return value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 18) || "特戰員";
}

export function createWorkerAuthenticator({
  workerUrl = process.env.AUTH_WORKER_URL || DEFAULT_WORKER_URL,
  fetchImpl = globalThis.fetch,
  timeoutMs = 5000
} = {}) {
  if (typeof fetchImpl !== "function") throw new TypeError("fetch implementation is required");
  const baseUrl = String(workerUrl).replace(/\/$/, "");
  const parsedUrl = new URL(baseUrl);
  if (parsedUrl.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(parsedUrl.hostname)) {
    throw new TypeError("AUTH_WORKER_URL must use HTTPS");
  }

  return async function authenticateSession(sessionToken) {
    if (typeof sessionToken !== "string" || sessionToken.length < 20 || sessionToken.length > MAX_SESSION_LENGTH) {
      throw new AuthError("AUTH_REQUIRED");
    }

    const request = async (path) => {
      let response;
      try {
        response = await fetchImpl(`${baseUrl}${path}`, {
          method: "GET",
          headers: { Authorization: `Bearer ${sessionToken}`, Accept: "application/json" },
          signal: AbortSignal.timeout(timeoutMs)
        });
      } catch {
        throw new AuthError("AUTH_SERVICE_UNAVAILABLE");
      }
      if (response.status === 401 || response.status === 403) throw new AuthError("INVALID_SESSION");
      if (!response.ok) throw new AuthError("AUTH_SERVICE_UNAVAILABLE");
      return readJson(response);
    };

    const profile = await request("/api/me");
    const user = profile?.user;
    if (!user || typeof user.id !== "string" || !DISCORD_ID_PATTERN.test(user.id)) {
      throw new AuthError("INVALID_SESSION");
    }

    const playerStatus = await request("/api/player/status");
    if (typeof playerStatus?.banned !== "boolean") throw new AuthError("AUTH_SERVICE_UNAVAILABLE");
    if (playerStatus.banned) throw new AuthError("PLAYER_BANNED");

    return { discordId: user.id, displayName: safeDisplayName(user) };
  };
}
