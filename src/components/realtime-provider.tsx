"use client";

import { RealtimeProvider } from "@upstash/realtime/client";

import { REALTIME_RECONNECT_ATTEMPTS } from "@/lib/constants";

export function AppRealtimeProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <RealtimeProvider
      api={{ url: "/api/realtime" }}
      maxReconnectAttempts={REALTIME_RECONNECT_ATTEMPTS}
    >
      {children}
    </RealtimeProvider>
  );
}
