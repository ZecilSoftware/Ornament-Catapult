const impactInterval = 0.09;
const secondaryInterval = 0.14;
const minimumBounceSpeed = 0.75;

export function createSoundEffects() {
  const AudioContext = window.AudioContext ?? window.webkitAudioContext;
  const voices = new Set();
  let context;
  let resume;
  let whooshBuffer;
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

  function play(source, duration, volume, { filter, attack = 0.004, start = context.currentTime } = {}) {
    const gain = context.createGain();
    const end = start + duration;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.001, end);
    if (filter) source.connect(filter);
    (filter ?? source).connect(gain);
    gain.connect(context.destination);
    const release = () => {
      voices.delete(stop);
      source.onended = null;
      source.disconnect();
      filter?.disconnect();
      gain.disconnect();
    };
    const stop = () => {
      release();
      source.stop();
    };
    voices.add(stop);
    source.onended = release;
    source.start(start);
    source.stop(end);
  }

  function tone(type, start, end, duration, volume) {
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(start, context.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(end, context.currentTime + duration);
    play(oscillator, duration, volume);
  }

  function playRelease() {
    const twangDuration = 0.115;
    const whooshDuration = 0.085;
    if (!whooshBuffer) {
      whooshBuffer = context.createBuffer(1, Math.ceil(context.sampleRate * whooshDuration), context.sampleRate);
      const samples = whooshBuffer.getChannelData(0);
      for (let i = 0; i < samples.length; i += 1) {
        samples[i] = Math.random() * 2 - 1;
      }
    }

    const start = context.currentTime;
    const twang = context.createOscillator();
    twang.type = 'sawtooth';
    // Pitch drops fastest just after release, as the bands lose tension.
    twang.frequency.setValueAtTime(460, start);
    twang.frequency.exponentialRampToValueAtTime(170, start + 0.045);
    twang.frequency.exponentialRampToValueAtTime(125, start + twangDuration);
    const twangFilter = context.createBiquadFilter();
    twangFilter.type = 'lowpass';
    twangFilter.frequency.setValueAtTime(2400, start);
    twangFilter.frequency.exponentialRampToValueAtTime(430, start + 0.105);
    play(twang, twangDuration, 0.18, { filter: twangFilter, start });

    const whoosh = context.createBufferSource();
    whoosh.buffer = whooshBuffer;
    const whooshFilter = context.createBiquadFilter();
    whooshFilter.type = 'bandpass';
    whooshFilter.Q.value = 0.8;
    whooshFilter.frequency.setValueAtTime(2150, start);
    whooshFilter.frequency.exponentialRampToValueAtTime(780, start + whooshDuration);
    play(whoosh, whooshDuration, 0.18, { filter: whooshFilter, attack: 0.013, start });
  }

  function launch() {
    if (!enabled || !context) return;
    if (context.state === 'running') {
      playRelease();
      return;
    }
    // The first touch release can launch before its resume promise settles.
    const roundGeneration = generation;
    const deadline = performance.now() + 100;
    resume?.then(() => {
      if (generation === roundGeneration && context?.state === 'running' &&
          performance.now() <= deadline) playRelease();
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
      whooshBuffer = undefined;
    },
  };
}
