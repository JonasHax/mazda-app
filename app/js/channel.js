// Carries a destination from the phone page to the car app.
//  - Same browser (two tabs): works instantly over localStorage, no setup.
//  - Across devices (phone -> tablet): set CONFIG.firebase.databaseURL (see PHONE.md). The car
//    polls a free Firebase Realtime Database; the phone writes to it. No SDK, just REST.
var Channel = (function () {
  var cfg = window.CONFIG || {};
  var code = cfg.pairCode || 'mazda';
  var db = cfg.firebase && cfg.firebase.databaseURL ? cfg.firebase.databaseURL.replace(/\/$/, '') : null;
  var onMsg = null;
  var seen = +(localStorage.getItem('channel.seen') || 0);

  function url() { return db + '/channels/' + encodeURIComponent(code) + '.json'; }

  function deliver(m) {
    if (!m || !m.ts || m.ts <= seen || !m.place) return;
    seen = m.ts; try { localStorage.setItem('channel.seen', String(seen)); } catch (e) {}
    if (onMsg) onMsg(m.place);
  }

  // Car side: listen for destinations.
  function listen(cb) {
    onMsg = cb;
    window.addEventListener('storage', function (e) {
      if (e.key === 'channel.msg' && e.newValue) { try { deliver(JSON.parse(e.newValue)); } catch (err) {} }
    });
    if (db) (function pollLoop() {
      fetch(url() + '?t=' + Date.now()).then(function (r) { return r.ok ? r.json() : null; })
        .then(function (m) { if (m) deliver(m); }).catch(function () {})
        .then(function () { setTimeout(pollLoop, 4000); });
    })();
  }

  // Phone side: send a destination { name, lat, lon }.
  function send(place, done) {
    var m = { place: place, ts: Date.now() }, local = false;
    try { localStorage.setItem('channel.msg', JSON.stringify(m)); local = true; } catch (e) {}
    if (db) {
      fetch(url(), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(m) })
        .then(function (r) { if (done) done(r.ok ? 'remote' : (local ? 'local' : 'fail')); })
        .catch(function () { if (done) done(local ? 'local' : 'fail'); });
    } else if (done) { done(local ? 'local' : 'fail'); }
  }

  return { listen: listen, send: send, hasRemote: !!db, code: code };
})();
