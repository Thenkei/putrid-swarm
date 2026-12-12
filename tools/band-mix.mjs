// node tools/band-mix.mjs — rebuild the three looping rehearsal tracks and both
// intros from the game's guitar take. Keep the chart and its 130 ms pickup intact.
import { execFileSync } from 'node:child_process';
const hz = 44100;
const samples = seconds => Math.round(seconds * hz);
function read(file, seconds, channels = 1) {
  const bytes = execFileSync('ffmpeg', ['-loglevel','error','-i','public/assets/audio/' + file + '.mp3',
    '-t', String(seconds), '-ar', String(hz), '-ac',String(channels),'-f','f32le','-'], { maxBuffer: 32e6 });
  return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
}
function encode(id, pcm, channels = 1) {
  execFileSync('ffmpeg', ['-loglevel','error','-y','-f','f32le','-ar', String(hz), '-ac',String(channels),'-i','-',
    '-b:a','128k','src/assets/band-' + id + '.mp3'], { input: pcm });
}
const chord = read('chord', 2);
const [guitar, bass, drums] = Array.from({length:3}, () => new Float32Array(samples(6.4)));
let seed = 41;
function noise() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2147483648 - 1;
}
const tau = Math.PI * 2;
for (let step = 0; step < 32; step++) {
  const rate = 2 ** ([0,0,0,1,0,0,1,step === 31 ? 7 : 3][step % 8] / 12);
  for (let n = 0; n < samples(.2); n++) {
    const t = n / hz, i = samples(step * .2) + n;
    const edge = Math.min(1, n / 50, (.2 - t) * 90);
    const accent = step % 4 === 0;
    guitar[i] = edge * (chord[Math.floor(n * rate)] ?? 0) * (accent ? .9 : .53);
    bass[i] = .19 * edge * Math.exp(-4*t) * Math.tanh(1.7 * Math.sin(tau * 82.4 * rate * t));
    const kick = accent || step % 8 === 5;
    const snare = step % 4 === 2;
    const hit = kick ? .51 * Math.sin(tau * (49*t + 1.9*(1-Math.exp(-60*t)))) * Math.exp(-19*t) : 0;
    drums[i] = edge * (hit + noise() * ((snare ? .42 : 0) * Math.exp(-23*t) + .16 * Math.exp(-80*t)));
  }
}
encode('guitar', guitar);
encode('bass', bass);
encode('kit', drums);
for (const live of [false,true]) {
  const song = read('mus_finale', 80, 2);
  const pickup = samples(.13);
  for (let i=0; i<pickup+samples(9.6); i++) {
    const n = Math.max(0,i-pickup), j = n % guitar.length;
    const drum = !live || n < samples(3.2) ? 0 : n < samples(4.8) ? .45 : 1;
    const intro = i < pickup ? 0 : guitar[j] + drums[j]*drum + bass[j]*(n < samples(6.4) ? 0 : .7);
    const blend = Math.max(0, 1 - (pickup + samples(9.6) - i)/samples(.42));
    for (const k of [2*i, 2*i+1]) song[k] = (1-blend)*.78*Math.tanh(intro) + blend*song[k];
  }
  encode(live ? 'duo' : 'solo', song, 2);
}
