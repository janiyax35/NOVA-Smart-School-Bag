// ---- warning demo, same rules as the real device ----
// Two short scenes: a child walks to a door, or waits by the road while a vehicle comes closer.
const ranges = [100, 150, 200];
const warn = [
  {text: 'No warning, the way is clear'},
  {text: 'Slow warning', on: 120, off: 700, hz: 1800},
  {text: 'Fast warning', on: 90, off: 160, hz: 2300},
  {text: 'Non-stop warning: stop!', on: 1000, off: 0, hz: 2800}
];
const scenes = {
  door: {thing: 'door', speed: 58, move: 'child'},
  road: {thing: 'vehicle', speed: 85, move: 'vehicle'}
};
const PX = 1.9, FLOOR = 446, FAR = 290;     // pixels per cm, line the feet walk on, start distance
const DOOR_X = 838, WAIT_X = 270;           // where the door is, where the child waits
const FAR_LEG = '#a8714b', SKIN = '#c98a5e';

let scene = 'door', range = 100, dist = FAR, childX = DOOR_X - FAR * PX, thingX = DOOR_X;
let steps = 0, phase = 'go', wait = 0, speed = 0, clock = 0, last = 0, frame = 0;
let playing = false, wanted = !calm, seen = false;
let level = -1, audio = null, gain = null, osc = null, soundOn = false, timer = 0;

$('ranges').innerHTML = ranges.map(r => `<button type="button" data-r="${r}">${r / 100} m</button>`).join('');
$('ranges').onclick = e => { const b = e.target.closest('button'); if (b) { range = +b.dataset.r; if (phase !== 'go') restart(); draw(); } };

const f = n => n.toFixed(1);
const levelAt = cm => cm >= range ? 0 : cm < range / 3 ? 3 : cm < range * 2 / 3 ? 2 : 1;

// where the knee or elbow goes between two points
function bend(ax, ay, bx, by, one, two, side) {
  const dx = bx - ax, dy = by - ay, l = Math.min(Math.hypot(dx, dy), one + two - .1);
  const a = Math.acos((one * one + l * l - two * two) / (2 * one * l)) * side, c = Math.atan2(dy, dx) + a;
  return [ax + Math.cos(c) * one, ay + Math.sin(c) * one];
}

// one leg: the foot stays on the floor while the body moves over it, then swings forward
function leg(p, hipY, skin, cloth, size) {
  p = ((p % 1) + 1) % 1;
  let x, y = -12, tip = 0;
  if (p < .5) x = 38 - 152 * p;
  else { const s = (p - .5) * 2; x = -38 + 76 * (s * s * (3 - 2 * s)); y -= Math.sin(s * Math.PI) * 20; tip = Math.sin(s * Math.PI * 2) * 22; }
  x = x * size - 16;
  const [kx, ky] = bend(-16, hipY, x, y, 58, 56, -1), mx = -16 + (kx + 16) * .8, my = hipY + (ky - hipY) * .8;
  return `<path d="M-16 ${f(hipY)}L${f(kx)} ${f(ky)}L${f(x)} ${f(y)}" stroke="${skin}" stroke-width="15"/>` +
    `<path d="M${f(kx + (x - kx) * .62)} ${f(ky + (y - ky) * .62)}L${f(x)} ${f(y)}" stroke="#fff" stroke-width="15"/>` +
    `<path d="M-16 ${f(hipY)}L${f(mx)} ${f(my)}" stroke="${cloth}" stroke-width="27"/>` +
    `<path transform="translate(${f(x)} ${f(y)}) rotate(${f(tip)})" d="M-10 -4h16q16 3 18 15h-34z" fill="#14161f" stroke="none"/>`;
}

function drawChild() {
  const p = steps / 152, still = 1 - Math.min(1, speed / 25), size = 1 - still * .8;
  const bob = Math.cos(p * Math.PI * 4) * 2.5 * (1 - still) + Math.sin(clock * 2) * .8, hip = -114 - 8 * still - bob * .6;
  const swing = Math.sin(p * Math.PI * 2) * 22 * (1 - still);
  $('legs').innerHTML = leg(p + .5, hip, FAR_LEG, '#081a48', size) + leg(p, hip, SKIN, '#12307e', size);
  for (const part of ['top', 'front']) $(part).setAttribute('transform', `translate(0 ${f(-bob)})`);

  const [ex, ey] = bend(-22, -180, -20 - swing, -112, 38, 36, 1);
  $('farArm').setAttribute('d', `M-22 -180L${f(ex)} ${f(ey)}L${f(-20 - swing)} -112`);

  // the cane slides up through the hand when something is close
  const room = (thingX - childX) - 6, rest = scene === 'door' ? 134 + Math.sin(p * Math.PI * 2) * 9 : 74;
  const tx = Math.min(rest, room), hx = Math.min(36, room - 10), hy = -106, l = Math.hypot(hx - tx, hy);
  const cx = tx + (hx - tx) / l * 176, cy = hy / l * 176, rx = tx + (hx - tx) / l * 34, ry = hy / l * 34;
  const line = `M${f(cx)} ${f(cy)}L${f(tx)} 0`;
  $('cane').setAttribute('d', line);
  $('caneTop').setAttribute('d', line);
  $('caneTip').setAttribute('d', `M${f(rx)} ${f(ry)}L${f(tx)} 0`);
  const [ax, ay] = bend(-14, -180, hx, hy, 40, 42, 1);
  $('nearArm').setAttribute('d', `M-14 -180L${f(ax)} ${f(ay)}L${f(hx)} ${hy}`);
  $('sleeve').setAttribute('d', `M-14 -180L${f(-14 + (ax + 14) * .72)} ${f(-180 + (ay + 180) * .72)}`);
}

function drawWaves() {
  // sound goes out in blue and comes back in orange
  const from = childX + 16, end = Math.min(thingX, from + range * PX * 1.1), len = end - from, y = FLOOR - 160;
  const back = thingX <= from + range * PX;
  let s = '';
  for (let i = 0; i < 3 && len > 14; i++) {
    const t = (clock * .75 + i / 3) % 1, home = t > .5;
    if (home && !back) continue;
    const go = home ? 2 - t * 2 : t * 2, r = 12 + go * 22, x = from + len * go, fade = back ? .95 : 1 - go;
    s += `<path d="M${f(x)} ${f(y - r)}q${home ? -r * .7 : r * .7} ${f(r)} 0 ${f(r * 2)}" stroke="${home ? '#f07a00' : '#1446c8'}" opacity="${f(fade)}"/>`;
  }
  $('waves').innerHTML = s;
}

function drawZones() {
  const k = .6, a = FLOOR - 20, b = FLOOR + 22, w = range / 3 * PX, end = thingX - 3;
  $('zones').innerHTML = ['#ff6b57', '#ffa62b', '#ffe07a'].map((c, i) => {
    const x0 = Math.min(end, childX + i * w), x1 = Math.min(end, childX + (i + 1) * w);
    return x1 - x0 < 1 ? '' : `<path fill="${c}" d="M${f(x0 + (a - FLOOR) * k)} ${a}H${f(x1 + (a - FLOOR) * k)}L${f(x1 + (b - FLOOR) * k)} ${b}H${f(x0 + (b - FLOOR) * k)}z"/>`;
  }).join('');
}

function draw() {
  const cm = Math.round(dist), l = levelAt(dist);
  $('dist').textContent = (cm / 100).toFixed(2) + ' m';
  if (document.activeElement !== $('gap') || playing) $('gap').value = cm;
  $('gap').setAttribute('aria-valuetext', (cm / 100).toFixed(2) + ' metres');
  [...$('ranges').children].forEach(b => b.setAttribute('aria-pressed', +b.dataset.r === range));
  $('kid').setAttribute('transform', `translate(${f(childX)} ${FLOOR})`);
  if (scene === 'road') {
    $('tuk').setAttribute('transform', `translate(${f(thingX)} ${FLOOR + (phase === 'go' ? Math.sin(clock * 22) * .7 : 0)})`);
    const turn = -(FAR * PX + WAIT_X - thingX) / 40 * 180 / Math.PI;
    document.querySelectorAll('.spin-wheel').forEach(w => w.setAttribute('transform', `rotate(${f(turn)})`));
  }
  drawChild(); drawWaves(); drawZones();
  if (l !== level) {
    level = l;
    $('state').textContent = warn[l].text;
    [...$('key').children].forEach((li, i) => li.classList.toggle('now', i + 1 === l));
    pulse(true);
  }
}

// ---- movement ----
function place() {
  if (scenes[scene].move === 'child') { thingX = DOOR_X; childX = DOOR_X - dist * PX; }
  else { childX = WAIT_X; thingX = WAIT_X + dist * PX; }
}
function restart() { dist = FAR; phase = 'go'; wait = 0; speed = 0; steps = 0; $('actors').style.opacity = 1; place(); }

function tick(now) {
  const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now; clock += dt;
  const s = scenes[scene], child = s.move === 'child', stop = range * .28;
  if (phase === 'go') {
    const l = levelAt(dist), goal = s.speed * [1, .65, .45, .25][l], old = dist;
    speed += (goal - speed) * Math.min(1, dt * 5);
    dist = Math.max(stop, dist - speed * dt);
    if (child) steps += (old - dist) * PX;
    place();
    if (dist <= stop) { phase = 'stop'; wait = 1.5; }
    if (!child) { const v = speed; speed = 0; draw(); speed = v; frame = requestAnimationFrame(tick); return; }
  } else if (phase === 'stop') {
    speed += (0 - speed) * Math.min(1, dt * 12);
    if ((wait -= dt) <= 0) { phase = 'back'; wait = 45; speed = 0; }
  } else if (phase === 'back') {
    // the child takes a step back, away from the danger
    speed += (34 - speed) * Math.min(1, dt * 5);
    const m = Math.min(wait, speed * dt); wait -= m; dist += m; childX -= m * PX; steps -= m * PX;
    if (wait <= 0) { phase = 'rest'; wait = 1.6; }
  } else {
    speed += (0 - speed) * Math.min(1, dt * 12);
    wait -= dt;
    if (wait < .45) $('actors').style.opacity = 0;
    if (wait <= 0) restart();
  }
  draw();
  frame = requestAnimationFrame(tick);
}

function run() {
  const on = wanted && seen;
  $('play').textContent = wanted ? 'Pause' : 'Play';
  // screen readers hear the state only when the visitor moves the slider
  $('state').setAttribute('aria-live', wanted ? 'off' : 'polite');
  if (on === playing) return;
  playing = on;
  cancelAnimationFrame(frame);
  if (on) { last = performance.now(); frame = requestAnimationFrame(tick); }
}
$('play').onclick = () => { wanted = !wanted; run(); };
$('gap').oninput = () => {
  wanted = false; run();
  const old = dist;
  dist = +$('gap').value; phase = 'go'; $('actors').style.opacity = 1; clock += .05;
  if (scenes[scene].move === 'child') { steps += (old - dist) * PX; speed = 25; } else speed = 0;
  place(); draw();
};
$('pick').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  scene = b.dataset.s;
  [...$('pick').children].forEach(x => x.setAttribute('aria-pressed', x === b));
  $('scene').setAttribute('class', scene);
  $('gapName').textContent = `Distance to the ${scenes[scene].thing}`;
  if (!calm) wanted = true;
  restart();
  if (!wanted) { dist = 80; place(); }
  draw(); run();
};

// ---- vibration and sound ----
function output(on) {
  $('unit').classList.toggle('buzz', on);
  $('beep').classList.toggle('on', on);
  if (gain) {
    if (on) osc.frequency.value = warn[level].hz;
    gain.gain.setTargetAtTime(on && soundOn ? .05 : 0, audio.currentTime, .004);
  }
}
function pulse(on) {
  clearTimeout(timer);
  const w = warn[level];
  if (!level || !seen) { output(false); return; }
  output(on);
  if (w.off) timer = setTimeout(pulse, on ? w.on : w.off, !on);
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

// closer view on phones
const small = matchMedia('(max-width: 620px)');
const frameIt = () => $('scene').setAttribute('viewBox', small.matches ? '130 20 770 460' : '0 0 1000 480');
small.addEventListener('change', frameIt);
frameIt();

// rest, and stay quiet, when the demo is off the screen
new IntersectionObserver(([e]) => {
  seen = e.isIntersecting;
  if (!seen && soundOn) $('sound').click();
  run(); pulse(true);
}, {threshold: .15}).observe($('scene'));
if (calm) dist = 80;
place(); draw(); run();
