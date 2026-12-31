const $ = id => document.getElementById(id);

// phone menu
$('menu').onclick = () => {
  const open = $('nav').classList.toggle('open');
  $('menu').setAttribute('aria-expanded', open);
};
$('nav').onclick = e => {
  if (e.target.closest('a')) { $('nav').classList.remove('open'); $('menu').setAttribute('aria-expanded', false); }
};

// N O V A in braille (dot numbers 1-6)
$('braille').innerHTML = [[1, 3, 4, 5], [1, 3, 5], [1, 2, 3, 6], [1]]
  .map(c => '<i>' + [1, 4, 2, 5, 3, 6].map(d => `<b class="${c.includes(d) ? 'on' : ''}"></b>`).join('') + '</i>').join('');

// ---- bag viewer ----
// For the 360 video: put the frames in images/360/ as 000.webp, 001.webp ... and set FRAMES to how many there are
const FRAMES = 0;
const photos = ['front', 'side', 'strap', 'other'];
const shots = FRAMES
  ? Array.from({length: FRAMES}, (_, i) => `images/360/${String(i).padStart(3, '0')}.webp`)
  : photos.map(n => `images/${n}.webp`);
const names = ['Front', 'Left side', 'Straps and sensor', 'Right side'];
const stage = $('stage');
let at = 0;

stage.innerHTML = shots.map((s, i) => `<img src="${s}" alt="${i ? '' : 'NOVA school bag in navy blue and yellow, with a star logo and raised Braille on the front'}" draggable="false">`).join('');
if (FRAMES) stage.classList.add('film');
stage.setAttribute('aria-valuemax', shots.length);
$('views').innerHTML = names.map(n => `<button type="button">${n}</button>`).join('');

function show(i) {
  at = ((i % shots.length) + shots.length) % shots.length;
  [...stage.children].forEach((im, k) => im.classList.toggle('on', k === at));
  const q = Math.round(at / shots.length * 4) % 4;
  [...$('views').children].forEach((b, k) => b.setAttribute('aria-pressed', k === q));
  stage.setAttribute('aria-valuenow', at + 1);
  stage.setAttribute('aria-valuetext', names[q]);
}
[...$('views').children].forEach((b, k) => b.onclick = () => show(Math.round(k * shots.length / 4)));

let drag = null;
stage.onpointerdown = e => { drag = {x: e.clientX, at}; stage.setPointerCapture(e.pointerId); };
stage.onpointermove = e => {
  if (!drag) return;
  // one full turn is about 1.3 x the width of the picture
  const step = stage.clientWidth * 1.3 / shots.length;
  const n = drag.at + Math.round((e.clientX - drag.x) / step);
  if (n !== at) show(n);
};
stage.onpointerup = stage.onpointercancel = () => { drag = null; };
stage.onkeydown = e => {
  const d = {ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1}[e.key];
  if (d) { e.preventDefault(); show(at + d * Math.max(1, Math.round(shots.length / 24))); }
};
show(0);

// ---- warning demo, same rules as the real device ----
const ranges = [100, 130, 150, 200];
const warn = [
  {text: 'No warning, the way is clear'},
  {text: 'Slow warning', on: 120, off: 700, hz: 1800},
  {text: 'Fast warning', on: 90, off: 160, hz: 2300},
  {text: 'Non-stop warning: stop!', on: 1000, off: 0, hz: 2800}
];
let range = 100, level = 0, audio = null, gain = null, osc = null, soundOn = false, timer = 0;
const X0 = 108, PX = 1.92;   // sensor position and pixels per cm

$('ranges').innerHTML = ranges.map(r => `<button type="button" data-r="${r}">${r === 130 ? '1.30' : r / 100} m</button>`).join('');
$('ranges').onclick = e => { const b = e.target.closest('button'); if (b) { range = +b.dataset.r; draw(); } };
$('gap').oninput = draw;

function draw() {
  const cm = +$('gap').value;
  $('dist').textContent = (cm / 100).toFixed(2) + ' m';
  $('gap').setAttribute('aria-valuetext', (cm / 100).toFixed(2) + ' metres');
  $('wall').setAttribute('transform', `translate(${X0 + cm * PX} 0)`);
  [...$('ranges').children].forEach(b => b.setAttribute('aria-pressed', +b.dataset.r === range));
  const w = range / 3 * PX;
  $('zones').innerHTML = [['#ff6b57', 'Non-stop'], ['#ffa62b', 'Fast'], ['#ffe07a', 'Slow']]
    .map(([c, t], i) => `<rect class="zone" x="${X0 + i * w}" y="196" width="${w}" height="34" fill="${c}"/><text class="zt" x="${X0 + (i + .5) * w}" y="218">${t}</text>`).join('');
  const l = cm >= range ? 0 : cm < range / 3 ? 3 : cm < range * 2 / 3 ? 2 : 1;
  const n = Math.min(4, Math.max(1, Math.round(cm / 45)));
  $('waves').innerHTML = l ? Array.from({length: n}, (_, i) => { const x = X0 + (i + .6) * cm * PX / (n + .4); return `<path class="wave" opacity="${.9 - i * .17}" d="M${x} 74 q10 17 0 34"/>`; }).join('') : '';
  if (l !== level || !timer) { level = l; $('state').textContent = warn[l].text; pulse(true); }
}

function output(on) {
  $('kid').classList.toggle('buzz', on);
  if (gain) {
    if (on) osc.frequency.value = warn[level].hz;
    gain.gain.setTargetAtTime(on && soundOn ? .05 : 0, audio.currentTime, .004);
  }
}
function pulse(on) {
  clearTimeout(timer);
  const w = warn[level];
  if (!level) { output(false); timer = -1; return; }
  output(on);
  timer = w.off ? setTimeout(pulse, on ? w.on : w.off, !on) : -1;
}

$('sound').onclick = () => {
  if (!audio) {
    audio = new (window.AudioContext || window.webkitAudioContext)();
    osc = audio.createOscillator(); gain = audio.createGain();
    osc.type = 'square'; gain.gain.value = 0;
    osc.connect(gain).connect(audio.destination); osc.start();
  }
  audio.resume();
  soundOn = !soundOn;
  $('sound').textContent = soundOn ? 'Turn the sound off' : 'Turn the sound on';
  $('sound').setAttribute('aria-pressed', soundOn);
  pulse(true);
};
// stay quiet when the demo is off the screen
new IntersectionObserver(([e]) => { if (!e.isIntersecting && soundOn) $('sound').click(); }).observe(document.querySelector('.demo'));
draw();

// ---- contact form opens the visitor's own email app ----
$('form').onsubmit = e => {
  e.preventDefault();
  const v = id => $(id).value.trim();
  const body = `${v('msg')}\n\n${v('name')}${v('org') ? '\n' + v('org') : ''}`;
  location.href = `mailto:novaschoolbagpack2@gmail.com?subject=${encodeURIComponent('NOVA: ' + v('about-what'))}&body=${encodeURIComponent(body)}`;
  $('after').textContent = 'Your email app should open now. Press send there. If nothing opens, email us at novaschoolbagpack2@gmail.com.';
};
