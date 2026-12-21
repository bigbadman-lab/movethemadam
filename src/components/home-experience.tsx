"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

import {
  BitcoinParticles,
  type BitcoinParticlesHandle,
} from "@/components/bitcoin-particles";
import { CountingNumber } from "@/components/ui/counting-number";

import {
  MAX_BATCH_CLICKS,
  PERSONAL_PERSIST_MS,
  PRESENCE_HEARTBEAT_MS,
  REQUEST_TIMEOUT_MS,
  RETRY_LIFETIME_MS,
} from "@/lib/constants";
import {
  applyClickAck,
  applyStatsSnapshot,
  createClickEngineState,
  displayedClicks,
  expireInflight,
  markRetry,
  markStatsUnavailable,
  nextFlushDelayMs,
  recordLocalClick,
  takeBatch,
  type ClickEngineState,
} from "@/lib/client/click-engine";
import {
  formatCount,
  formatOnlinePresence,
  pollDelayMs,
  shouldFetchStats,
  shouldPiggybackHeartbeat,
  shouldRunVisibleSync,
  shouldSendStandaloneHeartbeat,
} from "@/lib/client/live-sync";
import { burstCountForActivation } from "@/lib/client/bitcoin-particles";
import {
  addPersonalClicks,
  readPersonalClicks,
  readSessionId,
  readSharedHeartbeatAt,
  writeSharedHeartbeatAt,
} from "@/lib/client/storage";
import { INITIAL_RESPONSE, nextResponse } from "@/lib/responses";

async function fetchJson(
  input: string,
  init: RequestInit,
): Promise<{ ok: boolean; status: number; body: unknown; retryAfter: number | null }> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(input, {
      ...init,
      signal: controller.signal,
      cache: "no-store",
    });
    const retryAfterHeader = response.headers.get("Retry-After");
    const retryAfter = retryAfterHeader ? Number(retryAfterHeader) : null;
    let body: unknown = null;

    try {
      body = await response.json();
    } catch {
      body = null;
    }

    return {
      ok: response.ok,
      status: response.status,
      body,
      retryAfter: Number.isFinite(retryAfter) ? retryAfter : null,
    };
  } finally {
    window.clearTimeout(timeout);
  }
}

export function HomeExperience() {
  const [countValue, setCountValue] = useState<number | null>(null);
  const [countIntroDone, setCountIntroDone] = useState(false);
  const [onlineCount, setOnlineCount] = useState<number | null>(null);
  const [presenceLive, setPresenceLive] = useState(false);
  const [response, setResponse] = useState(INITIAL_RESPONSE);

  const engineRef = useRef<ClickEngineState>(createClickEngineState());
  const particlesRef = useRef<BitcoinParticlesHandle | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const personalTotalRef = useRef(0);
  const personalReadyRef = useRef(false);
  const sessionIdRef = useRef<string>("");
  const personalDeltaRef = useRef(0);
  const personalTimerRef = useRef<number | null>(null);
  const flushTimerRef = useRef<number | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const presenceTimerRef = useRef<number | null>(null);
  const statsInFlightRef = useRef(false);
  const presenceInFlightRef = useRef(false);
  const lastClickAtRef = useRef(0);
  const lastClicksAtRef = useRef(0);
  const lastOnlineAtRef = useRef(0);
  const lastHeartbeatAtRef = useRef(0);
  const hiddenFlushSentRef = useRef(false);
  const visibleRef = useRef(true);
  const flushInFlightRef = useRef(false);

  function publishCount() {
    setCountValue(displayedClicks(engineRef.current));
  }

  function publishOnline(value: unknown) {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
      return;
    }

    lastOnlineAtRef.current = Date.now();
    setOnlineCount(value);
    setPresenceLive(true);
  }

  function markHeartbeat(now = Date.now()) {
    lastHeartbeatAtRef.current = now;
    writeSharedHeartbeatAt(now);
  }

  function currentHeartbeatAt() {
    return Math.max(lastHeartbeatAtRef.current, readSharedHeartbeatAt());
  }

  function persistPersonalClicks() {
    if (personalDeltaRef.current <= 0) {
      return;
    }

    addPersonalClicks(personalDeltaRef.current);
    personalDeltaRef.current = 0;
  }

  function schedulePersonalPersist() {
    if (personalTimerRef.current !== null) {
      return;
    }

    personalTimerRef.current = window.setTimeout(() => {
      personalTimerRef.current = null;
      persistPersonalClicks();
    }, PERSONAL_PERSIST_MS);
  }

  function clearTimer(timerRef: { current: number | null }) {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }

  function scheduleFlush(delayMs?: number) {
    if (!visibleRef.current && delayMs !== 0) {
      return;
    }

    if (flushTimerRef.current !== null && delayMs === undefined) {
      return;
    }

    const wait = delayMs ?? nextFlushDelayMs(engineRef.current, Date.now());
    if (wait === null) {
      clearTimer(flushTimerRef);
      return;
    }

    clearTimer(flushTimerRef);
    flushTimerRef.current = window.setTimeout(() => {
      flushTimerRef.current = null;
      void flushClicks(false);
    }, wait);
  }

  async function flushClicks(useKeepalive: boolean) {
    if (!useKeepalive) {
      if (flushInFlightRef.current) {
        return;
      }
      flushInFlightRef.current = true;
    }

    const now = Date.now();
    let state = engineRef.current;

    if (state.inflight && now - state.inflight.firstAttemptAt >= RETRY_LIFETIME_MS) {
      engineRef.current = expireInflight(state);
      publishCount();
      state = engineRef.current;
    }

    if (!state.inflight) {
      const taken = takeBatch(state, now);
      engineRef.current = taken.state;
      state = taken.state;
    }

    const batch = engineRef.current.inflight;
    if (!batch) {
      if (!useKeepalive) {
        flushInFlightRef.current = false;
      }
      return;
    }

    const heartbeatDue = shouldPiggybackHeartbeat(Date.now(), currentHeartbeatAt());

    try {
      const result = await fetchJson("/api/clicks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batchId: batch.batchId,
          sessionId: sessionIdRef.current,
          clicks: batch.clicks,
          heartbeat: heartbeatDue,
        }),
        keepalive: useKeepalive,
      });

      if (useKeepalive) {
        return;
      }

      if (
        result.ok &&
        result.body &&
        typeof result.body === "object" &&
        "batchId" in result.body &&
        "clicks" in result.body
      ) {
        const ack = result.body as {
          batchId: string;
          clicks: number;
          online?: number;
        };
        engineRef.current = applyClickAck(engineRef.current, ack);
        lastClicksAtRef.current = Date.now();
        if (typeof ack.online === "number") {
          publishOnline(ack.online);
          markHeartbeat();
        }
        publishCount();
        scheduleFlush();
        return;
      }

      if (result.status === 400 || result.status === 403 || result.status === 413) {
        engineRef.current = expireInflight(engineRef.current);
        publishCount();
        scheduleFlush();
        void sendPresence(true);
        return;
      }

      engineRef.current = markRetry(engineRef.current, Date.now());
      publishCount();
      const retryAfterMs =
        result.retryAfter && result.retryAfter > 0
          ? result.retryAfter * 1000
          : undefined;
      scheduleFlush(retryAfterMs);
      void sendPresence();
    } catch {
      if (useKeepalive) {
        return;
      }

      engineRef.current = markRetry(engineRef.current, Date.now());
      publishCount();
      scheduleFlush();
      void sendPresence();
    } finally {
      if (!useKeepalive) {
        flushInFlightRef.current = false;
      }
    }
  }

  async function refreshStats() {
    if (
      !shouldFetchStats({
        visible: visibleRef.current,
        inFlight: statsInFlightRef.current,
        now: Date.now(),
        lastOnlineAt: lastOnlineAtRef.current,
        lastClicksAt: lastClicksAtRef.current,
      })
    ) {
      if (shouldRunVisibleSync(visibleRef.current) && !statsInFlightRef.current) {
        schedulePoll();
      }
      return;
    }

    statsInFlightRef.current = true;

    try {
      const result = await fetchJson("/api/stats", { method: "GET" });
      if (
        result.ok &&
        result.body &&
        typeof result.body === "object" &&
        "clicks" in result.body &&
        "online" in result.body
      ) {
        const stats = result.body as { clicks: number; online: number };
        engineRef.current = applyStatsSnapshot(engineRef.current, stats.clicks);
        lastClicksAtRef.current = Date.now();
        publishOnline(stats.online);
        publishCount();
      } else {
        engineRef.current = markStatsUnavailable(engineRef.current);
        setPresenceLive(false);
        publishCount();
      }
    } catch {
      engineRef.current = markStatsUnavailable(engineRef.current);
      setPresenceLive(false);
      publishCount();
    } finally {
      statsInFlightRef.current = false;
      schedulePoll();
    }
  }

  function schedulePoll() {
    clearTimer(pollTimerRef);
    if (!shouldRunVisibleSync(visibleRef.current)) {
      return;
    }

    const idleFor = Date.now() - lastClickAtRef.current;
    pollTimerRef.current = window.setTimeout(() => {
      pollTimerRef.current = null;
      void refreshStats();
    }, pollDelayMs(idleFor || 0));
  }

  async function sendPresence(force = false) {
    if (
      !shouldSendStandaloneHeartbeat({
        visible: visibleRef.current,
        inFlight: presenceInFlightRef.current,
        now: Date.now(),
        lastHeartbeatAt: currentHeartbeatAt(),
        force,
      })
    ) {
      if (shouldRunVisibleSync(visibleRef.current) && presenceTimerRef.current === null) {
        schedulePresence();
      }
      return;
    }

    presenceInFlightRef.current = true;

    try {
      const result = await fetchJson("/api/presence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: sessionIdRef.current }),
      });

      if (
        result.ok &&
        result.body &&
        typeof result.body === "object" &&
        "online" in result.body
      ) {
        publishOnline((result.body as { online: number }).online);
        markHeartbeat();
      }
    } catch {
      // Presence is approximate; keep the last known value.
    } finally {
      presenceInFlightRef.current = false;
      schedulePresence();
    }
  }

  function schedulePresence() {
    clearTimer(presenceTimerRef);
    if (!shouldRunVisibleSync(visibleRef.current)) {
      return;
    }

    presenceTimerRef.current = window.setTimeout(() => {
      presenceTimerRef.current = null;
      void sendPresence();
    }, PRESENCE_HEARTBEAT_MS);
  }

  function handleAskAdam() {
    engineRef.current = recordLocalClick(engineRef.current);
    personalDeltaRef.current += 1;
    if (!personalReadyRef.current) {
      personalTotalRef.current = readPersonalClicks();
      personalReadyRef.current = true;
    }
    personalTotalRef.current += 1;
    lastClickAtRef.current = Date.now();
    publishCount();
    setCountIntroDone(true);
    setResponse((current) => nextResponse(current));
    schedulePersonalPersist();
    particlesRef.current?.burstFromButton(
      buttonRef.current,
      burstCountForActivation(personalTotalRef.current),
    );
    if (
      engineRef.current.unsent >= MAX_BATCH_CLICKS &&
      !engineRef.current.inflight
    ) {
      void flushClicks(false);
    } else {
      scheduleFlush();
    }
  }

  useEffect(() => {
    sessionIdRef.current = readSessionId();
    personalTotalRef.current = Math.max(
      personalTotalRef.current,
      readPersonalClicks(),
    );
    personalReadyRef.current = true;
    visibleRef.current = document.visibilityState === "visible";
    lastClickAtRef.current = Date.now();
    lastHeartbeatAtRef.current = readSharedHeartbeatAt();

    const startTimer = window.setTimeout(() => {
      void refreshStats();
      void sendPresence(true);
    }, 0);

    function onVisibilityChange() {
      const visible = document.visibilityState === "visible";
      visibleRef.current = visible;

      if (!visible) {
        clearTimer(pollTimerRef);
        clearTimer(presenceTimerRef);
        persistPersonalClicks();
        if (!hiddenFlushSentRef.current) {
          hiddenFlushSentRef.current = true;
          void flushClicks(true);
        }
        return;
      }

      hiddenFlushSentRef.current = false;
      void refreshStats();
      void sendPresence(true);
      scheduleFlush();
    }

    function onPageHide() {
      persistPersonalClicks();
      if (!hiddenFlushSentRef.current) {
        hiddenFlushSentRef.current = true;
        void flushClicks(true);
      }
    }

    function onStorage(event: StorageEvent) {
      if (event.key === "mta:personal-clicks") {
        personalTotalRef.current = Math.max(
          personalTotalRef.current,
          readPersonalClicks(),
        );
      }
      if (event.key === "mta:last-heartbeat" && event.newValue) {
        const parsed = Number(event.newValue);
        if (Number.isFinite(parsed) && parsed > lastHeartbeatAtRef.current) {
          lastHeartbeatAtRef.current = parsed;
        }
      }
    }

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("storage", onStorage);

    return () => {
      window.clearTimeout(startTimer);
      persistPersonalClicks();
      clearTimer(flushTimerRef);
      clearTimer(pollTimerRef);
      clearTimer(presenceTimerRef);
      clearTimer(personalTimerRef);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("storage", onStorage);
    };
    // The live sync loop is intentionally started once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <BitcoinParticles ref={particlesRef} />
      <p className="home-counter tabular-nums">
        {countValue === null ? (
          "—"
        ) : countIntroDone ? (
          formatCount(countValue)
        ) : (
          <CountingNumber
            grouping
            trigger="view"
            value={countValue}
            onComplete={() => setCountIntroDone(true)}
          />
        )}
      </p>
      <p className="home-counter-label">
        times we&apos;ve asked Adam to move the coins.
      </p>

      <p className="home-presence">
        <span
          className={presenceLive ? "online-dot is-live" : "online-dot"}
          aria-hidden="true"
        />
        <span
          key={onlineCount === null ? "loading" : onlineCount}
          className="online-count"
        >
          {formatOnlinePresence(onlineCount)}
        </span>
      </p>

      <div className="adam-stage">
        <div className="adam-peek">
          <Image
            src="/adam.png"
            alt="Adam Back peeking over the button"
            width={1254}
            height={1254}
            sizes="(max-width: 767px) 250px, 320px"
            preload
            fetchPriority="high"
            className="adam-peek-image"
          />
        </div>
        <button
          ref={buttonRef}
          type="button"
          className="coin-button"
          onClick={handleAskAdam}
        >
          MOVE THE FUCKING COINS
        </button>
      </div>

      <p className="home-response" aria-live="polite" aria-atomic="true">
        {response}
      </p>
    </>
  );
}
