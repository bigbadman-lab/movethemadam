"use client";

import { useEffect, useRef, useState } from "react";

const TICK_MS = 30;

type CountingNumberProps = {
  value: number;
  from?: number;
  duration?: number;
  decimals?: number;
  grouping?: boolean;
  locale?: string;
  pad?: number;
  trigger?: "mount" | "view";
  onComplete?: () => void;
  className?: string;
};

function easeOutCubic(progress: number): number {
  return 1 - (1 - progress) ** 3;
}

function formatCountingNumber(
  value: number,
  decimals: number,
  grouping: boolean,
  locale: string,
  pad: number,
): string {
  const formatted = new Intl.NumberFormat(locale, {
    useGrouping: grouping,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    minimumIntegerDigits: pad,
  }).format(value);

  return formatted;
}

export function CountingNumber({
  value,
  from = 0,
  duration = 2000,
  decimals = 0,
  grouping = false,
  locale = "en-US",
  pad = 1,
  trigger = "mount",
  onComplete,
  className,
}: CountingNumberProps) {
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const currentRef = useRef(from);
  const timerRef = useRef<number | null>(null);
  const startRef = useRef<number | null>(null);
  const fromRef = useRef(from);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  const [display, setDisplay] = useState(from);
  const [active, setActive] = useState(trigger !== "view");

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    if (trigger !== "view") {
      return;
    }

    const node = rootRef.current;
    if (!node) {
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setActive(true);
          observer.disconnect();
        }
      },
      { threshold: 0.2 },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [trigger]);

  useEffect(() => {
    function finish(next: number) {
      currentRef.current = next;
      setDisplay(next);
      if (!completedRef.current) {
        completedRef.current = true;
        onCompleteRef.current?.();
      }
    }

    if (!active) {
      return;
    }

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    if (reduceMotion || duration <= 0) {
      finish(value);
      return;
    }

    completedRef.current = false;
    fromRef.current = currentRef.current;
    startRef.current = null;

    function tick(now: number) {
      if (startRef.current === null) {
        startRef.current = now;
      }

      const elapsed = now - startRef.current;
      const progress = Math.min(1, elapsed / duration);
      const next =
        fromRef.current + (value - fromRef.current) * easeOutCubic(progress);
      const rounded =
        decimals > 0 ? next : Math.round(next);

      currentRef.current = rounded;
      setDisplay(rounded);

      if (progress < 1) {
        timerRef.current = window.setTimeout(() => tick(performance.now()), TICK_MS);
        return;
      }

      finish(value);
    }

    tick(performance.now());

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [active, decimals, duration, value]);

  const formattedDisplay = formatCountingNumber(
    display,
    decimals,
    grouping,
    locale,
    pad,
  );
  const formattedValue = formatCountingNumber(
    value,
    decimals,
    grouping,
    locale,
    pad,
  );

  return (
    <span
      ref={rootRef}
      data-slot="counting-number"
      className={["tabular-nums", className].filter(Boolean).join(" ")}
    >
      <span className="sr-only">{formattedValue}</span>
      <span aria-hidden="true">
        <span className="motion-reduce:hidden [@media(scripting:none)]:hidden">
          {formattedDisplay}
        </span>
        <span className="hidden motion-reduce:inline [@media(scripting:none)]:inline">
          {formattedValue}
        </span>
      </span>
    </span>
  );
}
