import { renderBackgroundMusic } from './background-music.js';

const impactInterval = 0.09;
const secondaryInterval = 0.14;
const minimumBounceSpeed = 0.75;

export function createSoundEffects({ music = false } = {}) {
  const AudioContext = window.AudioContext ?? window.webkitAudioContext;
  const voices = new Set();
  let context;
  let resume;
  let musicBuffer;
  let musicSource;
  let musicGain;
  let musicEnabled = music && Boolean(AudioContext);
  let musicActive = true;
  let musicVolume = 1;
  let musicOffset = 0;
  let musicStartedAt = 0;
  let snapBuffer;
  let hoBuffer;
  let oofBuffer;
  let enabled = Boolean(AudioContext);
  let disposed = false;
  let generation = 0;
  let nextImpact = 0;
  let nextSecondary = 0;

  function startMusic() {
    if (!musicEnabled || !musicActive || musicSource || disposed || context?.state !== 'running') return;
    try {
      musicBuffer ??= renderBackgroundMusic(context);
      if (!musicGain) {
        musicGain = context.createGain();
        musicGain.gain.value = musicVolume;
        musicGain.connect(context.destination);
      }
      const source = context.createBufferSource();
      source.buffer = musicBuffer;
      source.loop = true;
      source.connect(musicGain);
      musicStartedAt = context.currentTime;
      source.start(musicStartedAt, musicOffset);
      musicSource = source;
    } catch {
      // Background music is optional even when the other cues can play.
    }
  }

  function stopMusic() {
    if (!musicSource) return;
    musicOffset = (musicOffset + (context.currentTime - musicStartedAt)) % musicBuffer.duration;
    musicSource.stop();
    musicSource.disconnect();
    musicSource = undefined;
  }

  function resumeAudio() {
    if (context.state === 'running') {
      startMusic();
      return;
    }
    resume = context.resume().then(startMusic).catch(() => {});
  }

  function unlock(event) {
    if (!event.isTrusted || (!enabled && !musicEnabled) || disposed) return;
    try {
      if (!context) {
        context = new AudioContext();
        if (music) context.addEventListener('statechange', startMusic);
      }
      resumeAudio();
    } catch {
      // Audio can be unavailable even when the browser exposes the API.
    }
  }

  function play(source, duration, volume, delay = 0) {
    const gain = context.createGain();
    const start = context.currentTime + delay;
    const end = start + duration;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.004);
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
    source.start(start);
    source.stop(end);
  }

  function tone(type, start, end, duration, volume, delay = 0) {
    const oscillator = context.createOscillator();
    const time = context.currentTime + delay;
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(start, time);
    oscillator.frequency.exponentialRampToValueAtTime(end, time + duration);
    play(oscillator, duration, volume, delay);
  }

  function playCrunch(volume, rate = 1) {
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
    source.playbackRate.value = rate;
    play(source, duration / rate, volume);
  }

  function playSnap() {
    playCrunch(0.42);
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
    if (!enabled || context?.state !== 'running' || !Number.isFinite(speed)) return;
    if (target === 'santa') {
      if (source === 'projectile') playKnockdown();
      return;
    }
    if (target === 'reindeer' && source === 'projectile') {
      reindeer('yell');
      return;
    }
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

  function hoSyllable() {
    const duration = 0.22;
    const rate = context.sampleRate;
    const buffer = context.createBuffer(1, Math.ceil(rate * duration), rate);
    const samples = buffer.getChannelData(0);
    // Harmonics around 475 Hz and 830 Hz give the low voiced note a rounded vowel.
    const harmonics = [0.21, 0.12, 0.36, 0.27, 0.08, 0.13, 0.07];
    let phase = 0;
    for (let i = 0; i < samples.length; i += 1) {
      const progress = i / samples.length;
      const vowel = Math.min(1, progress * 6) * (1 - progress) ** 0.65;
      phase += 2 * Math.PI * (127 + 24 * Math.sin(progress * Math.PI) - 32 * progress) / rate;
      let voice = 0;
      for (const [index, weight] of harmonics.entries()) {
        voice += Math.sin(phase * (index + 1)) * weight;
      }
      // A short breath before the vowel helps each repeat sound like a separate syllable.
      const breath = (Math.random() * 2 - 1) * 0.12 * Math.max(0, 1 - progress * 6);
      samples[i] = vowel * voice + breath;
    }
    return buffer;
  }

  function oofSyllable() {
    const duration = 0.19;
    const rate = context.sampleRate;
    const buffer = context.createBuffer(1, Math.ceil(rate * duration), rate);
    const samples = buffer.getChannelData(0);
    let phase = 0;
    for (let i = 0; i < samples.length; i += 1) {
      const progress = i / samples.length;
      phase += 2 * Math.PI * (146 - 62 * progress) / rate;
      const vowel = 0.4 * Math.sin(phase) + 0.17 * Math.sin(2 * phase) +
        0.33 * Math.sin(3 * phase) + 0.09 * Math.sin(6 * phase);
      const voiced = Math.min(1, progress * 18) * Math.max(0, 1 - progress * 1.5);
      // A brief unvoiced tail gives the falling vowel its final “f”.
      const breath = Math.max(0, 1 - Math.abs(progress - 0.73) / 0.25);
      samples[i] = voiced * vowel + breath * (Math.random() * 2 - 1) * 0.32;
    }
    return buffer;
  }

  function playKnockdown() {
    oofBuffer ??= oofSyllable();
    const source = context.createBufferSource();
    source.buffer = oofBuffer;
    play(source, oofBuffer.duration, 0.40);
    // The fall takes about a third of a second, then Santa settles into the snow.
    tone('triangle', 112, 43, 0.15, 0.25, 0.29);
    tone('triangle', 81, 38, 0.10, 0.09, 0.405);
  }

  function santa(cue, count) {
    if (!enabled || context?.state !== 'running') return;

    switch (cue) {
      case 'arrival':
        for (const [index, pitch] of [1460, 1780, 1570, 1930].entries()) {
          const delay = index * 0.118;
          tone('sine', pitch, pitch, 0.19, 0.095, delay);
          tone('sine', pitch * 1.49, pitch * 1.49, 0.1, 0.045, delay);
        }
        break;
      case 'laugh':
        hoBuffer ??= hoSyllable();
        for (const [index, rate] of [1.08, 1, 0.91].entries()) {
          const source = context.createBufferSource();
          source.buffer = hoBuffer;
          source.playbackRate.value = rate;
          play(source, hoBuffer.duration / rate, 0.37 - index * 0.04, index * 0.2);
        }
        break;
      case 'present':
        for (let index = 0; index < count; index += 1) {
          const delay = index * 0.055;
          tone('triangle', 120 + index * 13, 51, 0.1, 0.13, delay);
          tone('sine', 440 + index * 43, 170, 0.045, 0.025, delay);
        }
        break;
      case 'toss':
        tone('triangle', 420, 1400, 0.18, 0.075);
        break;
      case 'hang': {
        const pitches = [1047, 1319, 1568];
        for (let index = 0; index < Math.min(count, pitches.length); index += 1) {
          const pitch = pitches[index];
          tone('sine', pitch, pitch, 0.17, 0.08, index * 0.04);
          tone('sine', pitch * 2.41, pitch * 2.41, 0.09, 0.026, index * 0.04);
        }
        break;
      }
    }
  }

  function reindeer(cue) {
    if (!enabled || context?.state !== 'running') return;

    if (cue === 'hoof' || cue === 'gallop') {
      const running = cue === 'gallop';
      playCrunch(running ? 0.19 : 0.15, running ? 1.55 : 1.15);
      tone('triangle', running ? 137 : 108, 62, 0.064, running ? 0.09 : 0.066);
    } else if (cue === 'laugh') {
      hoBuffer ??= hoSyllable();
      for (const [index, rate] of [1.72, 1.52, 1.34].entries()) {
        const source = context.createBufferSource();
        source.buffer = hoBuffer;
        source.playbackRate.value = rate;
        play(source, hoBuffer.duration / rate, 0.30 - index * 0.04, index * 0.16);
      }
    } else if (cue === 'yell') {
      oofBuffer ??= oofSyllable();
      const source = context.createBufferSource();
      source.buffer = oofBuffer;
      source.playbackRate.value = 1.64;
      play(source, oofBuffer.duration / 1.64, 0.41);
      tone('triangle', 586, 250, 0.16, 0.055);
    }
  }

  function frosty() {
    if (!enabled || context?.state !== 'running') return;

    const melody = [784, 988, 1175, 1319, 1175, 988, 880, 1047];
    melody.forEach((pitch, index) => {
      const delay = index * 0.26;
      const duration = index === melody.length - 1 ? 0.52 : 0.32;
      tone('sine', pitch, pitch, duration, 0.13, delay);
      tone('sine', pitch * 2.41, pitch * 2.41, 0.14, 0.04, delay);
    });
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
    get musicEnabled() { return musicEnabled; },
    setMusicEnabled(value) {
      musicEnabled = Boolean(value && music && AudioContext);
      if (musicEnabled) startMusic();
      else {
        stopMusic();
        musicOffset = 0;
      }
    },
    setMusicActive(value) {
      if (value === musicActive) return;
      musicActive = value;
      if (!musicActive) stopMusic();
      else if (musicEnabled && context) resumeAudio();
    },
    setMusicVolume(value) {
      musicVolume = value;
      if (musicGain) musicGain.gain.setTargetAtTime(value, context.currentTime, 0.01);
    },
    unlock,
    launch,
    impact,
    santa,
    reindeer,
    frosty,
    reset,
    dispose() {
      disposed = true;
      reset();
      stopMusic();
      musicGain?.disconnect();
      context?.removeEventListener('statechange', startMusic);
      context?.close().catch(() => {});
      context = undefined;
      resume = undefined;
      musicBuffer = undefined;
      musicGain = undefined;
      snapBuffer = undefined;
      hoBuffer = undefined;
      oofBuffer = undefined;
    },
  };
}
