import { renderBackgroundMusic } from './background-music.js';

const crossfadeSeconds = 0.3;
const campaignRmsCeiling = 0.30;

function campaignTrackGain(buffer) {
  const windowSamples = Math.round(buffer.sampleRate * 0.025);
  let peak = 0;
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const samples = buffer.getChannelData(channel);
    for (let start = 0; start < samples.length; start += windowSamples) {
      const end = Math.min(start + windowSamples, samples.length);
      let energy = 0;
      // Sample every eighth frame to limit the cost of metering long recordings.
      for (let i = start; i < end; i += 8) energy += samples[i] ** 2;
      peak = Math.max(peak, Math.sqrt(energy / Math.ceil((end - start) / 8)));
    }
  }
  return Math.min(1, campaignRmsCeiling / peak);
}

export function createMusicPlayback(titleTrack) {
  const voices = new Set();
  const trackGains = new WeakMap();
  let context;
  let output;
  let volume = 1;
  let active = false;
  let track = titleTrack;
  let recording;
  let titleBuffer;
  let request;
  let decoding = Promise.resolve();
  let fallback;
  let current;
  let offset = 0;

  async function loadRecording() {
    const controller = new AbortController();
    const requestedTrack = track;
    request = controller;
    try {
      const response = await fetch(requestedTrack, { signal: controller.signal });
      if (!response.ok) throw new Error('Music request failed');
      const bytes = await response.arrayBuffer();
      const ready = decoding.then(() => {
        if (!controller.signal.aborted) return context.decodeAudioData(bytes);
      });
      // Decoding cannot be aborted once it starts. Wait before allocating another PCM buffer.
      decoding = ready.then(() => {}, () => {});
      const buffer = await ready;
      if (controller.signal.aborted) return;
      recording = buffer;
      if (requestedTrack === titleTrack) titleBuffer = buffer;
      else trackGains.set(buffer, campaignTrackGain(buffer));
    } catch {
      if (controller.signal.aborted) return;
      recording = null;
    }
    request = undefined;
    play();
  }

  function disconnect(voice) {
    voice.source.disconnect();
    voice.gain.disconnect();
    voices.delete(voice);
  }

  function play() {
    if (!active || context?.state !== 'running' || (current && current.track === track)) return;
    if (track && recording === undefined) {
      if (!request) void loadRecording();
      return;
    }

    try {
      const buffer = recording ?? (fallback ??= renderBackgroundMusic(context));
      const trackGain = trackGains.get(buffer) ?? 1;
      const now = context.currentTime;
      if (!output) {
        output = context.createGain();
        output.gain.value = volume;
        output.connect(context.destination);
      }

      const gain = context.createGain();
      gain.gain.value = current ? 0 : trackGain;
      gain.connect(output);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain);
      const voice = { source, gain, track, offset, startedAt: now };
      source.onended = () => disconnect(voice);
      voices.add(voice);
      source.start(now, offset);

      if (current) {
        const end = now + crossfadeSeconds;
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(trackGain, end);
        const outgoing = current.gain.gain;
        const level = outgoing.value;
        outgoing.cancelScheduledValues(now);
        outgoing.setValueAtTime(level, now);
        outgoing.linearRampToValueAtTime(0, end);
        current.source.stop(end);
      }
      current = voice;
    } catch {
      // Music is optional even when the other cues can play.
    }
  }

  function pause(rewind = false) {
    active = false;
    if (rewind) {
      offset = 0;
    } else if (current && current.track === track) {
      offset = (current.offset + context.currentTime - current.startedAt) % current.source.buffer.duration;
    }
    for (const voice of voices) {
      voice.source.onended = null;
      voice.source.stop();
      disconnect(voice);
    }
    current = undefined;
  }

  return {
    start(audioContext) {
      context = audioContext;
      active = true;
      play();
    },
    select(url) {
      if (url === track) return;
      request?.abort();
      request = undefined;
      track = url;
      recording = track === titleTrack ? titleBuffer : undefined;
      if (current && current.track === track) recording ??= current.source.buffer;
      offset = 0;
      play();
    },
    pause,
    setVolume(value) {
      volume = value;
      output?.gain.setTargetAtTime(value, context.currentTime, 0.01);
    },
    dispose() {
      request?.abort();
      request = undefined;
      pause(true);
      output?.disconnect();
      output = undefined;
      context = undefined;
      fallback = undefined;
      recording = undefined;
      titleBuffer = undefined;
    },
  };
}
