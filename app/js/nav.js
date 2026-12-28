// Route calculation and turn-by-turn progress.
var Nav = (function () {
  var ROUTER = 'https://router.project-osrm.org/route/v1/driving/';
  var OFF_ROUTE_M = 35, OFF_ROUTE_MS = 1200, RETRY_MS = 6000, ARRIVE_M = 25, NEAR_DEST_M = 60, THEN_M = 300;
  var nav = { status: 'idle', dest: null, route: null, progress: null, rerouting: false, waiting: false, onmessage: function () {} };
  var request = 0, offSince = 0, lastTry = 0, pos = null, arrivedAt = null;

  function instruction(s) {
    var m = s.maneuver, mod = m.modifier || 'straight', side = /left/.test(mod) ? 'venstre' : 'højre';
    switch (m.type) {
      case 'arrive': return 'Ankomst';
      case 'roundabout': case 'rotary': return 'Rundkørsel, ' + (m.exit || 1) + '. frakørsel';
      case 'fork': return mod === 'straight' ? 'Fortsæt ligeud' : 'Hold til ' + side;
      case 'on ramp': return 'Kør op ad rampen';
      case 'off ramp': return 'Tag frakørslen';
      case 'merge': return 'Flet ind';
    }
    if (mod === 'uturn') return 'Vend om';
    if (mod === 'straight') return 'Fortsæt ligeud';
    return 'Drej ' + (/slight/.test(mod) ? 'let ' : /sharp/.test(mod) ? 'skarpt ' : '') + 'til ' + side;
  }
  // Steps where the driver does nothing should not be announced.
  function silent(s) {
    var t = s.maneuver.type, mod = s.maneuver.modifier;
    return t === 'depart' || t === 'new name' || t === 'notification' || /^exit r/.test(t) ||
      ((t === 'continue' || t === 'turn' || t === 'end of road') && mod === 'straight');
  }
  function build(json) {
    var line = [], steps = [], legSteps = json.routes[0].legs[0].steps, cum;
    legSteps.forEach(function (s, n) {
      var pts = s.geometry.coordinates, joined = line.length && line[line.length - 1][0] === pts[0][0] && line[line.length - 1][1] === pts[0][1];
      steps.push({ index: joined ? line.length - 1 : line.length, metres: s.distance, seconds: s.duration, silent: silent(s),
        text: instruction(s), type: s.maneuver.type, modifier: s.maneuver.modifier || 'straight', exit: s.maneuver.exit,
        lanes: s.intersections[0].lanes, angle: legSteps[n + 1] ? legSteps[n + 1].maneuver.bearing_after - s.maneuver.bearing_before : 0,
        road: s.name || s.destinations || s.ref || '' });
      line = line.concat(joined ? pts.slice(1) : pts);
    });
    cum = Geo.cumulative(line);
    steps.forEach(function (s) { s.at = cum[s.index]; });
    return { line: line, cum: cum, steps: steps, total: cum[cum.length - 1] };
  }

  // While rerouting, ask for a route that continues the way the car is heading.
  function calculate(anyDirection) {
    var id = ++request, xhr = new XMLHttpRequest(), from = pos || [Vehicle.state.lon, Vehicle.state.lat];
    lastTry = Date.now();
    // The screen shows the state, and update() tries again by itself.
    function fail() {
      if (id !== request) return;
      nav.rerouting = false;
      if (nav.route) nav.waiting = true; else nav.status = 'error';
    }
    function lost() { Net.fail(); fail(); }
    if (Net.blocked) return lost();
    xhr.open('GET', ROUTER + from.join(',') + ';' + nav.dest.lon + ',' + nav.dest.lat + '?overview=false&steps=true&geometries=geojson' +
      (nav.rerouting && !anyDirection ? '&bearings=' + Math.round(Vehicle.state.heading) % 360 + ',60;' : ''));
    xhr.timeout = 15000;
    xhr.onload = function () {
      var json, route;
      Net.ok();
      if (id !== request) return;
      try { json = JSON.parse(xhr.responseText); } catch (e) { json = {}; }
      if (nav.rerouting && !anyDirection && json.code !== 'Ok') return calculate(true);
      if (json.code === 'NoRoute' || json.code === 'NoSegment') { stop(); return nav.onmessage('Der er ingen vej til den destination.'); }
      if (json.code !== 'Ok') return fail();
      route = build(json);
      nav.route = route; nav.progress = null; nav.status = 'active'; nav.rerouting = nav.waiting = false; offSince = 0;
      update(pos || from);
    };
    xhr.onerror = xhr.ontimeout = lost;
    xhr.send();
  }

  function start(dest) {
    nav.dest = dest; nav.route = null; nav.progress = null; nav.status = 'routing'; nav.rerouting = nav.waiting = false;
    calculate();
  }
  function stop() {
    request++;
    nav.dest = nav.route = nav.progress = null; nav.status = 'idle'; nav.rerouting = nav.waiting = false;
  }
  function arrive() {
    request++;
    nav.route = nav.progress = null; nav.status = 'arrived'; nav.rerouting = nav.waiting = false;
    arrivedAt = pos;
  }

  function update(p) {
    var r = nav.route, was = nav.progress, hit, i, step, seconds = 0, next = null, after = null, here, end, now = Date.now();
    pos = p;
    if (nav.status === 'error' && now - lastTry > RETRY_MS) { nav.status = 'routing'; calculate(); }
    if (nav.status === 'arrived' && Geo.dist(arrivedAt, p) > 120) stop();      // driving on again
    if (nav.status !== 'active') return;

    // Look near the last position first, so a road crossing itself does not cause a jump.
    hit = was && Geo.nearest(r.line, r.cum, p, was.index - 3, was.index + 80);
    if (!hit || hit.off > OFF_ROUTE_M) hit = Geo.nearest(r.line, r.cum, p, 0, r.line.length);
    if (!hit) return;

    for (i = 0; i < r.steps.length; i++) {
      step = r.steps[i];
      end = i + 1 < r.steps.length ? r.steps[i + 1].at : r.total;
      if (step.at > hit.along) {
        seconds += step.seconds;
        if (!step.silent) { if (!next) next = step; else if (!after) after = step; }
      } else if (end > hit.along) {
        here = step;
        seconds += step.seconds * (end - hit.along) / (end - step.at);
      }
    }
    if (!next) next = r.steps[r.steps.length - 1];
    nav.progress = { index: hit.index, along: hit.along, point: hit.point, off: hit.off, next: next, road: here ? here.road : '',
      then: after && after.at - next.at < THEN_M ? after : null,
      toNext: Math.max(0, next.at - hit.along), metres: r.total - hit.along, seconds: seconds };

    // Parked close by also counts, for example in a car park beside the road.
    if (Vehicle.state.speed < 8 && Geo.dist(p, [nav.dest.lon, nav.dest.lat]) < NEAR_DEST_M && (hit.off > OFF_ROUTE_M || nav.progress.metres < 150)) return arrive();
    if (hit.off > OFF_ROUTE_M) {
      if (!offSince) offSince = now;
      if (now - offSince > OFF_ROUTE_MS && now - lastTry > RETRY_MS) { nav.rerouting = true; calculate(); }
    } else {
      if (offSince) { offSince = 0; if (nav.rerouting) { request++; nav.rerouting = false; } nav.waiting = false; }  // back on the route
      if (nav.progress.metres < ARRIVE_M) arrive();
    }
  }

  nav.start = start; nav.stop = stop; nav.update = update;
  return nav;
})();
