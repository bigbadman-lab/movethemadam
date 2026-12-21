import {
  HEARTBEAT_STORAGE_KEY,
  PERSONAL_STORAGE_KEY,
  SESSION_STORAGE_KEY,
} from "@/lib/constants";
import { createUuid, isUuid } from "@/lib/uuid";

function canUseStorage(): boolean {
  try {
    return typeof window !== "undefined" && typeof localStorage !== "undefined";
  } catch {
    return false;
  }
}

export function readSessionId(): string {
  if (!canUseStorage()) {
    return createUuid();
  }

  try {
    const existing = localStorage.getItem(SESSION_STORAGE_KEY);
    if (existing && isUuid(existing)) {
      return existing;
    }

    const created = createUuid();
    localStorage.setItem(SESSION_STORAGE_KEY, created);
    return created;
  } catch {
    return createUuid();
  }
}

export function readPersonalClicks(): number {
  if (!canUseStorage()) {
    return 0;
  }

  try {
    const raw = localStorage.getItem(PERSONAL_STORAGE_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function readSharedHeartbeatAt(): number {
  if (!canUseStorage()) {
    return 0;
  }

  try {
    const raw = localStorage.getItem(HEARTBEAT_STORAGE_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function writeSharedHeartbeatAt(now: number): void {
  if (!canUseStorage()) {
    return;
  }

  try {
    localStorage.setItem(HEARTBEAT_STORAGE_KEY, String(now));
  } catch {
    // Shared heartbeat coordination is best effort.
  }
}

export function addPersonalClicks(delta: number): number {
  const nextLocal = Math.max(0, delta);
  if (!canUseStorage()) {
    return nextLocal;
  }

  try {
    const stored = readPersonalClicks();
    const next = stored + nextLocal;
    localStorage.setItem(PERSONAL_STORAGE_KEY, String(next));
    return next;
  } catch {
    return nextLocal;
  }
}
