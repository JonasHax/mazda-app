// Phone page: find an address and send it to the car app over the shared channel.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var results = $('results'), recentBox = $('recent'), recentWrap = $('recent-wrap');

  function setStatus(t, cls) { $('status').textContent = t; $('status').className = cls || ''; }

  function place(f) {
    var parts = f.display_name.split(', ');
    var named = f.name && f.name !== parts[0] ? f.name : (/^\d/.test(parts[0]) ? parts[1] + ' ' + parts[0] : parts[0]);
    return { name: named, sub: parts.slice(/^\d/.test(parts[0]) ? 2 : 1, 4).join(', '), lat: +f.lat, lon: +f.lon };
  }

  function send(p, btn) {
    if (btn) btn.classList.add('sending');
    setStatus('Sender ' + p.name + '…');
    Channel.send({ name: p.name, lat: p.lat, lon: p.lon }, function (how) {
      if (btn) btn.classList.remove('sending');
      if (how === 'fail') return setStatus('Kunne ikke sende. Prøv igen.', 'bad');
      remember(p);
      setStatus(how === 'remote' ? 'Sendt til bilen: ' + p.name + ' ✓'
        : 'Klar til bilen: ' + p.name + ' ✓ (åben i samme browser)', 'good');
    });
  }

  function resultRow(p) {
    var e = document.createElement('button');
    e.className = 'result'; e.type = 'button';
    var b = document.createElement('b'); b.textContent = p.name;
    var s = document.createElement('span'); s.textContent = p.sub || '';
    e.appendChild(b); if (p.sub) e.appendChild(s);
    e.onclick = function () { send(p, e); };
    return e;
  }

  // ---- recent sends ----
  var recents;
  try { recents = JSON.parse(localStorage.getItem('phone.recent')) || []; } catch (e) { recents = []; }
  function remember(p) {
    recents = [{ name: p.name, sub: p.sub, lat: p.lat, lon: p.lon }].concat(recents.filter(function (r) { return r.name !== p.name; })).slice(0, 5);
    try { localStorage.setItem('phone.recent', JSON.stringify(recents)); } catch (e) {}
    drawRecent();
  }
  function drawRecent() {
    recentWrap.hidden = !recents.length;
    recentBox.innerHTML = '';
    recents.forEach(function (p) { recentBox.appendChild(resultRow(p)); });
  }

  // ---- search ----
  function search(q) {
    setStatus('Søger…');
    var xhr = new XMLHttpRequest();
    xhr.open('GET', 'https://nominatim.openstreetmap.org/search?format=json&limit=6&countrycodes=dk,se,de&accept-language=da&q=' + encodeURIComponent(q));
    xhr.timeout = 15000;
    xhr.onload = function () {
      var found;
      try { found = JSON.parse(xhr.responseText); } catch (e) { return setStatus('Noget gik galt. Prøv igen.', 'bad'); }
      results.innerHTML = '';
      if (!found.length) return setStatus('Ingen resultater for "' + q + '".');
      setStatus('Tryk på et sted for at sende det til bilen.');
      found.forEach(function (f) { results.appendChild(resultRow(place(f))); });
    };
    xhr.onerror = xhr.ontimeout = function () { setStatus('Ingen forbindelse. Prøv igen.', 'bad'); };
    xhr.send();
  }

  $('form').addEventListener('submit', function (e) {
    e.preventDefault();
    var q = $('q').value.trim();
    if (q) search(q);
  });

  $('foot').textContent = Channel.hasRemote
    ? 'Parret med bilen · kode: ' + Channel.code
    : 'Samme-browser-tilstand · se PHONE.md for at sende mellem enheder';
  drawRecent();
})();
