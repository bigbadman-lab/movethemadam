"use client";

import { useEffect, useImperativeHandle, useRef, type Ref } from "react";

import { BitcoinParticleEngine } from "@/lib/client/bitcoin-particles";

export type BitcoinParticlesHandle = {
  burstFromButton: (button: HTMLElement | null, count: number) => void;
};

type BitcoinParticlesProps = {
  ref?: Ref<BitcoinParticlesHandle>;
};

export function BitcoinParticles({ ref }: BitcoinParticlesProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<BitcoinParticleEngine | null>(null);

  useImperativeHandle(ref, () => ({
    burstFromButton(button, count) {
      if (!button || !engineRef.current) {
        return;
      }
      const rect = button.getBoundingClientRect();
      engineRef.current.burst(
        {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        },
        count,
      );
    },
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const engine = new BitcoinParticleEngine(canvas);
    engineRef.current = engine;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    engine.setReducedMotion(motionQuery.matches);

    function onMotionChange(event: MediaQueryListEvent) {
      engine.setReducedMotion(event.matches);
    }

    function onResize() {
      engine.resize();
    }

    function onVisibilityChange() {
      if (document.visibilityState !== "visible") {
        engine.clear();
      }
    }

    motionQuery.addEventListener("change", onMotionChange);
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      motionQuery.removeEventListener("change", onMotionChange);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="bitcoin-canvas"
      aria-hidden="true"
    />
  );
}
