export const MAX_PLAYER_NAME_LENGTH = 18;
export const MAX_DAMAGE_PER_HIT = 58;
export const MAX_MESSAGE_BYTES = 16 * 1024;
export const CLEAR_SWEEP_KILL_LIMIT = 10;

const ALLOWED_WEAPONS = new Set(["rifle", "knife"]);
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/g;

export function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function sanitizeName(value, fallback = "特戰員") {
  const cleaned = typeof value === "string"
    ? value.replace(CONTROL_CHARACTERS, "").trim().slice(0, MAX_PLAYER_NAME_LENGTH)
    : "";
  return cleaned || fallback.replace(CONTROL_CHARACTERS, "").trim().slice(0, MAX_PLAYER_NAME_LENGTH) || "特戰員";
}

function finiteBetween(value, min, max) {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

function normalizeYaw(value) {
  const turn = Math.PI * 2;
  return ((value + Math.PI) % turn + turn) % turn - Math.PI;
}

export function parsePlayerState(value) {
  if (!isRecord(value) || !isRecord(value.position) || !isRecord(value.rotation)) return null;
  const { x, y, z } = value.position;
  const pitch = value.rotation.x;
  const yaw = value.rotation.y;
  if (![x, y, z].every((coordinate) => finiteBetween(coordinate, -10_000, 10_000))) return null;
  if (!finiteBetween(pitch, -Math.PI, Math.PI) || !finiteBetween(yaw, -1_000_000, 1_000_000)) return null;

  const crouch = value.crouch ?? 0;
  const slide = value.slide ?? 0;
  const ads = value.ads ?? 0;
  if (![crouch, slide, ads].every((flag) => finiteBetween(flag, 0, 1))) return null;
  if (typeof value.weapon !== "string" || !ALLOWED_WEAPONS.has(value.weapon)) return null;

  return {
    position: { x, y, z },
    rotation: { x: pitch, y: normalizeYaw(yaw) },
    crouch,
    slide,
    ads,
    weapon: value.weapon
  };
}

export function parseHit(value) {
  if (!isRecord(value)
    || typeof value.targetId !== "string"
    || value.targetId.length < 1
    || value.targetId.length > 128
    || !finiteBetween(value.amount, 1, MAX_DAMAGE_PER_HIT)
    || typeof value.head !== "boolean") return null;
  return { targetId: value.targetId, amount: value.amount, head: value.head };
}

export function createRateLimiter(clock = Date.now) {
  const buckets = new Map();
  const limiter = (socket, eventName, limit, windowMs = 1000) => {
    const now = clock();
    const key = `${socket.id}:${eventName}`;
    let bucket = buckets.get(key);
    if (!bucket || now - bucket.startedAt >= windowMs) {
      bucket = { startedAt: now, count: 0 };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    return bucket.count <= limit;
  };
  limiter.clearSocket = (socketId) => {
    const prefix = `${socketId}:`;
    for (const key of buckets.keys()) {
      if (key.startsWith(prefix)) buckets.delete(key);
    }
  };
  return limiter;
}
