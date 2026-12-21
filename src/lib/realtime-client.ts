"use client";

import { createRealtime } from "@upstash/realtime/client";

import type { RealtimeEvents } from "@/lib/realtime-schema";

export const { useRealtime } = createRealtime<RealtimeEvents>();
