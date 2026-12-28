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

  // ---- shared from Maps (Android share target) ----
  function cleanName(s) { return s ? s.split(/\r?\n/)[0].replace(/https?:\/\/\S+/g, '').trim() : ''; }
  function parseCoords(s) {
    var pats = [
      /@(-?\d+\.\d+),(-?\d+\.\d+)/,                                             // google ...@55.67,12.56
      /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,                                         // google place data
      /(?:ll|q|sll|daddr|coordinate|center|destination)=(-?\d+\.\d+),(-?\d+\.\d+)/i, // apple/google query
      /geo:(-?\d+\.\d+),(-?\d+\.\d+)/i,
      /(-?\d{1,2}\.\d{3,}),\s?(-?\d{1,3}\.\d{3,})/                              // bare "lat, lon"
    ];
    for (var i = 0; i < pats.length; i++) {
      var m = s.match(pats[i]);
      if (m) { var la = +m[1], lo = +m[2]; if (la >= -90 && la <= 90 && lo >= -180 && lo <= 180) return { lat: la, lon: lo }; }
    }
    return null;
  }
  function fromShare() {
    var p = new URLSearchParams(location.search);
    var raw = [p.get('title'), p.get('text'), p.get('url')].filter(Boolean).join('\n');
    if (!raw) return;
    history.replaceState({}, '', location.pathname);
    var name = cleanName(p.get('title') || p.get('text') || '');
    if (!name) { var mp = raw.match(/\/place\/([^\/@?]+)/); if (mp) try { name = decodeURIComponent(mp[1]).replace(/\+/g, ' ').trim(); } catch (e) {} }
    var coord = parseCoords(raw);
    if (coord) {
      var pl = { name: name || 'Delt placering', sub: coord.lat.toFixed(4) + ', ' + coord.lon.toFixed(4), lat: coord.lat, lon: coord.lon };
      results.innerHTML = ''; results.appendChild(resultRow(pl));
      setStatus('Fra Maps — tryk for at sende til bilen.');
    } else if (name) {
      $('q').value = name; search(name);
    } else {
      setStatus('Kunne ikke læse det delte link. Søg efter stedet i stedet.', 'bad');
    }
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
  fromShare();
})();
