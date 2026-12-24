// Musik latar buatan sendiri: petikan pelan ala koto di atas nada panjang yang lembut.
// Dirender sekali ke satu buffer, lalu diputar berulang. Tidak ada file audio.

const RATE = 24000;
const LOOP_SEC = 64;
const TAIL_SEC = 10; // gema di akhir, dilipat ke awal agar sambungannya halus
const VOLUME = 0.5;

// Tangga nada yo (D E G A B). [detik mulai, nomor MIDI]
const PLUCKS = [
  [0, 74], [2, 76], [3, 79], [6, 81], [9, 79], [11, 76],
  [16, 71], [18, 74], [19, 76], [22, 79], [26, 76], [28, 74],
  [32, 81], [34, 83], [35, 81], [38, 79], [41, 76], [44, 79],
  [48, 74], [50, 71], [51, 69], [54, 71], [57, 74], [60, 69],
];
// Satu akor tiap 16 detik.
const CHORDS = [[50, 57, 64], [52, 59, 67], [55, 62, 71], [57, 62, 64]];

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

function pluck(ctx, out, start, midi) {
  for (const [ratio, level, decay] of [[1, 0.2, 3.5], [2, 0.05, 1.6], [3, 0.02, 0.7]]) {
    const tone = ctx.createOscillator();
    const volume = ctx.createGain();
    tone.frequency.value = hz(midi) * ratio;
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(level, start + 0.012);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + decay);
    tone.connect(volume).connect(out);
    tone.start(start);
    tone.stop(start + decay);
  }
}

function pad(ctx, out, start, midi) {
  const length = 21; // lebih panjang dari 16 detik agar akor saling bertumpuk
  const volume = ctx.createGain();
  volume.gain.setValueAtTime(0, start);
  volume.gain.linearRampToValueAtTime(0.045, start + 6);
  volume.gain.setValueAtTime(0.045, start + 14);
  volume.gain.linearRampToValueAtTime(0, start + length);
  volume.connect(out);
  for (const detune of [-4, 4]) {
    const tone = ctx.createOscillator();
    tone.type = 'triangle';
    tone.frequency.value = hz(midi);
    tone.detune.value = detune;
    tone.connect(volume);
    tone.start(start);
    tone.stop(start + length);
  }
}

export async function renderLoop() {
  const ctx = new OfflineAudioContext(2, (LOOP_SEC + TAIL_SEC) * RATE, RATE);
  const soft = ctx.createBiquadFilter();
  soft.type = 'lowpass';
  soft.frequency.value = 1800;
  soft.connect(ctx.destination);

  // Gema kiri dan kanan bergantian.
  const left = ctx.createDelay(1);
  const right = ctx.createDelay(1);
  const feedback = ctx.createGain();
  const merger = ctx.createChannelMerger(2);
  left.delayTime.value = 0.43;
  right.delayTime.value = 0.43;
  feedback.gain.value = 0.35;
  left.connect(right).connect(feedback).connect(left);
  left.connect(merger, 0, 0);
  right.connect(merger, 0, 1);
  const wet = ctx.createGain();
  wet.gain.value = 0.4;
  merger.connect(wet).connect(soft);

  const plucks = ctx.createGain();
  plucks.connect(soft);
  plucks.connect(left);
  for (const [start, midi] of PLUCKS) pluck(ctx, plucks, start, midi);
  CHORDS.forEach((chord, i) => {
    for (const midi of chord) pad(ctx, soft, i * 16, midi);
  });

  const full = await ctx.startRendering();
  const loop = new AudioBuffer({ numberOfChannels: 2, length: LOOP_SEC * RATE, sampleRate: RATE });
  for (let c = 0; c < 2; c++) {
    const from = full.getChannelData(c);
    const to = loop.getChannelData(c);
    to.set(from.subarray(0, to.length));
    for (let i = to.length; i < from.length; i++) to[i - to.length] += from[i];
  }
  return loop;
}

export function createMusic() {
  let loop = null; // janji berisi buffer
  let wanted = false;
  let playing = null;

  return {
    async play(ctx) {
      if (wanted) return;
      wanted = true;
      try {
        loop ??= renderLoop();
        const buffer = await loop;
        if (!wanted || playing) return;
        const source = ctx.createBufferSource();
        const volume = ctx.createGain();
        source.buffer = buffer;
        source.loop = true;
        volume.gain.setValueAtTime(0, ctx.currentTime);
        volume.gain.linearRampToValueAtTime(VOLUME, ctx.currentTime + 3);
        source.connect(volume).connect(ctx.destination);
        source.start();
        playing = { ctx, source, volume };
      } catch {
        // Tanpa musik, ronde tetap berjalan.
      }
    },
    stop() {
      wanted = false;
      if (!playing) return;
      const { ctx, source, volume } = playing;
      playing = null;
      volume.gain.cancelScheduledValues(ctx.currentTime);
      volume.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
      source.stop(ctx.currentTime + 1.5);
    },
  };
}
