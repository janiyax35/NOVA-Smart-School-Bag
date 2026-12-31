// ---- the same sounds as the real device ----
// each sound is a list of [tone in Hz, on ms, off ms]
const times = (n, ...beep) => Array(n).fill(beep);
const sounds = {
  start: [[1500, 110, 0], [2000, 110, 0], [2600, 110, 0]],
  s1: times(1, 2000, 120, 150), s2: times(2, 2000, 120, 150), s3: times(3, 2000, 120, 150),
  l1: times(1, 1200, 350, 200), l2: times(2, 1200, 350, 200), l3: times(3, 1200, 350, 200),
  slow: times(4, 1800, 120, 700), fast: times(12, 2300, 90, 160), stop: times(1, 2800, 2500, 0),
  low: times(3, 600, 150, 120), empty: times(5, 600, 150, 120)
};
let audio = null, osc = null, playing = null, timer = 0;

function label(b, text) { b.firstChild.data = text + ' '; b.classList.toggle('on', text === 'Stop'); }

function stopSound() {
  clearTimeout(timer);
  if (osc) { osc.stop(); osc.disconnect(); osc = null; }
  if (!playing) return;
  label(playing, 'Play');
  if (navigator.vibrate) navigator.vibrate(0);
  playing = null;
}

function playSound(b) {
  audio = audio || new (window.AudioContext || window.webkitAudioContext)();
  audio.resume();
  const gain = audio.createGain(), beeps = sounds[b.dataset.sound];
  osc = audio.createOscillator();
  osc.type = 'square'; gain.gain.value = 0;
  osc.connect(gain).connect(audio.destination);
  let t = audio.currentTime + .05;
  const from = t;
  for (const [hz, on, off] of beeps) {
    osc.frequency.setValueAtTime(hz, t);
    gain.gain.setValueAtTime(.06, t);
    t += on / 1000;
    gain.gain.setValueAtTime(0, t);
    t += off / 1000;
  }
  osc.start();
  playing = b; label(b, 'Stop');
  // phones that can vibrate do it too, but the battery beeps never vibrate
  if (navigator.vibrate && !['low', 'empty'].includes(b.dataset.sound)) navigator.vibrate(beeps.flatMap(s => [s[1], s[2]]));
  timer = setTimeout(stopSound, (t - from) * 1000 + 150);
}

document.querySelectorAll('.play').forEach(b => b.onclick = () => {
  const again = playing === b;
  stopSound();
  if (!again) playSound(b);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) stopSound(); });

// open every answer on paper, then close them again
let shut = [];
window.addEventListener('beforeprint', () => { shut = [...document.querySelectorAll('details:not([open])')]; shut.forEach(d => d.open = true); });
window.addEventListener('afterprint', () => shut.forEach(d => d.open = false));
$('print').onclick = () => window.print();
