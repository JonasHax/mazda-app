// Connection state, and storage that survives the ignition being turned off.
var Net = {
  blocked: false,        // set by the simulator to act as if the phone lost signal
  offline: false,
  ok: function () { Net.offline = false; },
  fail: function () { Net.offline = true; },
  // While offline, fetch one tiny tile now and then to notice when the connection is back.
  check: function () {
    var img;
    if (Net.blocked) return Net.fail();
    if (!Net.offline) return;
    img = new Image();
    img.onload = Net.ok;
    img.src = 'https://tile.openstreetmap.org/0/0/0.png?' + Date.now();
  }
};
setInterval(function () { Net.check(); }, 5000);

var Store = {
  get: function (key, fallback) {
    try { var s = localStorage.getItem('mazda.' + key); return s === null ? fallback : JSON.parse(s); } catch (e) { return fallback; }
  },
  set: function (key, value) {
    try { localStorage.setItem('mazda.' + key, JSON.stringify(value)); } catch (e) { /* storage may be missing or full */ }
  }
};
