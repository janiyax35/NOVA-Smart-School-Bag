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

// ---- 360 bag viewer ----
// 96 pictures of the bag, one full turn. 0 = front, 24 = left side, 48 = straps, 72 = right side
const FRAMES = 96;
const names = ['Front', 'Left side', 'Straps and sensor', 'Right side'];
const stage = $('stage'), ctx = $('bag').getContext('2d');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const pics = [];
let at = 0, shown = -1, moving = 0, drag = null, touched = false;

const wrap = n => ((n % FRAMES) + FRAMES) % FRAMES;

function load(i) {
  if (pics[i]) return pics[i].wait;
  const im = new Image();
  pics[i] = im;
  im.src = `images/360/${String(i).padStart(3, '0')}.webp`;
  im.wait = im.decode().then(() => { im.ok = true; draw360(); }).catch(() => {});
  return im.wait;
}

function draw360() {
  const want = wrap(Math.round(at));
  // use the closest picture that has already loaded
  let i = -1;
  for (let d = 0; d <= FRAMES / 2 && i < 0; d++) {
    if (pics[wrap(want + d)]?.ok) i = wrap(want + d);
    else if (pics[wrap(want - d)]?.ok) i = wrap(want - d);
  }
  if (i >= 0 && i !== shown) {
    shown = i;
    ctx.clearRect(0, 0, 640, 800);
    ctx.drawImage(pics[i], 0, 0);
    stage.classList.add('ready');
  }
  const q = Math.round(want / FRAMES * 4) % 4;
  if (stage.dataset.q !== String(q)) {
    stage.dataset.q = q;
    [...$('views').children].forEach((b, k) => b.setAttribute('aria-pressed', k === q));
    stage.setAttribute('aria-valuetext', names[q]);
  }
  stage.setAttribute('aria-valuenow', want + 1);
}

function turnTo(target, ms) {
  cancelAnimationFrame(moving);
  const from = at, t0 = performance.now();
  if (calm) { at = wrap(target); draw360(); return; }
  const step = t => {
    const p = Math.min(1, (t - t0) / ms), e = p < .5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2;
    at = from + (target - from) * e;
    draw360();
    if (p < 1) moving = requestAnimationFrame(step); else at = wrap(at);
  };
  moving = requestAnimationFrame(step);
}

function coast(speed) {
  cancelAnimationFrame(moving);
  if (calm) return;
  let last = performance.now();
  const step = t => {
    const dt = Math.min(40, t - last); last = t;
    at += speed * dt; speed *= Math.exp(-dt / 260);
    draw360();
    if (Math.abs(speed) > .003) moving = requestAnimationFrame(step);
  };
  moving = requestAnimationFrame(step);
}

$('views').innerHTML = names.map(n => `<button type="button">${n}</button>`).join('');
[...$('views').children].forEach((b, k) => b.onclick = () => {
  touched = true;
  // go the short way round
  let d = wrap(k * FRAMES / 4 - at);
  if (d > FRAMES / 2) d -= FRAMES;
  turnTo(at + d, 300 + Math.abs(d) * 18);
});

stage.onpointerdown = e => {
  touched = true;
  cancelAnimationFrame(moving);
  drag = {x: e.clientX, at, px: e.clientX, pt: e.timeStamp, v: 0};
  stage.setPointerCapture(e.pointerId);
};
stage.onpointermove = e => {
  if (!drag) return;
  const k = FRAMES / (stage.clientWidth * 1.3), dt = e.timeStamp - drag.pt;
  at = drag.at + (e.clientX - drag.x) * k;
  if (dt > 0) { drag.v = drag.v * .6 + (e.clientX - drag.px) * k / dt * .4; drag.px = e.clientX; drag.pt = e.timeStamp; }
  draw360();
};
stage.onpointerup = e => { if (drag) { const v = e.timeStamp - drag.pt < 80 ? drag.v : 0; drag = null; coast(v); } };
stage.onpointercancel = () => { drag = null; };
stage.onkeydown = e => {
  const d = {ArrowRight: 4, ArrowUp: 4, ArrowLeft: -4, ArrowDown: -4}[e.key];
  if (d) { e.preventDefault(); touched = true; cancelAnimationFrame(moving); at = wrap(Math.round(at) + d); draw360(); }
};

// front first, then every 8th picture, then the ones between
(async () => {
  draw360();
  await load(0);
  for (const gap of [8, 4, 2, 1]) {
    const group = [];
    for (let i = 0; i < FRAMES; i += gap) group.push(load(i));
    await Promise.all(group);
  }
  // one slow turn to show that it moves
  if (!touched && !calm && scrollY < 300) turnTo(FRAMES, 5000);
})();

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
