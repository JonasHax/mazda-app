// Draws map tiles, the route and the car on a canvas.
var Tiles = (function () {
  var cache = {}, order = [], MAX = 100, RETRY_MS = 5000;

  // Flip light and dark but keep the hue, so water stays blue and parks stay green.
  function darken(img) {
    var c = document.createElement('canvas'), x, data, d, i, flip;
    c.width = c.height = 256;
    x = c.getContext('2d'); x.drawImage(img, 0, 0);
    data = x.getImageData(0, 0, 256, 256); d = data.data;
    for (i = 0; i < d.length; i += 4) {
      flip = 255 - Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
      d[i] = 26 + (d[i] + flip) * 0.72; d[i + 1] = 27 + (d[i + 1] + flip) * 0.72; d[i + 2] = 29 + (d[i + 2] + flip) * 0.72;
    }
    x.putImageData(data, 0, 0);
    return c;
  }
  return {
    loaded: 0,
    // Returns a loaded tile, or null while it is on its way.
    get: function (z, x, y, night, request) {
      var n = Math.pow(2, z), key, t;
      if (y < 0 || y >= n) return null;
      x = ((x % n) + n) % n;
      key = z + '/' + x + '/' + y;
      t = cache[key];
      if (t && t.failed && Date.now() - t.failed > RETRY_MS) t = null;
      if (t && t.dark && !night) t = null;            // only one version of each tile is kept, to save memory
      if (!t && request && !Net.blocked) {
        t = { img: new Image(), ok: false, failed: 0, dark: null };
        t.img.crossOrigin = 'anonymous';
        t.img.onload = function () { t.ok = true; Tiles.loaded++; Net.ok(); };
        t.img.onerror = function () { t.failed = Date.now(); Net.fail(); };
        t.img.src = 'https://tile.openstreetmap.org/' + key + '.png';
        if (!cache[key]) order.push(key);
        cache[key] = t;
        if (order.length > MAX) delete cache[order.shift()];
      }
      if (!t || !t.ok) return null;
      if (night && !t.dark) { t.dark = darken(t.img); t.img = null; }
      return night ? t.dark : t.img;
    }
  };
})();

function MapView(canvas) {
  this.canvas = canvas;
  this.ctx = canvas.getContext('2d');
  this.w = canvas.width; this.h = canvas.height;
  this.buffer = document.createElement('canvas');
  this.bctx = this.buffer.getContext('2d');
  this.zoomBy = 0;            // set with the knob
  this.autoZoom = 17;
  this.overview = false;
  this.free = null;           // { p, angle, z } once the driver has moved the map
  this.view = null;           // what was last drawn
  this.shown = null;          // smoothed car position
  this.last = 0;
}
MapView.night = false;
MapView.headingUp = true;

// Size the canvas to its displayed box at the device's pixel density, so the map is sharp and fills
// whatever space the responsive layout gives it. Drawing stays in logical (CSS) pixels; see draw().
MapView.prototype.resize = function (cssW, cssH, rs) {
  cssW = Math.round(cssW); cssH = Math.round(cssH); rs = rs || 1;
  if (this.w === cssW && this.h === cssH && this.rs === rs) return;
  this.w = cssW; this.h = cssH; this.rs = rs;
  this.canvas.width = Math.round(cssW * rs);
  this.canvas.height = Math.round(cssH * rs);
  this.look = null; this.view = null; this.shown = null;   // force a redraw at the new size
};

MapView.prototype.zoom = function (step) {
  if (this.overview) this.pan(0, 0);
  if (this.free) { this.free.z = Math.max(6, Math.min(19, this.free.z + step)); this.free.at = Date.now(); }
  else this.zoomBy = Math.max(-6, Math.min(3, this.zoomBy + step));
};
// Move the map by screen pixels. It stays put until follow() is called.
MapView.prototype.pan = function (dx, dy) {
  var v = this.view, mid = this.placeAt(this.w / 2, this.h / 2);
  if (!this.free) {
    this.free = { p: mid, angle: v.angle, z: v.z };
    this.overview = false;
    v.centre = mid; v.ay = this.h / 2;
  }
  this.free.p = v.centre = this.placeAt(this.w / 2 - dx, this.h / 2 - dy);
  this.free.at = Date.now();
};
MapView.prototype.follow = function () { this.free = null; this.overview = false; };
// The [lon, lat] shown at a screen position.
MapView.prototype.placeAt = function (x, y) {
  var v = this.view, size = 256 * Math.pow(2, v.z), a = v.angle * Math.PI / 180, dx = x - v.ax, dy = y - v.ay;
  var s = Math.sin(v.centre[1] * Math.PI / 180);
  var px = (v.centre[0] + 180) / 360 * size + dx * Math.cos(a) - dy * Math.sin(a);
  var py = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size + dx * Math.sin(a) + dy * Math.cos(a);
  return [px / size * 360 - 180, Math.atan((Math.exp(Math.PI * (1 - 2 * py / size)) - Math.exp(-Math.PI * (1 - 2 * py / size))) / 2) * 180 / Math.PI];
};

// Zoom out as speed rises. The gaps between limits stop it flickering.
MapView.prototype.pickZoom = function (speed) {
  if (speed > 88) this.autoZoom = 15;
  else if (speed < 40) this.autoZoom = 17;
  else if (speed > 50 && speed < 78) this.autoZoom = 16;
  return Math.max(8, Math.min(19, this.autoZoom + this.zoomBy));
};

MapView.prototype.draw = function () {
  var v = Vehicle.state, ctx = this.ctx, b = this.bctx, active = Nav.status === 'active' && Nav.progress;
  var now = Date.now(), k = 1 - Math.exp(-(now - this.last) / 300), turnBy;
  var target = active && !Nav.rerouting && Nav.progress.off < 20 ? Nav.progress.point : [v.lon, v.lat];
  var free = this.free, overview = this.overview && active && !free, rotate = MapView.headingUp && active && !overview && !free;
  var z, size, centre, angle, look, ax, ay, half, cx, cy, x, y, img;
  this.last = now;

  // Glide between GPS positions, but jump if the distance is large.
  if (!this.shown || Geo.dist(this.shown.p, target) > 400) this.shown = { p: target, h: v.heading };
  this.shown.p = [this.shown.p[0] + (target[0] - this.shown.p[0]) * k, this.shown.p[1] + (target[1] - this.shown.p[1]) * k];
  turnBy = ((v.heading - this.shown.h + 540) % 360) - 180;
  this.shown.h = (this.shown.h + turnBy * k + 360) % 360;

  ax = this.w / 2; ay = this.h * (rotate ? 0.7 : 0.5);
  angle = free ? free.angle : rotate ? this.shown.h : 0;
  if (free) { z = free.z; centre = free.p; }
  else if (overview) { z = this.fit(Nav.route.line); centre = z.centre; z = z.zoom; }
  else { z = this.pickZoom(v.speed); centre = this.shown.p; }
  // Nothing moved and no new tiles: keep the picture we have.
  look = [z, centre[0].toFixed(6), centre[1].toFixed(6), angle.toFixed(1), this.shown.p[0].toFixed(6), this.shown.p[1].toFixed(6), this.shown.h.toFixed(0),
    Tiles.loaded, MapView.night, Nav.status, Nav.rerouting, Nav.waiting, Nav.route && Nav.route.total, Nav.dest && Nav.dest.lat, Net.offline].join();
  if (look === this.look && now - this.drawn < 2000) return;
  this.look = look; this.drawn = now;
  ctx.setTransform(this.rs || 1, 0, 0, this.rs || 1, 0, 0);   // render at device pixels, draw in logical ones
  this.view = { z: z, centre: centre, ax: ax, ay: ay, angle: angle };
  half = Math.ceil(Math.sqrt(ax * ax + ay * ay)) + 2;
  if (this.buffer.width !== half * 2) this.buffer.width = this.buffer.height = half * 2;

  size = 256 * Math.pow(2, z);
  function px(p) {
    var s = Math.sin(p[1] * Math.PI / 180);
    return [(p[0] + 180) / 360 * size, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size];
  }
  cx = px(centre); cy = cx[1] - half; cx = cx[0] - half;       // top left of the buffer, in map pixels

  b.fillStyle = MapView.night ? '#1c1d1f' : '#f2efe9';
  b.fillRect(0, 0, half * 2, half * 2);
  for (x = Math.floor(cx / 256); x * 256 < cx + half * 2; x++) {
    for (y = Math.floor(cy / 256); y * 256 < cy + half * 2; y++) {
      img = Tiles.get(z, x, y, MapView.night, true);
      if (img) b.drawImage(img, Math.round(x * 256 - cx), Math.round(y * 256 - cy));
      else this.fallback(z, x, y, Math.round(x * 256 - cx), Math.round(y * 256 - cy));
    }
  }
  if (Nav.route && !Nav.rerouting) this.route(b, px, cx, cy, half * 2);

  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(-angle * Math.PI / 180);
  ctx.drawImage(this.buffer, -half, -half);
  ctx.restore();

  function onScreen(p) {
    var q = px(p), dx = q[0] - cx - half, dy = q[1] - cy - half, a = -angle * Math.PI / 180;
    return [ax + dx * Math.cos(a) - dy * Math.sin(a), ay + dx * Math.sin(a) + dy * Math.cos(a)];
  }
  if (Nav.dest) this.pin(onScreen([Nav.dest.lon, Nav.dest.lat]));
  this.car(onScreen(this.shown.p), this.shown.h - angle);
};

// While a tile loads, enlarge a zoomed-out one if we have it.
MapView.prototype.fallback = function (z, x, y, dx, dy) {
  var up, n, img;
  for (up = 1; up <= 3; up++) {
    n = Math.pow(2, up);
    img = Tiles.get(z - up, Math.floor(x / n), Math.floor(y / n), MapView.night, false);
    if (img) {
      this.bctx.drawImage(img, (x - Math.floor(x / n) * n) * 256 / n, (y - Math.floor(y / n) * n) * 256 / n, 256 / n, 256 / n, dx, dy, 256, 256);
      return;
    }
  }
};

MapView.prototype.route = function (b, px, cx, cy, side) {
  var line = Nav.route.line, i = Nav.progress ? Nav.progress.index + 1 : 0, p, q, prev, pen = false, pass;
  // Off the route, start the line at the route and not at the car.
  var first = px(!Nav.progress ? line[0] : Nav.progress.off < 20 ? this.shown.p : Nav.progress.point);
  b.beginPath();
  prev = [first[0] - cx, first[1] - cy];
  for (; i < line.length; i++) {
    p = px(line[i]); q = [p[0] - cx, p[1] - cy];
    if (Math.abs(q[0] - prev[0]) + Math.abs(q[1] - prev[1]) < 2 && i < line.length - 1) continue;
    if (Math.max(q[0], prev[0]) > -20 && Math.min(q[0], prev[0]) < side + 20 && Math.max(q[1], prev[1]) > -20 && Math.min(q[1], prev[1]) < side + 20) {
      if (!pen) b.moveTo(prev[0], prev[1]);
      b.lineTo(q[0], q[1]); pen = true;
    } else pen = false;
    prev = q;
  }
  b.lineJoin = b.lineCap = 'round';
  for (pass = 0; pass < 2; pass++) {
    b.lineWidth = pass ? 9 : 14;
    b.strokeStyle = pass ? '#2b7de9' : '#0a4c93';
    b.stroke();
  }
};

MapView.prototype.fit = function (line) {
  var w = 999, e = -999, s = 999, n = -999, z, mpp, size, centre;
  line.forEach(function (p) { w = Math.min(w, p[0]); e = Math.max(e, p[0]); s = Math.min(s, p[1]); n = Math.max(n, p[1]); });
  centre = [(w + e) / 2, (s + n) / 2];
  for (z = 17; z > 4; z--) {
    size = 256 * Math.pow(2, z); mpp = Math.cos(centre[1] * Math.PI / 180);
    if ((e - w) / 360 * size < this.w - 120 && (n - s) / 360 * size / mpp < this.h - 130) break;
  }
  return { centre: centre, zoom: z };
};

MapView.prototype.car = function (at, heading) {
  var c = this.ctx;
  c.save(); c.translate(at[0], at[1]); c.rotate(heading * Math.PI / 180);
  c.beginPath(); c.moveTo(0, -24); c.lineTo(18, 20); c.lineTo(0, 11); c.lineTo(-18, 20); c.closePath();
  c.fillStyle = '#e5383b'; c.strokeStyle = '#fff'; c.lineWidth = 4; c.lineJoin = 'round';
  c.stroke(); c.fill(); c.restore();
};
MapView.prototype.pin = function (at) {
  var c = this.ctx;
  c.beginPath(); c.arc(at[0], at[1] - 30, 14, Math.PI * 0.85, Math.PI * 0.15); c.lineTo(at[0], at[1]); c.closePath();
  c.fillStyle = '#17181a'; c.strokeStyle = '#fff'; c.lineWidth = 4; c.stroke(); c.fill();
  c.beginPath(); c.arc(at[0], at[1] - 30, 5, 0, 7); c.fillStyle = '#fff'; c.fill();
};
