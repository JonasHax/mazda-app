// Phone page: find an address and send it to the car app over the shared channel.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var results = $('results'), recentBox = $('recent'), recentWrap = $('recent-wrap');

  function setStatus(t, cls) { $('status').textContent = t; $('status').className = cls || ''; }

  function place(f) {
    var p = f.properties || {}, c = (f.geometry && f.geometry.coordinates) || [0, 0];
    var addr = [p.street, p.housenumber].filter(Boolean).join(' ');
    var name = p.name || addr || p.city || p.county || 'Ukendt sted';
    var bits = [], town = [p.postcode, p.city].filter(Boolean).join(' ');
    if (addr && addr !== name) bits.push(addr);
    if (town && town !== name) bits.push(town);
    if (p.state && bits.length < 2) bits.push(p.state);
    return { name: name, sub: bits.slice(0, 2).join(', '), lat: c[1], lon: c[0] };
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

  // ---- search (Photon: type-ahead geocoder, matches partial names like "østerå") ----
  var BIAS = { lat: 56.0, lon: 10.2 };   // rough Denmark centre, to rank Danish results first
  function search(q) {
    setStatus('Søger…');
    var xhr = new XMLHttpRequest();
    xhr.open('GET', 'https://photon.komoot.io/api/?limit=6&lat=' + BIAS.lat + '&lon=' + BIAS.lon + '&q=' + encodeURIComponent(q));
    xhr.timeout = 15000;
    xhr.onload = function () {
      var r;
      try { r = JSON.parse(xhr.responseText); } catch (e) { return setStatus('Noget gik galt. Prøv igen.', 'bad'); }
      var feats = r.features || [];
      results.innerHTML = '';
      if (!feats.length) return setStatus('Ingen resultater for "' + q + '".');
      setStatus('Tryk på et sted for at sende det til bilen.');
      feats.forEach(function (f) { results.appendChild(resultRow(place(f))); });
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

  var liveTimer;
  $('q').addEventListener('input', function () {
    clearTimeout(liveTimer);
    var q = $('q').value.trim();
    if (q.length < 3) { results.innerHTML = ''; return; }
    liveTimer = setTimeout(function () { search(q); }, 300);
  });
  $('form').addEventListener('submit', function (e) {
    e.preventDefault();
    clearTimeout(liveTimer);
    var q = $('q').value.trim();
    if (q) search(q);
  });

  $('foot').textContent = Channel.hasRemote
    ? 'Parret med bilen · kode: ' + Channel.code
    : 'Samme-browser-tilstand · se PHONE.md for at sende mellem enheder';
  drawRecent();
  fromShare();
})();
