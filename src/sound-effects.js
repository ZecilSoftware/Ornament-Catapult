const impactInterval = 0.09;
const secondaryInterval = 0.14;
const minimumBounceSpeed = 0.75;

export function createSoundEffects() {
  const AudioContext = window.AudioContext ?? window.webkitAudioContext;
  const voices = new Set();
  let context;
  let resume;
  let snapBuffer;
  let enabled = Boolean(AudioContext);
  let disposed = false;
  let generation = 0;
  let nextImpact = 0;
  let nextSecondary = 0;

  function unlock(event) {
    if (!event.isTrusted || !enabled || disposed || context?.state === 'running') return;
    try {
      context ??= new AudioContext();
      resume = context.resume().catch(() => {});
    } catch {
      // Audio can be unavailable even when the browser exposes the API.
    }
  }

  function play(source, duration, volume) {
    const gain = context.createGain();
    const now = context.currentTime;
    const end = now + duration;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, end);
    source.connect(gain);
    gain.connect(context.destination);
    const release = () => {
      voices.delete(stop);
      source.onended = null;
      source.disconnect();
      gain.disconnect();
    };
    const stop = () => {
      release();
      source.stop();
    };
    voices.add(stop);
    source.onended = release;
    source.start(now);
    source.stop(end);
  }

  function tone(type, start, end, duration, volume) {
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(start, context.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(end, context.currentTime + duration);
    play(oscillator, duration, volume);
  }

  function playSnap() {
    const duration = 0.075;
    if (!snapBuffer) {
      snapBuffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate);
      const samples = snapBuffer.getChannelData(0);
      let low = 0;
      for (let i = 0; i < samples.length; i += 1) {
        low = low * 0.76 + (Math.random() * 2 - 1) * 0.24;
        samples[i] = low;
      }
    }
    const source = context.createBufferSource();
    source.buffer = snapBuffer;
    play(source, duration, 0.42);
    tone('triangle', 260, 72, 0.07, 0.12);
  }

  function launch() {
    if (!enabled || !context) return;
    if (context.state === 'running') {
      playSnap();
      return;
    }
    // The first touch release can launch before its resume promise settles.
    const roundGeneration = generation;
    const deadline = performance.now() + 100;
    resume?.then(() => {
      if (generation === roundGeneration && context?.state === 'running' &&
          performance.now() <= deadline) playSnap();
    });
  }

  function impact({ source, target, speed }) {
    if (!enabled || context?.state !== 'running' || !Number.isFinite(speed) || target === 'santa') return;
    const primary = source === 'projectile' && (target === 'tree' || target === 'present');
    const now = context.currentTime;
    if (primary ? now < nextImpact : now < nextSecondary || speed < minimumBounceSpeed) return;

    nextSecondary = now + secondaryInterval;
    const strength = Math.min(1, speed / (primary ? 30 : 8));
    if (primary) {
      nextImpact = now + impactInterval;
      const tree = target === 'tree';
      tone('triangle', tree ? 175 : 255, tree ? 54 : 94, 0.14, 0.09 + strength * 0.15);
      tone('sine', tree ? 880 : 660, tree ? 730 : 490, 0.11, 0.02 + strength * 0.04);
    } else if (target === 'ground') {
      tone('triangle', 170, 64, 0.075, 0.025 + strength * 0.075);
    } else {
      tone('sine', 980, 860, 0.11, 0.025 + strength * 0.06);
    }
  }

  function reset() {
    generation += 1;
    for (const stop of voices) stop();
    nextImpact = 0;
    nextSecondary = 0;
  }

  return {
    supported: Boolean(AudioContext),
    get enabled() { return enabled; },
    setEnabled(value) {
      enabled = Boolean(value && AudioContext);
      if (!enabled) reset();
    },
    unlock,
    launch,
    impact,
    reset,
    dispose() {
      disposed = true;
      reset();
      context?.close().catch(() => {});
      context = undefined;
      resume = undefined;
      snapBuffer = undefined;
    },
  };
}
