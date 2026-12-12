const bpm = 108;
const sampleRate = 22050;
const beatsPerBar = 4;

// Original eight-bar melody. Each pair is a beat offset and a MIDI note.
const score = [
  { bass: 48, chord: [60, 64, 67], melody: [[0, 76], [0.5, 79], [1.5, 81], [2.5, 84], [3.5, 79]] },
  { bass: 45, chord: [57, 60, 64], melody: [[0, 76], [1, 72], [2.5, 74], [3, 76]] },
  { bass: 41, chord: [57, 60, 65], melody: [[0, 77], [0.5, 81], [1.5, 84], [2, 81], [3.5, 79]] },
  { bass: 43, chord: [59, 62, 67], melody: [[0, 74], [1, 79], [2.5, 83], [3.5, 81]] },
  { bass: 40, chord: [55, 60, 64], melody: [[0, 79], [0.5, 76], [1.5, 72], [2, 76], [3.5, 79]] },
  { bass: 41, chord: [57, 60, 65], melody: [[0, 81], [1, 84], [2, 86], [2.5, 84], [3.5, 81]] },
  { bass: 38, chord: [57, 62, 65], melody: [[0, 77], [1, 81], [2.5, 76], [3.5, 77]] },
  { bass: 43, chord: [59, 62, 67], melody: [[0, 79], [1.5, 74], [2, 71], [3, 74], [3.5, 72]] },
];

export function renderBackgroundMusic(context) {
  const samplesPerBeat = sampleRate * 60 / bpm;
  const length = Math.round(score.length * beatsPerBar * samplesPerBeat);
  const buffer = context.createBuffer(1, length, sampleRate);
  const samples = buffer.getChannelData(0);

  function addNote(beat, note, duration, volume, overtone) {
    const firstSample = Math.round(beat * samplesPerBeat);
    const noteSamples = Math.round(duration * samplesPerBeat);
    const phasePerSample = 2 * Math.PI * 440 * 2 ** ((note - 69) / 12) / sampleRate;

    for (let sample = 0; sample < noteSamples; sample += 1) {
      const progress = sample / noteSamples;
      const attack = Math.min(1, sample / (sampleRate * 0.008));
      const envelope = attack * (1 - progress) ** 3;
      const phase = sample * phasePerSample;
      const tone = Math.sin(phase) + overtone * Math.sin(phase * 2.01) * (1 - progress);
      // Wrap release tails into the next repetition at the loop boundary.
      samples[(firstSample + sample) % length] += tone * envelope * volume;
    }
  }

  for (const [index, bar] of score.entries()) {
    const beat = index * beatsPerBar;
    addNote(beat, bar.bass, 1.7, 0.033, 0.1);
    addNote(beat + 2, bar.bass + 7, 1.5, 0.025, 0.1);
    for (const [offset, note] of bar.chord.entries()) {
      addNote(beat + 0.75 + offset * 0.17, note, 1.5, 0.013, 0.16);
      addNote(beat + 2.75 + offset * 0.17, note, 1.4, 0.012, 0.16);
    }
    for (const [offset, note] of bar.melody) {
      addNote(beat + offset, note, 1.6, 0.047, 0.33);
    }
  }

  return buffer;
}
