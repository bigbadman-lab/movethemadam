"use client";

import Image from "next/image";
import { Suspense, use, useEffect, useRef, useState } from "react";
import { browser } from "react-dom";

import {
  BitcoinParticles,
  type BitcoinParticlesHandle,
} from "@/components/bitcoin-particles";
import { AppRealtimeProvider } from "@/components/realtime-provider";
import { CountingNumber } from "@/components/ui/counting-number";

import {
  LIVE_PRESENCE_THRESHOLD,
  MAX_BATCH_CLICKS,
  PERSONAL_PERSIST_MS,
  PRESENCE_HEARTBEAT_MS,
  RECENT_DISPLAY_REFRESH_MS,
  REMOTE_BURST_MIN_INTERVAL_MS,
  REMOTE_PRESS_MS,
  REMOTE_RESPONSE_MIN_INTERVAL_MS,
  REQUEST_TIMEOUT_MS,
  RETRY_LIFETIME_MS,
} from "@/lib/constants";
import {
  isHistoricalActivity,
  isLocalActivityEcho,
  parseActivityTick,
  remoteBurstCount,
} from "@/lib/client/activity";
import {
  applyClickAck,
  applyRealtimeTotal,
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
  formatPresenceLabel,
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
import { readTabId } from "@/lib/client/tab-id";
import { useRealtime } from "@/lib/realtime-client";
import { INITIAL_RESPONSE, nextResponse } from "@/lib/responses";

function nowMs() {
  return Date.now();
}

function randomUnit() {
  return Math.random();
}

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

export function HomeExperience({
  activityChannel,
}: {
  activityChannel: string;
}) {
  return (
    <AppRealtimeProvider>
      <HomeExperienceInner activityChannel={activityChannel} />
    </AppRealtimeProvider>
  );
}

function ActivitySubscriber({
  activityChannel,
  enabled,
  onData,
  onStatus,
}: {
  activityChannel: string;
  enabled: boolean;
  onData: (data: unknown) => void;
  onStatus: (status: string) => void;
}) {
  use(browser());
  const { status } = useRealtime({
    enabled,
    channels: [activityChannel],
    events: ["activity.tick"],
    onData({ data }) {
      onData(data);
    },
  });

  useEffect(() => {
    onStatus(status);
  }, [onStatus, status]);

  return null;
}

function HomeExperienceInner({
  activityChannel,
}: {
  activityChannel: string;
}) {
  const [countValue, setCountValue] = useState<number | null>(null);
  const [countIntroDone, setCountIntroDone] = useState(false);
  const [onlineCount, setOnlineCount] = useState<number | null>(null);
  const [recentCount, setRecentCount] = useState<number | null>(null);
  const [presenceLive, setPresenceLive] = useState(false);
  const [presencePulse, setPresencePulse] = useState(0);
  const [response, setResponse] = useState(INITIAL_RESPONSE);
  const [realtimeEnabled, setRealtimeEnabled] = useState(true);
  const [realtimeStatus, setRealtimeStatus] = useState("disconnected");

  const engineRef = useRef<ClickEngineState>(createClickEngineState());
  const particlesRef = useRef<BitcoinParticlesHandle | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const personalTotalRef = useRef(0);
  const personalReadyRef = useRef(false);
  const sessionIdRef = useRef<string>("");
  const tabIdRef = useRef<string>("");
  const personalDeltaRef = useRef(0);
  const personalTimerRef = useRef<number | null>(null);
  const flushTimerRef = useRef<number | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const presenceTimerRef = useRef<number | null>(null);
  const remotePressTimerRef = useRef<number | null>(null);
  const statsInFlightRef = useRef(false);
  const presenceInFlightRef = useRef(false);
  const lastClickAtRef = useRef(0);
  const lastClicksAtRef = useRef(0);
  const lastOnlineAtRef = useRef(0);
  const latestOnlineRef = useRef<number | null>(null);
  const latestRecentRef = useRef<number | null>(null);
  const displayedOnlineRef = useRef<number | null>(null);
  const lastHeartbeatAtRef = useRef(0);
  const lastRemoteBurstAtRef = useRef(0);
  const lastRemoteResponseAtRef = useRef(0);
  const lastActivitySeqRef = useRef(0);
  const liveEffectsAfterRef = useRef(0);
  const recentFlushesRef = useRef<number[]>([]);
  const hiddenFlushSentRef = useRef(false);
  const visibleRef = useRef(true);
  const flushInFlightRef = useRef(false);
  const realtimeHealthyRef = useRef(false);

  function publishCount() {
    setCountValue(displayedClicks(engineRef.current));
  }

  function applyPresenceDisplay() {
    const online = latestOnlineRef.current;
    if (online === null) {
      return;
    }

    displayedOnlineRef.current = online;
    setOnlineCount(online);
    setRecentCount(latestRecentRef.current);
  }

  function publishPresence(onlineValue: unknown, recentValue?: unknown) {
    if (
      typeof onlineValue !== "number" ||
      !Number.isInteger(onlineValue) ||
      onlineValue < 0
    ) {
      return;
    }

    latestOnlineRef.current = onlineValue;
    if (
      typeof recentValue === "number" &&
      Number.isInteger(recentValue) &&
      recentValue >= 0
    ) {
      latestRecentRef.current = recentValue;
    }

    lastOnlineAtRef.current = Date.now();
    setPresenceLive(true);

    const displayed = displayedOnlineRef.current;
    const nextLive = onlineValue >= LIVE_PRESENCE_THRESHOLD;
    const wasLive =
      displayed !== null && displayed >= LIVE_PRESENCE_THRESHOLD;
    if (displayed === null || nextLive || wasLive !== nextLive) {
      applyPresenceDisplay();
    }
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

  function recentFlushCount(now: number) {
    recentFlushesRef.current = recentFlushesRef.current.filter(
      (stamp) => now - stamp < 4000,
    );
    return recentFlushesRef.current.length;
  }

  function scheduleFlush(delayMs?: number) {
    if (!visibleRef.current && delayMs !== 0) {
      return;
    }

    if (flushTimerRef.current !== null && delayMs === undefined) {
      return;
    }

    const now = nowMs();
    const wait =
      delayMs ??
      nextFlushDelayMs(
        engineRef.current,
        now,
        recentFlushCount(now),
        randomUnit(),
      );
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

  function pressButtonRemotely() {
    const button = buttonRef.current;
    if (!button || button.matches(":active")) {
      return;
    }

    button.classList.add("is-remote-press");
    clearTimer(remotePressTimerRef);
    remotePressTimerRef.current = window.setTimeout(() => {
      remotePressTimerRef.current = null;
      button.classList.remove("is-remote-press");
    }, REMOTE_PRESS_MS);
  }

  function handleRemoteActivity(raw: unknown) {
    const event = parseActivityTick(raw);
    if (!event) {
      return;
    }

    if (event.s <= lastActivitySeqRef.current) {
      engineRef.current = applyRealtimeTotal(engineRef.current, event.t);
      lastClicksAtRef.current = Date.now();
      publishPresence(event.n, event.r);
      publishCount();
      return;
    }

    lastActivitySeqRef.current = event.s;
    engineRef.current = applyRealtimeTotal(engineRef.current, event.t);
    lastClicksAtRef.current = Date.now();
    publishPresence(event.n, event.r);
    publishCount();

    if (event.d <= 0) {
      return;
    }

    if (isHistoricalActivity(event.at, liveEffectsAfterRef.current)) {
      return;
    }

    if (
      isLocalActivityEcho({
        tabId: tabIdRef.current,
        origins: event.o,
        originCount: event.oc,
        lastLocalClickAt: lastClickAtRef.current,
      })
    ) {
      return;
    }

    const now = nowMs();
    if (now - lastRemoteBurstAtRef.current >= REMOTE_BURST_MIN_INTERVAL_MS) {
      lastRemoteBurstAtRef.current = now;
      pressButtonRemotely();
      particlesRef.current?.burstFromButton(
        buttonRef.current,
        remoteBurstCount(event.d),
      );
    }

    if (
      now - lastRemoteResponseAtRef.current >= REMOTE_RESPONSE_MIN_INTERVAL_MS &&
      now - lastClickAtRef.current >= REMOTE_RESPONSE_MIN_INTERVAL_MS
    ) {
      lastRemoteResponseAtRef.current = now;
      setResponse((current) => nextResponse(current));
    }
  }

  async function flushClicks(useKeepalive: boolean) {
    if (!useKeepalive) {
      if (flushInFlightRef.current) {
        return;
      }
      flushInFlightRef.current = true;
    }

    const now = nowMs();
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

    recentFlushesRef.current.push(now);
    const heartbeatDue =
      !useKeepalive &&
      visibleRef.current &&
      shouldPiggybackHeartbeat(nowMs(), currentHeartbeatAt());

    try {
      const result = await fetchJson("/api/clicks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batchId: batch.batchId,
          sessionId: sessionIdRef.current,
          clicks: batch.clicks,
          heartbeat: heartbeatDue,
          tabId: tabIdRef.current,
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
          recent?: number;
        };
        engineRef.current = applyClickAck(engineRef.current, ack);
        lastClicksAtRef.current = nowMs();
        if (typeof ack.online === "number") {
          publishPresence(ack.online, ack.recent);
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

      engineRef.current = markRetry(engineRef.current, nowMs());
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

      engineRef.current = markRetry(engineRef.current, nowMs());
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
        now: nowMs(),
        lastOnlineAt: lastOnlineAtRef.current,
        lastClicksAt: lastClicksAtRef.current,
        realtimeHealthy: realtimeHealthyRef.current,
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
        const stats = result.body as {
          clicks: number;
          online: number;
          recent?: number;
        };
        engineRef.current = applyStatsSnapshot(engineRef.current, stats.clicks);
        lastClicksAtRef.current = nowMs();
        publishPresence(stats.online, stats.recent);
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

    const idleFor = nowMs() - lastClickAtRef.current;
    pollTimerRef.current = window.setTimeout(() => {
      pollTimerRef.current = null;
      void refreshStats();
    }, pollDelayMs(idleFor || 0, randomUnit(), realtimeHealthyRef.current));
  }

  async function sendPresence(force = false) {
    if (
      !shouldSendStandaloneHeartbeat({
        visible: visibleRef.current,
        inFlight: presenceInFlightRef.current,
        now: nowMs(),
        lastHeartbeatAt: currentHeartbeatAt(),
        force,
      })
    ) {
      if (shouldRunVisibleSync(visibleRef.current) && presenceTimerRef.current === null) {
        schedulePresence();
      }
      return;
    }

    if (!sessionIdRef.current || !tabIdRef.current) {
      return;
    }

    presenceInFlightRef.current = true;

    try {
      const result = await fetchJson("/api/presence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: sessionIdRef.current,
          tabId: tabIdRef.current,
        }),
      });

      if (
        result.ok &&
        result.body &&
        typeof result.body === "object" &&
        "online" in result.body
      ) {
        const body = result.body as { online: number; recent?: number };
        publishPresence(body.online, body.recent);
        markHeartbeat();
      }
    } catch {
      // Presence is approximate; keep the last known value.
    } finally {
      presenceInFlightRef.current = false;
      schedulePresence();
    }
  }

  function sendPresenceLeave(keepalive: boolean) {
    const sessionId = sessionIdRef.current;
    const tabId = tabIdRef.current;
    if (!sessionId || !tabId) {
      return;
    }

    void fetch("/api/presence", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, tabId, leave: true }),
      keepalive,
      cache: "no-store",
    })
      .then(() => {
        if (!keepalive && visibleRef.current) {
          void sendPresence(true);
        }
      })
      .catch(() => {
        // Departure is best effort; server-side expiry remains authoritative.
      });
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
    tabIdRef.current = readTabId();
    personalTotalRef.current = Math.max(
      personalTotalRef.current,
      readPersonalClicks(),
    );
    personalReadyRef.current = true;
    visibleRef.current = document.visibilityState === "visible";
    setRealtimeEnabled(visibleRef.current);
    lastClickAtRef.current = nowMs();
    lastHeartbeatAtRef.current = readSharedHeartbeatAt();
    liveEffectsAfterRef.current = nowMs();

    const startTimer = window.setTimeout(() => {
      void refreshStats();
      void sendPresence(true);
    }, 0);

    function onVisibilityChange() {
      const visible = document.visibilityState === "visible";
      visibleRef.current = visible;
      setRealtimeEnabled(visible);

      if (!visible) {
        clearTimer(pollTimerRef);
        clearTimer(presenceTimerRef);
        persistPersonalClicks();
        if (!hiddenFlushSentRef.current) {
          hiddenFlushSentRef.current = true;
          void flushClicks(true);
        }
        sendPresenceLeave(false);
        return;
      }

      hiddenFlushSentRef.current = false;
      liveEffectsAfterRef.current = nowMs();
      applyPresenceDisplay();
      void refreshStats();
      void sendPresence(true);
      scheduleFlush();
    }

    function onPageHide() {
      persistPersonalClicks();
      visibleRef.current = false;
      if (!hiddenFlushSentRef.current) {
        hiddenFlushSentRef.current = true;
        void flushClicks(true);
      }
      sendPresenceLeave(true);
    }

    function onPageShow(event: PageTransitionEvent) {
      if (!event.persisted) {
        return;
      }

      const visible = document.visibilityState === "visible";
      visibleRef.current = visible;
      setRealtimeEnabled(visible);
      if (!visible) {
        return;
      }

      hiddenFlushSentRef.current = false;
      liveEffectsAfterRef.current = nowMs();
      applyPresenceDisplay();
      void refreshStats();
      void sendPresence(true);
      scheduleFlush();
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
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("storage", onStorage);

    return () => {
      window.clearTimeout(startTimer);
      persistPersonalClicks();
      clearTimer(flushTimerRef);
      clearTimer(pollTimerRef);
      clearTimer(presenceTimerRef);
      clearTimer(personalTimerRef);
      clearTimer(remotePressTimerRef);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("storage", onStorage);
    };
    // The live sync loop is intentionally started once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    realtimeHealthyRef.current = realtimeStatus === "connected";
    if (realtimeStatus !== "connected") {
      return;
    }

    liveEffectsAfterRef.current = nowMs();
    const syncTimer = window.setTimeout(() => {
      void refreshStats();
    }, 0);

    return () => {
      window.clearTimeout(syncTimer);
    };
    // Re-sync the authoritative total after each successful connection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [realtimeStatus]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!visibleRef.current) {
        return;
      }

      applyPresenceDisplay();
      const online = displayedOnlineRef.current;
      if (online !== null && online < LIVE_PRESENCE_THRESHOLD) {
        setPresencePulse((tick) => tick + 1);
      }
    }, RECENT_DISPLAY_REFRESH_MS);

    return () => {
      window.clearInterval(timer);
    };
    // Display refresh uses the latest in-memory counts only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <Suspense fallback={null}>
        <ActivitySubscriber
          activityChannel={activityChannel}
          enabled={realtimeEnabled}
          onData={handleRemoteActivity}
          onStatus={setRealtimeStatus}
        />
      </Suspense>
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
          key={
            onlineCount === null
              ? "loading"
              : formatPresenceLabel(onlineCount, recentCount)
          }
          className={
            onlineCount !== null && onlineCount < LIVE_PRESENCE_THRESHOLD
              ? presencePulse % 2 === 0
                ? "online-count is-refresh-pulse"
                : "online-count is-refresh-pulse-alt"
              : "online-count"
          }
        >
          {formatPresenceLabel(onlineCount, recentCount)}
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
