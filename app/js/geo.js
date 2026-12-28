// Distance and bearing helpers. Points are [lon, lat], as in GeoJSON.
var Geo = (function () {
  var RAD = Math.PI / 180, M_PER_DEG = 111320;

  function dist(a, b) {
    var x = (b[0] - a[0]) * Math.cos((a[1] + b[1]) / 2 * RAD), y = b[1] - a[1];
    return Math.sqrt(x * x + y * y) * M_PER_DEG;
  }
  function bearing(a, b) {
    var x = (b[0] - a[0]) * Math.cos((a[1] + b[1]) / 2 * RAD), y = b[1] - a[1];
    return (Math.atan2(x, y) / RAD + 360) % 360;
  }
  function move(p, deg, metres) {
    return [p[0] + Math.sin(deg * RAD) * metres / (M_PER_DEG * Math.cos(p[1] * RAD)),
            p[1] + Math.cos(deg * RAD) * metres / M_PER_DEG];
  }
  // Running distance along a line, one entry per point.
  function cumulative(line) {
    var out = [0], i;
    for (i = 1; i < line.length; i++) out.push(out[i - 1] + dist(line[i - 1], line[i]));
    return out;
  }
  // Closest place on the line to p, looking only at segments from..to.
  function nearest(line, cum, p, from, to) {
    var best = null, k = Math.cos(p[1] * RAD), i, a, b, dx, dy, len, t, q, d;
    for (i = Math.max(0, from); i < Math.min(line.length - 1, to); i++) {
      a = line[i]; b = line[i + 1];
      dx = (b[0] - a[0]) * k; dy = b[1] - a[1];
      len = dx * dx + dy * dy;
      t = len ? ((p[0] - a[0]) * k * dx + (p[1] - a[1]) * dy) / len : 0;
      t = Math.max(0, Math.min(1, t));
      q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      d = dist(p, q);
      if (!best || d < best.off) best = { off: d, index: i, point: q, along: cum[i] + (cum[i + 1] - cum[i]) * t };
    }
    return best;
  }
  function pointAt(line, cum, along) {
    var lo = 0, hi = line.length - 1, mid, t;
    along = Math.max(0, Math.min(cum[hi], along));
    while (hi - lo > 1) { mid = (lo + hi) >> 1; if (cum[mid] <= along) lo = mid; else hi = mid; }
    t = cum[hi] > cum[lo] ? (along - cum[lo]) / (cum[hi] - cum[lo]) : 0;
    return { point: [line[lo][0] + (line[hi][0] - line[lo][0]) * t, line[lo][1] + (line[hi][1] - line[lo][1]) * t],
             bearing: bearing(line[lo], line[hi]) };
  }
  return { dist: dist, bearing: bearing, move: move, cumulative: cumulative, nearest: nearest, pointAt: pointAt };
})();
