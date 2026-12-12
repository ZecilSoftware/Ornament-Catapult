const warmupMs = 500;
const sampleMs = 1000;
const targetFps = 45;
let sessionTier;

export const performanceTiers = [
  { effects: true, occlusion: true, maxPixelRatio: 2 },
  { effects: true, occlusion: false, maxPixelRatio: 2 },
  { effects: true, occlusion: false, maxPixelRatio: 1 },
  { effects: false, occlusion: false, maxPixelRatio: 1 },
  { effects: false, occlusion: false, maxPixelRatio: 0.75 },
];

function storageKey() {
  return `ornament-catapult:performance:v1:${location.pathname}`;
}

export function readPerformanceTier() {
  if (sessionTier !== undefined) return sessionTier;
  try {
    const stored = localStorage.getItem(storageKey());
    if (stored !== null && /^(0|[1-9]\d*)$/.test(stored) && performanceTiers[Number(stored)]) {
      sessionTier = Number(stored);
    }
  } catch {
    // The game can still tune the current session when storage is unavailable.
  }
  return sessionTier;
}

export function savePerformanceTier(tier) {
  sessionTier = tier;
  try {
    localStorage.setItem(storageKey(), String(tier));
  } catch {
    // Keep the measured tier in memory.
  }
}

export function createFrameSampler() {
  let startedAt;
  let previousFrame;
  let duration = 0;
  let frames = 0;
  let slowFrames = 0;

  return {
    reset() {
      startedAt = undefined;
      previousFrame = undefined;
      duration = frames = slowFrames = 0;
    },
    sample(now) {
      startedAt ??= now;
      const elapsed = now - (previousFrame ?? now);
      previousFrame = now;
      if (now - startedAt < warmupMs || elapsed <= 0) return;
      duration += elapsed;
      frames += 1;
      if (elapsed > 1000 / targetFps) slowFrames += 1;
      if (duration < sampleMs || frames < 4) return;

      // Require several slow frames so a single long task cannot trigger a downgrade.
      const belowTarget = frames * 1000 / duration < targetFps && slowFrames >= 3 && slowFrames * 2 >= frames;
      duration = frames = slowFrames = 0;
      return belowTarget;
    },
  };
}
