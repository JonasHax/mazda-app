// Plays the part of the car, the knob and the phone. None of this goes in the car.
const $ = (id) => document.getElementById(id);
const frame = $('app');
const RATES = [1, 2, 5, 10, 20];
const START = [12.56794, 55.67594];           // Copenhagen City Hall Square

let car, clock = Date.now(), driving = true, route = null, along = 0, speed = 0, lost = null, fuel = 31, position = START, heading = 322;

// ---- knob ----
const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'press', Escape: 'back', Backspace: 'back', h: 'home', n: 'nav', m: 'music', '+': 'cw', '-': 'ccw' };
function onKey(e) {
  if (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Enter' && e.target.tagName === 'BUTTON') return;
  if (car.App.page() === 'search' && (e.key.length === 1 || e.key === 'Backspace')) {     // type with the PC keyboard
    e.preventDefault();
    return car.App.type(e.key === 'Backspace' ? 'del' : e.key.toLowerCase());
  }
  const name = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (name) { e.preventDefault(); car.App.input(name); }
}
let wheel = 0;
function onWheel(e) {
  e.preventDefault();
  wheel += e.deltaY;
  if (Math.abs(wheel) >= 60) { car.App.input(wheel > 0 ? 'cw' : 'ccw'); wheel = 0; }
}
document.querySelectorAll('[data-in]').forEach((b) => b.addEventListener('click', () => { car.App.input(b.dataset.in); b.blur(); }));
document.addEventListener('keydown', onKey);
$('commander').addEventListener('wheel', onWheel, { passive: false });

// ---- phone ----
$('search').addEventListener('submit', async (e) => {
  e.preventDefault();
  const box = $('results');
  box.textContent = 'Searching';
  try {
    const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=4&countrycodes=dk,se,de&accept-language=da&q=' + encodeURIComponent($('q').value);
    const found = await (await fetch(url)).json();
    box.textContent = found.length ? '' : 'Nothing found. Try adding the town.';
    found.forEach((f) => {
      const b = document.createElement('button');
      const parts = f.display_name.split(', ');
      const name = f.name || parts.slice(0, 2).join(' ');
      b.textContent = f.display_name;
      b.addEventListener('click', () => { car.App.receive({ name, lat: +f.lat, lon: +f.lon }); box.textContent = 'Sent to the car.'; });
      box.append(b);
    });
  } catch { box.textContent = 'Search failed. Check your internet connection.'; }
});

// ---- drive ----
$('drive').addEventListener('click', () => { driving = !driving; $('drive').textContent = driving ? 'Pause' : 'Drive'; });
$('rate').addEventListener('input', () => { $('rate-out').textContent = RATES[$('rate').value] + '×'; });
$('offline').addEventListener('change', () => { car.Net.blocked = $('offline').checked; car.Net.check(); });
// Turn off the route onto a real road, by asking for a route to somewhere off to the side.
$('wrong').addEventListener('click', async () => {
  if (!route) return;
  const from = position, started = route;
  const sides = [70, -70, 120, -120].map((a) => car.Geo.move(from, heading + a, 700));
  for (const to of sides) {
    try {
      const url = 'https://router.project-osrm.org/route/v1/driving/' + from.join() + ';' + to.join() + '?overview=full&geometries=geojson&bearings=' + (Math.round(heading) % 360) + ',45;';
      const json = await (await fetch(url)).json();
      if (json.code !== 'Ok' || route !== started) continue;
      const line = json.routes[0].geometry.coordinates;
      // Skip detours that just follow the planned route.
      const leaves = line.some((p) => car.Geo.nearest(route.line, route.cum, p, 0, route.line.length).off > 60);
      if (!leaves) continue;
      const cum = car.Geo.cumulative(line);
      lost = { line, cum, along: car.Geo.nearest(line, cum, position, 0, line.length).along };
      return;
    } catch { break; }
  }
  $('status').textContent = 'No side road here. Try again a little further on.';
});

function step(dt) {
  const { Nav, Geo, Vehicle } = car;
  if (Nav.route !== route) {
    route = Nav.route; lost = null;
    if (route) along = Geo.nearest(route.line, route.cum, position, 0, route.line.length).along;
  }
  let target = lost && driving ? 40 : 0;
  if (!lost && driving && route && Nav.status === 'active') {
    let i = route.steps.length - 1;
    while (i > 0 && route.steps[i].at > along) i--;
    const now = route.steps[i], next = route.steps[i + 1];
    target = Math.max(15, Math.min(130, now.metres / Math.max(1, now.seconds) * 3.6));
    // Brake at about 1.5 m/s² towards 25 km/h for the next turn, or a stop at the end.
    const gap = (next ? next.at : route.total) - along, end = !next || next.type === 'arrive' ? 2 : 7;
    if (!next || !next.silent) target = Math.min(target, Math.sqrt(end * end + 3 * Math.max(0, gap)) * 3.6);
  }
  const change = (target > speed ? 7 : 14) * dt;       // km/h per second
  speed = Math.abs(target - speed) < change ? target : speed + Math.sign(target - speed) * change;
  const metres = speed / 3.6 * dt;
  if (route && lost) {
    lost.along += metres;
    const at = Geo.pointAt(lost.line, lost.cum, lost.along);
    position = at.point; heading = at.bearing;
    if (lost.along >= lost.cum[lost.cum.length - 1]) { lost = null; along = Geo.nearest(route.line, route.cum, position, 0, route.line.length).along; }
  }
  else if (route && metres) {
    along = Math.min(route.total, along + metres);
    const at = Geo.pointAt(route.line, route.cum, along);
    position = at.point; heading = at.bearing;
  }
  fuel = Math.max(0, fuel - metres / 1000 * 0.05);
  clock += dt * 1000;
  Vehicle.update({ time: clock, lon: position[0], lat: position[1], heading, speed, fuel });
}

let last = performance.now();
function tick() {
  const now = performance.now(), dt = Math.min(1, (now - last) / 1000) * RATES[$('rate').value];
  last = now;
  for (let left = dt; left > 0; left -= 0.25) step(Math.min(0.25, left));
  $('status').textContent = car.Nav.status === 'arrived' ? 'Arrived' : !route ? 'Parked. Pick a destination to start driving.' : lost ? 'Taking a wrong turn' : driving ? 'Driving the route' : 'Paused';
}

function fit() {
  const scale = Math.min(1, $('screen').clientWidth / 800);
  frame.style.transform = 'scale(' + scale + ')';
  $('screen').style.height = 480 * scale + 'px';
}
function ready() {
  car = frame.contentWindow;
  car.document.addEventListener('keydown', onKey);
  car.document.addEventListener('wheel', onWheel, { passive: false });
  fit();
  setInterval(tick, 200);
}
window.addEventListener('resize', fit);
if (frame.contentWindow.App) ready(); else frame.addEventListener('load', ready, { once: true });
