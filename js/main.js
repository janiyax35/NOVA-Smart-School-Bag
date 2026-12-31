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

// ---- 3D bag viewer ----
const sides = [['Front', 0], ['Left side', 75], ['Straps and sensor', 180], ['Right side', 285]];
const stage = $('stage'), canvas = $('bag');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TILT = 8;
let yaw = 0, tilt = TILT, moving = 0, drag = null, touched = false, paint = null;

const wrap = n => ((n % 360) + 360) % 360;
const gap = (a, b) => { const d = wrap(a - b); return d > 180 ? d - 360 : d; };

function show() {
  if (paint) paint(yaw, tilt);
  let q = 0;
  sides.forEach((s, k) => { if (Math.abs(gap(s[1], yaw)) < Math.abs(gap(sides[q][1], yaw))) q = k; });
  if (stage.dataset.q !== String(q)) {
    stage.dataset.q = q;
    [...$('views').children].forEach((b, k) => b.setAttribute('aria-pressed', k === q));
    stage.setAttribute('aria-valuetext', sides[q][0]);
  }
  stage.setAttribute('aria-valuenow', Math.round(wrap(yaw)) % 360);
}

function turnTo(y, t, ms) {
  cancelAnimationFrame(moving);
  const y0 = yaw, t0 = tilt, start = performance.now();
  const step = now => {
    const p = calm ? 1 : Math.min(1, Math.max(0, now - start) / ms), e = p < .5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2;
    yaw = y0 + (y - y0) * e;
    tilt = t0 + (t - t0) * e;
    show();
    if (p < 1) moving = requestAnimationFrame(step); else yaw = wrap(yaw);
  };
  moving = requestAnimationFrame(step);
}

// keep turning a little after letting go
function coast(speed) {
  cancelAnimationFrame(moving);
  if (calm) return;
  let last = performance.now();
  const step = now => {
    const dt = Math.min(40, Math.max(0, now - last)); last = now;
    yaw += speed * dt; speed *= Math.exp(-dt / 300);
    show();
    if (Math.abs(speed) > .008) moving = requestAnimationFrame(step);
  };
  moving = requestAnimationFrame(step);
}

const setTilt = t => { tilt = Math.max(-15, Math.min(55, t)); };

$('views').innerHTML = sides.map(s => `<button type="button">${s[0]}</button>`).join('');
[...$('views').children].forEach((b, k) => b.onclick = () => {
  touched = true;
  const d = gap(sides[k][1], yaw);
  turnTo(yaw + d, TILT, 350 + Math.abs(d) * 5);
});

stage.onpointerdown = e => {
  touched = true;
  cancelAnimationFrame(moving);
  drag = {x: e.clientX, y: e.clientY, yaw, tilt, px: e.clientX, pt: e.timeStamp, v: 0};
  stage.setPointerCapture(e.pointerId);
};
stage.onpointermove = e => {
  if (!drag) return;
  const k = 230 / stage.clientWidth, dt = e.timeStamp - drag.pt;
  yaw = drag.yaw + (e.clientX - drag.x) * k;
  setTilt(drag.tilt + (e.clientY - drag.y) * k * .6);
  if (dt > 0) { drag.v = drag.v * .6 + (e.clientX - drag.px) * k / dt * .4; drag.px = e.clientX; drag.pt = e.timeStamp; }
  show();
};
stage.onpointerup = e => { if (drag) { const v = e.timeStamp - drag.pt < 80 ? drag.v : 0; drag = null; coast(v); } };
stage.onpointercancel = () => { drag = null; };
stage.onkeydown = e => {
  const y = {ArrowRight: 15, ArrowLeft: -15}[e.key] || 0, t = {ArrowUp: -8, ArrowDown: 8}[e.key] || 0;
  if (!y && !t) return;
  e.preventDefault();
  touched = true;
  cancelAnimationFrame(moving);
  yaw = wrap(yaw + y); setTilt(tilt + t);
  show();
};

show();
loadBag3D(canvas).then(draw => {
  paint = draw;
  new ResizeObserver(() => {
    const k = Math.min(2, Math.max(1.5, devicePixelRatio || 1));
    canvas.width = Math.round(stage.clientWidth * k);
    canvas.height = Math.round(stage.clientHeight * k);
    show();
    stage.classList.add('ready');
  }).observe(stage);
  // one slow turn to show that it moves
  if (!touched && !calm && scrollY < 300) turnTo(360, TILT, 6000);
}).catch(() => {
  // old browser: keep the still picture
  $('views').hidden = true;
  $('hint').hidden = true;
});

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
