// node tools/road-score.mjs — the two tunes Hugo hums, and the local accordion station.
// Dry, mono takes. The car speaker and the weak signal are applied in the game.
import { execFileSync } from 'node:child_process';
const hz = 44100,
  tau = Math.PI * 2;
const freq = (key) => 440 * 2 ** ((key - 69) / 12);
const riff = [52, 52, 52, 53, 52, 52, 53, 55];
const dance = [69, 72, 76, 81, 79, 76, 74, 72, 71, 69, null, 64, 68, 71, 74, 77, 76, 74, 72, 71, 68, 69, null, null];
// Sample the sustained vowels of Hugo's dry take. Keep their breath, small
// changes in pitch and articulation while following the two original melodies.
const raw = execFileSync(
  'ffmpeg',
  ['-v', 'error', '-i', 'art/audio/raw/vo_fm_hum.mp3', '-ac', '1', '-ar', String(hz), '-f', 'f32le', '-'],
  { maxBuffer: 4 << 20 },
);
const take = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
const vowels = [
  [0.155, 119],
  [0.389, 120],
  [1.895, 129],
  [2.25, 128],
  [3.47, 152],
  [4.92, 115],
].map(([at, pitch]) => {
  const from = Math.round(at * hz);
  const clip = take.subarray(from, from + Math.round(0.526 * hz));
  let peak = 0;
  for (const sample of clip) peak = Math.max(peak, Math.abs(sample));
  if (peak < 0.01 || clip.length < 0.5 * hz) throw Error('Check the cut points of vo_fm_hum');
  return { clip, pitch, peak };
});

function record(name, length, perform) {
  let index = 0;
  const pcm = new Float32Array(Math.round(hz * length));
  function note(key, at, duration, level, hum = false) {
    if (key === null) return;
    if (hum) {
      const { clip, pitch, peak } = vowels[duration > 0.36 || key >= 53 ? 4 : [0, 2, 1, 3, 5, 2][index++ % 6]];
      const rate = freq(key) / pitch;
      let pos = 0;
      const start = Math.round(hz * at);
      for (let i = 0; i < duration * hz && i + start < pcm.length; i++) {
        const t = i / hz;
        const k = Math.floor(pos),
          f = pos - k;
        if (k + 1 >= clip.length) throw Error('Hum sample too short');
        const envelope = Math.min(1, t / 0.024, (duration - t) / 0.048);
        pcm[start + i] += (level * envelope * ((1 - f) * clip[k] + f * clip[k + 1])) / peak;
        pos += rate * (1 - 0.042 * Math.exp(-t * 51));
      }
      return;
    }
    let phase = 0;
    const start = Math.round(at * hz);
    for (let i = 0; i < duration * hz && start + i < pcm.length; i++) {
      const t = i / hz,
        s = at + t;
      const envelope = Math.min(1, t / 0.019, (duration - t) / 0.043);
      const flutter = Math.sin(s * tau * 5.2);
      const bend = 0.001 * flutter;
      phase += (tau * freq(key) * (1 + bend)) / hz;
      const tone =
        0.5 * (Math.sin(phase) + Math.sin(phase * 1.008)) +
        0.36 * Math.sin(phase * 2) +
        0.24 * Math.sin(phase * 3) +
        0.14 * Math.sin(phase * 4) +
        0.09 * Math.sin(phase * 6);
      pcm[start + i] += level * envelope * tone * (0.94 + 0.06 * flutter);
    }
  }
  perform(note);
  execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-y',
      '-f',
      'f32le',
      '-ar',
      String(hz),
      '-ac',
      '1',
      '-i',
      '-',
      '-af',
      'lowpass=f=4200,aecho=0.85:0.91:48|93:0.11|0.05',
      '-b:a',
      '96k',
      'src/assets/road-' + name + '.mp3',
    ],
    { input: pcm },
  );
}
record('hum', 5.45, (note) => {
  for (let i = 0; i < 24; i++)
    note(
      riff[i % 8],
      0.1 + i * 0.208 + 0.012 * Math.sin(i * 1.4),
      i === 23 ? 0.36 : i % 4 === 0 ? 0.194 : 0.163,
      i % 4 === 0 ? 0.51 : 0.44,
      true,
    );
});
record('whim', 3.65, (note) =>
  dance.slice(0, 10).forEach((key, i) => note(key - 24, 0.12 + 0.333 * i, 0.316, 0.45, true)),
);
record('musette', 16, (note) => {
  const am = [45, 60, 64, 69],
    e = [40, 59, 62, 68],
    d = [38, 57, 62, 65];
  for (let bar = 0; bar < 16; bar++) {
    const [bass, ...chord] = [am, am, d, am, e, e, e, am][bar % 8];
    note(bass, bar, 0.28, 0.27);
    for (const n of chord) for (const t of [0.34, 0.67]) note(n, bar + t, 0.165, 0.075);
    for (let beat = 0; beat < 3; beat++) {
      const n = dance[(bar % 8) * 3 + beat];
      if (n === null) continue;
      const t = bar + beat / 3;
      note(n, t, dance[((bar % 8) * 3 + beat + 1) % 24] === null ? 0.59 : 0.313, 0.23);
      if (bar >= 8) note(n - 12, t, 0.28, 0.095);
    }
  }
});
