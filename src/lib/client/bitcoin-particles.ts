export const BITCOIN_ORANGE = "#F7931A";
export const DESKTOP_PARTICLE_CAP = 120;
export const MOBILE_PARTICLE_CAP = 70;
export const MAX_DEVICE_PIXEL_RATIO = 2;
export const MIN_PARTICLE_LIFETIME_MS = 900;
export const MAX_PARTICLE_LIFETIME_MS = 1600;

const BITCOIN_LOGO_PATH =
  "M46.11 27.44c.64-4.27-2.61-6.56-7.05-8.09l1.44-5.77-3.51-.88-1.4 5.62c-.92-.23-1.87-.45-2.81-.66l1.41-5.66-3.51-.88-1.44 5.77c-.76-.17-1.51-.34-2.24-.52v-.01l-4.83-1.21-.93 3.74s2.6.6 2.55.63c1.42.36 1.68 1.29 1.64 2.04l-1.64 6.58c.1.02.22.06.37.11l-.37-.09-2.3 9.22c-.17.43-.61 1.08-1.6.83.04.05-2.55-.64-2.55-.64l-1.75 4.02 4.56 1.14c.85.21 1.68.43 2.5.64l-1.46 5.85 3.51.88 1.44-5.78c.96.26 1.89.5 2.8.73l-1.43 5.73 3.51.88 1.46-5.83c6.01 1.14 10.53.68 12.43-4.76 1.53-4.38-.08-6.91-3.24-8.56 2.31-.53 4.05-2.05 4.51-5.19zm-8.08 11.33c-1.09 4.39-8.48 2.02-10.88 1.42l1.94-7.78c2.4.6 10.1 1.78 8.94 6.36zm1.09-11.4c-1 4-7.21 1.97-9.22 1.47l1.76-7.06c2.01.5 8.5 1.44 7.46 5.59z";

export type BurstOrigin = {
  x: number;
  y: number;
};

export type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  spin: number;
  size: number;
  ageMs: number;
  lifetimeMs: number;
  gravity: number;
};

export function isMobileViewport(
  width = typeof window === "undefined" ? 1024 : window.innerWidth,
): boolean {
  return width < 768;
}

export function particleCap(mobile = isMobileViewport()): number {
  return mobile ? MOBILE_PARTICLE_CAP : DESKTOP_PARTICLE_CAP;
}

export function ordinaryBurstCount(random = Math.random()): number {
  return 3 + Math.floor(random * 3);
}

export function milestoneBurstCount(personalTotal: number): number | null {
  if (personalTotal === 50) {
    return 15;
  }
  if (personalTotal === 100) {
    return 25;
  }
  if (personalTotal === 500) {
    return 35;
  }
  if (personalTotal >= 1000 && personalTotal % 1000 === 0) {
    return 50;
  }
  return null;
}

export function burstCountForActivation(
  personalTotal: number,
  random = Math.random(),
): number {
  return milestoneBurstCount(personalTotal) ?? ordinaryBurstCount(random);
}

export function clampParticleCount(
  current: number,
  incoming: number,
  cap: number,
): { keep: number; spawn: number } {
  const spawn = Math.max(0, incoming);
  const overflow = Math.max(0, current + spawn - cap);
  return {
    keep: Math.max(0, current - overflow),
    spawn: Math.min(spawn, cap),
  };
}

export function createParticle(
  origin: BurstOrigin,
  random = Math.random,
): Particle {
  const large = random() < 0.14;
  const size = large ? 38 + random() * 10 : 16 + random() * 20;
  const spread = (random() - 0.5) * 1.15;
  const high = random() < 0.38;
  const speed = (high ? 760 : 460) + random() * (high ? 420 : 280);
  const angle = -Math.PI / 2 + spread;

  return {
    x: origin.x + (random() - 0.5) * 42,
    y: origin.y + (random() - 0.5) * 12,
    vx: Math.cos(angle) * speed * (0.42 + random() * 0.7),
    vy: Math.sin(angle) * speed,
    rotation: random() * Math.PI * 2,
    spin: (random() - 0.5) * 12,
    size,
    ageMs: 0,
    lifetimeMs:
      MIN_PARTICLE_LIFETIME_MS +
      random() * (MAX_PARTICLE_LIFETIME_MS - MIN_PARTICLE_LIFETIME_MS),
    gravity: 1500 + random() * 700,
  };
}

export function stepParticle(particle: Particle, dtSeconds: number): Particle {
  const ageMs = particle.ageMs + dtSeconds * 1000;
  return {
    ...particle,
    x: particle.x + particle.vx * dtSeconds,
    y: particle.y + particle.vy * dtSeconds,
    vy: particle.vy + particle.gravity * dtSeconds,
    vx: particle.vx * Math.pow(0.28, dtSeconds),
    rotation: particle.rotation + particle.spin * dtSeconds,
    ageMs,
  };
}

export function particleOpacity(particle: Particle): number {
  const fadeStart = particle.lifetimeMs * 0.68;
  if (particle.ageMs <= fadeStart) {
    return 1;
  }
  const remaining = particle.lifetimeMs - fadeStart;
  return Math.max(0, 1 - (particle.ageMs - fadeStart) / remaining);
}

export function isParticleAlive(particle: Particle): boolean {
  return particle.ageMs < particle.lifetimeMs;
}

function drawBitcoinLogo(
  ctx: CanvasRenderingContext2D,
  size: number,
): void {
  const radius = size / 2;
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = BITCOIN_ORANGE;
  ctx.beginPath();
  ctx.arc(radius, radius, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(radius, radius);
  ctx.rotate((13.8 * Math.PI) / 180);
  ctx.scale(size / 64, size / 64);
  ctx.translate(-32, -32);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill(new Path2D(BITCOIN_LOGO_PATH));
  ctx.restore();
}

export class BitcoinParticleEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private particles: Particle[] = [];
  private sprites = new Map<number, HTMLCanvasElement>();
  private frameId: number | null = null;
  private lastTime = 0;
  private running = false;
  private reducedMotion = false;
  private width = 0;
  private height = 0;
  private dpr = 1;

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) {
      throw new Error("Canvas 2D context unavailable");
    }
    this.canvas = canvas;
    this.ctx = ctx;
    this.resize();
  }

  setReducedMotion(enabled: boolean) {
    this.reducedMotion = enabled;
    if (enabled) {
      this.clear();
    }
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, MAX_DEVICE_PIXEL_RATIO);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.max(1, Math.round(this.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(this.height * this.dpr));
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  burst(origin: BurstOrigin, count: number) {
    if (this.reducedMotion || count <= 0) {
      return;
    }

    const cap = particleCap();
    const { keep, spawn } = clampParticleCount(
      this.particles.length,
      count,
      cap,
    );
    if (keep < this.particles.length) {
      this.particles = this.particles.slice(this.particles.length - keep);
    }

    for (let i = 0; i < spawn; i += 1) {
      this.particles.push(createParticle(origin));
    }

    this.start();
  }

  clear() {
    this.particles = [];
    this.stop();
    this.ctx.clearRect(0, 0, this.width, this.height);
  }

  destroy() {
    this.clear();
    this.sprites.clear();
  }

  isRunning() {
    return this.running;
  }

  activeCount() {
    return this.particles.length;
  }

  private start() {
    if (this.running) {
      return;
    }
    this.running = true;
    this.lastTime = performance.now();
    this.frameId = window.requestAnimationFrame(this.tick);
  }

  private stop() {
    this.running = false;
    if (this.frameId !== null) {
      window.cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
  }

  private tick = (now: number) => {
    if (!this.running) {
      return;
    }

    const dtSeconds = Math.min(0.032, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.particles = this.particles
      .map((particle) => stepParticle(particle, dtSeconds))
      .filter(isParticleAlive);

    this.ctx.clearRect(0, 0, this.width, this.height);
    for (const particle of this.particles) {
      this.drawParticle(particle);
    }

    if (this.particles.length === 0) {
      this.stop();
      return;
    }

    this.frameId = window.requestAnimationFrame(this.tick);
  };

  private drawParticle(particle: Particle) {
    const sprite = this.spriteFor(particle.size);
    this.ctx.save();
    this.ctx.globalAlpha = particleOpacity(particle);
    this.ctx.translate(particle.x, particle.y);
    this.ctx.rotate(particle.rotation);
    this.ctx.drawImage(
      sprite,
      -particle.size / 2,
      -particle.size / 2,
      particle.size,
      particle.size,
    );
    this.ctx.restore();
  }

  private spriteFor(size: number): HTMLCanvasElement {
    const key = Math.round(size);
    const cached = this.sprites.get(key);
    if (cached) {
      return cached;
    }

    const sprite = document.createElement("canvas");
    const pixelSize = Math.max(32, key * 2);
    sprite.width = pixelSize;
    sprite.height = pixelSize;
    const ctx = sprite.getContext("2d");
    if (ctx) {
      drawBitcoinLogo(ctx, pixelSize);
    }
    this.sprites.set(key, sprite);
    return sprite;
  }
}
