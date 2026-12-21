import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  DESKTOP_PARTICLE_CAP,
  MOBILE_PARTICLE_CAP,
  burstCountForActivation,
  clampParticleCount,
  createParticle,
  isParticleAlive,
  milestoneBurstCount,
  ordinaryBurstCount,
  particleCap,
  particleOpacity,
  stepParticle,
} from "../src/lib/client/bitcoin-particles";

describe("bitcoin particles", () => {
  it("emits 3 to 5 coins for ordinary clicks", () => {
    assert.equal(ordinaryBurstCount(0), 3);
    assert.equal(ordinaryBurstCount(0.99), 5);
    assert.equal(burstCountForActivation(1, 0.2), 3);
  });

  it("replaces ordinary bursts at personal milestones", () => {
    assert.equal(milestoneBurstCount(50), 15);
    assert.equal(milestoneBurstCount(100), 25);
    assert.equal(milestoneBurstCount(500), 35);
    assert.equal(milestoneBurstCount(1000), 50);
    assert.equal(milestoneBurstCount(2000), 50);
    assert.equal(milestoneBurstCount(49), null);
    assert.equal(burstCountForActivation(50, 0), 15);
  });

  it("does not treat page-load totals as celebrations unless crossed by a click", () => {
    assert.equal(milestoneBurstCount(0), null);
    assert.equal(milestoneBurstCount(51), null);
  });

  it("caps particles and prefers newly emitted coins", () => {
    assert.equal(particleCap(false), DESKTOP_PARTICLE_CAP);
    assert.equal(particleCap(true), MOBILE_PARTICLE_CAP);
    assert.deepEqual(clampParticleCount(118, 5, 120), { keep: 115, spawn: 5 });
    assert.deepEqual(clampParticleCount(70, 8, 70), { keep: 62, spawn: 8 });
  });

  it("launches upward, falls under gravity, and fades out", () => {
    const particle = createParticle({ x: 100, y: 200 }, () => 0.5);
    assert.equal(particle.vy < 0, true);
    const risen = stepParticle(particle, 0.1);
    assert.equal(risen.y < particle.y, true);
    const later = stepParticle({ ...risen, vy: 40 }, 0.1);
    assert.equal(later.vy > 40, true);
    assert.equal(particleOpacity({ ...particle, ageMs: 0 }), 1);
    assert.equal(
      particleOpacity({ ...particle, ageMs: particle.lifetimeMs }),
      0,
    );
    assert.equal(isParticleAlive({ ...particle, ageMs: particle.lifetimeMs }), false);
  });
});
