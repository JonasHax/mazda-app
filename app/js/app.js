// Pages, knob and touch input, and everything that writes to the screen.
var App = (function () {
  var PLACES = [
    { name: 'Københavns Lufthavn', lat: 55.6295, lon: 12.6476 },
    { name: 'Roskilde Domkirke', lat: 55.6426, lon: 12.0804 },
    { name: 'Kronborg Slot', lat: 56.0390, lon: 12.6213 },
    { name: 'Odense Station', lat: 55.4017, lon: 10.3866 }
  ];
  var TITLES = { home: 'Forside', map: 'Kort', music: 'Musik', car: 'Tur og vejr', list: 'Musik', search: 'Søg' };
  var FOLLOW_AGAIN_MS = 20000, OVERVIEW_MS = 12000, RESUME_MS = 12 * 3600 * 1000;
  var COLOURS = { auto: 'Farver: automatisk', day: 'Farver: dag', night: 'Farver: nat' };
  var page = 'home', focus = { music: $('ctl-play') }, trail = [], menu = null, coverShown = null, recentShown = '', toastTimer, recent = Store.get('recent', []);
  var saved = Store.get('places', {}), colours = Store.get('colours', 'auto'), question = null, overviewAt = 0;
  var list = null, search = null, searchId = 0;
  var mainMap = new MapView($('map')), homeMap = new MapView($('home-map'));
  // Keep canvases sized to their on-screen box at the device's pixel density (set by the fit() script).
  function fitCanvas(mv) { var c = mv.canvas; if (c.clientWidth && c.clientHeight) mv.resize(c.clientWidth, c.clientHeight, window.__rs || 1); }
  function ensureCover(id, track) {
    var c = $(id); if (!c || !c.clientWidth) return;
    var rs = window.__rs || 1, bw = Math.round(c.clientWidth * rs), bh = Math.round(c.clientHeight * rs);
    if (c.width !== bw || c.height !== bh) { c.width = bw; c.height = bh; Music.cover(c, track); }
  }
  window.__relayout = function () { coverShown = null; recentShown = ''; };

  function $(id) { return document.getElementById(id); }
  function text(id, s) { var e = $(id); s = String(s); if (e.textContent !== s) e.textContent = s; }
  function show(id, on) { $(id).style.display = on ? 'block' : 'none'; }
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function each(nodes, fn) { Array.prototype.forEach.call(nodes, fn); }
  function el(cls, s, action) {
    var e = document.createElement('div');
    e.className = cls; e.textContent = s; e.action = action;
    return e;
  }

  function number(n, digits) { return n.toFixed(digits).replace('.', ','); }
  function metres(m) {
    if (m < 1000) return Math.round(m / (m < 300 ? 10 : 50)) * (m < 300 ? 10 : 50) + ' m';
    return number(m / 1000, m < 10000 ? 1 : 0) + ' km';
  }
  function duration(s) {
    var min = Math.round(s / 60);
    return min < 60 ? min + ' min' : Math.floor(min / 60) + ' t ' + two(min % 60) + ' min';
  }
  function length(s) { return Math.floor(s / 60) + ':' + two(Math.floor(s % 60)); }
  function clock(date) { return two(date.getHours()) + ':' + two(date.getMinutes()); }
  function toast(s) {
    text('toast', s); show('toast', true);
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { show('toast', false); }, 3000);
  }

  function arrow(step) {
    var m = step.modifier, flip = /left|uturn/.test(m), d;    // U-turns go left when driving on the right
    if (step.type === 'roundabout' || step.type === 'rotary') return roundabout(step);
    if (step.type === 'arrive') d = 'M24 43C15 31 12 26 12 19a12 12 0 0 1 24 0c0 7-3 12-12 24zM24 15v8';
    else if (step.type === 'reroute') d = 'M39 24a15 15 0 1 1-5-11M35 5v9h-9';
    else if (/uturn/.test(m)) d = 'M13 43V19a9 9 0 0 1 19 0v14M23 25l9 9 9-9';
    else if (/sharp/.test(m)) d = 'M14 43V12l20 20M35 18v15H20';
    else if (/slight/.test(m)) d = 'M17 43V28l16-16M20 11h14v14';
    else if (/left|right/.test(m)) d = 'M13 43V24a6 6 0 0 1 6-6h19M29 8l10 10-10 10';
    else d = 'M24 43V9M13 20L24 8l11 12';
    return '<svg viewBox="0 0 48 48"><path class="line" style="stroke-width:5" ' +
      (flip ? 'transform="translate(48 0) scale(-1 1)" ' : '') + 'd="' + d + '"/></svg>';
  }

  // The exit is drawn at its real angle, with its number in the middle.
  function roundabout(step) {
    return '<svg viewBox="0 0 48 48"><circle class="line" cx="24" cy="25" r="11"/><path class="line" style="stroke-width:5" d="M24 46V37"/>' +
      '<path class="line" transform="rotate(' + Math.round(step.angle || 0) + ' 24 25)" d="M24 13V3M18 8l6-6 6 6"/>' +
      '<text x="24" y="30.5" text-anchor="middle" font-size="15" font-weight="bold">' + (+step.exit || 1) + '</text></svg>';
  }
  function lanes(step) {
    return step.lanes.map(function (l) {
      var way = l.indications.indexOf(step.modifier) >= 0 && l.valid ? step.modifier : l.indications[0];
      return arrow({ type: 'turn', modifier: way === 'none' || !way ? 'straight' : way }).replace('<svg', '<svg class="' + (l.valid ? 'valid' : '') + '"');
    }).join('');
  }

  // ---- focus: one highlighted item per page, moved by the knob ----
  function items() {
    return Array.prototype.filter.call((question ? $('ask') : menu ? $('menu-list') : $('page-' + page)).querySelectorAll('.item'), function (e) { return e.offsetWidth > 0; });
  }
  function scope() { return question ? 'ask' : menu ? 'menu' : page; }
  function current() {
    var all = items(), e = focus[scope()];
    return all.indexOf(e) >= 0 ? e : all[0];
  }
  function setFocus(e) {
    var box;
    if (!e) return;
    focus[scope()] = e;
    each(document.querySelectorAll('.focus'), function (f) { f.className = f.className.replace(' focus', ''); });
    e.className += ' focus';
    box = e.parentNode;
    if (/scroll/.test(box.className)) {
      if (e.offsetTop < box.scrollTop) box.scrollTop = e.offsetTop;
      if (e.offsetTop + e.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = e.offsetTop + e.offsetHeight - box.clientHeight;
    }
  }
  function turnFocus(by) {
    var all = items();
    setFocus(all[Math.max(0, Math.min(all.length - 1, all.indexOf(current()) + by))]);
  }
  // Tilting goes to the closest item in that direction.
  function tiltFocus(dir) {
    var from = current().getBoundingClientRect(), best = null, bestScore = 1e9, across = dir === 'left' || dir === 'right';
    items().forEach(function (e) {
      var r = e.getBoundingClientRect(), ahead, aside, score;
      ahead = { left: from.left - r.right, right: r.left - from.right, up: from.top - r.bottom, down: r.top - from.bottom }[dir];
      if (ahead < -6 || e === current()) return;
      aside = across ? Math.max(0, r.top - from.bottom, from.top - r.bottom) + Math.abs(r.top - from.top) / 10
                     : Math.max(0, r.left - from.right, from.left - r.right) + Math.abs(r.left - from.left) / 10;
      score = ahead + aside * 3;
      if (score < bestScore) { bestScore = score; best = e; }
    });
    setFocus(best);
  }

  // ---- pages ----
  function open(name) {
    closeAsk(); closeMenu();
    page = name;
    each(document.querySelectorAll('.page'), function (e) { e.className = 'page' + (e.id === 'page-' + name ? ' on' : ''); });
    text('bar-title', name === 'list' ? list.under : TITLES[name]);
    render();
    if (name !== 'map') setFocus(current());
  }
  // Main pages start a new trail; lists and search are added to it, so Back works.
  function go(name) { trail = []; list = null; open(name); }
  function remember() { trail.push({ page: page, list: list, at: items().indexOf(current()) }); }
  function deeper(name) { remember(); open(name); }
  function back() {
    var to = trail.pop();
    if (!to) return go('home');
    list = to.list;
    if (to.page === 'list') drawList();
    open(to.page);
    if (to.page !== 'map') setFocus(items()[to.at]);
  }

  // ---- questions ----
  function ask(s, yes, no, action, suggestYes) {
    question = true;
    text('ask-text', s); text('ask-yes', yes); text('ask-no', no);
    $('ask-yes').action = function () { closeAsk(); action(); };
    $('ask-no').action = closeAsk;
    show('ask', true); setFocus($(suggestYes ? 'ask-yes' : 'ask-no'));
  }
  function closeAsk() {
    if (!question) return;
    question = null; show('ask', false);
    if (page !== 'map' || menu) setFocus(current());
  }

  // ---- lists: playlists, songs, queue ----
  // rows: { title, side, color, current, action }
  function row(r) {
    var e = el('item listrow' + (r.current ? ' current' : ''), r.title, r.action), side = document.createElement('small'), dot;
    side.textContent = r.side || ''; e.appendChild(side);
    if (r.color) { dot = document.createElement('i'); dot.style.backgroundColor = r.color; e.appendChild(dot); }
    return e;
  }
  function songRow(tracks, from, color) {
    return function (t, i) {
      return { title: t.title, side: t.artist, color: color, current: Music.same(Music.now().track, t), action: function () { Music.play(tracks, i, from); go('music'); } };
    };
  }
  function playlistRow(p) {
    return { title: p.name, side: (p.count != null ? p.count : p.tracks.length) + ' sange', color: p.color, action: function () {
      openList(p.name, function (done) {
        Music.tracksOf(p, function (tracks) {
          done([{ title: 'Afspil alle', color: p.color, action: function () { Music.play(tracks, 0, p); go('music'); } }].concat(tracks.map(songRow(tracks, p))));
        });
      });
    } };
  }
  // Each loader calls back with its rows, because Spotify fetches them online.
  var LISTS = {
    playlists: ['Playlister', function (done) { Music.playlists(function (ps) { done(ps.map(playlistRow)); }); }],
    liked: ['Sange, du kan lide', function (done) { Music.liked(function (t) { done(t.map(songRow(t, { name: 'Sange, du kan lide' }))); }); }],
    queue: ['Kø', function (done) { Music.queue(function (q) { done(q.tracks.map(songRow(q.tracks, q.source))); }); }]
  };
  function drawList() {
    var box = $('list'), mine = list;
    text('list-title', list.title);
    box.innerHTML = ''; box.scrollTop = 0;
    box.appendChild(el('empty', 'Henter…'));
    list.load(function (rows) {
      if (list !== mine) return;              // moved on while loading
      box.innerHTML = '';
      rows.forEach(function (r) { box.appendChild(row(r)); });
      if (!rows.length) box.appendChild(el('empty', 'Der er ikke noget her endnu.'));
      if (page === 'list') setFocus(box.querySelector('.current') || box.querySelector('.item') || $('list-back'));
    });
  }
  function openList(title, load, under) {
    remember();
    list = { title: title, load: load, under: under || 'Musik' };
    open('list'); drawList();
  }

  // ---- search: the same page finds music and places ----
  var SEARCHES = {
    music: { hint: 'Sang, kunstner eller playliste', live: true, min: 1, run: function (q, done) {
      Music.search(q, function (found) { done(found.playlists.map(playlistRow).concat(found.tracks.map(songRow(found.tracks, { name: 'Søgning' })))); });
    } },
    // Photon is a type-ahead geocoder, so it matches as you type ("østerå" -> Østerådalen) and
    // ranks results near the car's position.
    places: { hint: 'Adresse eller sted', live: true, min: 3, delay: 300, run: function (q, done, failed) {
      if (Net.blocked) { Net.fail(); return failed(); }
      var xhr = new XMLHttpRequest(), v = Vehicle.state;
      xhr.open('GET', 'https://photon.komoot.io/api/?limit=6&lat=' + v.lat + '&lon=' + v.lon + '&q=' + encodeURIComponent(q));
      xhr.timeout = 15000;
      xhr.onload = function () {
        var r;
        Net.ok();
        try { r = JSON.parse(xhr.responseText); } catch (e) { return failed(); }
        done((r.features || []).map(function (f) {
          var p = f.properties || {}, c = (f.geometry && f.geometry.coordinates) || [0, 0];
          var addr = [p.street, p.housenumber].filter(Boolean).join(' ');
          var name = p.name || addr || p.city || p.county || 'Ukendt sted';
          var bits = [], town = [p.postcode, p.city].filter(Boolean).join(' ');
          if (addr && addr !== name) bits.push(addr);
          if (town && town !== name) bits.push(town);
          if (p.state && bits.length < 2) bits.push(p.state);
          if (!bits.length && p.country) bits.push(p.country);
          var dest = { name: name, lat: c[1], lon: c[0] };
          return { title: name, side: bits.slice(0, 2).join(', '), action: function () { search.pick(dest); } };
        }));
      };
      xhr.onerror = xhr.ontimeout = function () { Net.fail(); failed(); };
      xhr.send();
    } }
  };
  function openSearch(kind, pick) {
    search = { kind: SEARCHES[kind], q: '', pick: pick || navigate };
    showResults([], ' ');
    deeper('search');
    setFocus($('keys').querySelectorAll('.item')[10]);
    drawQuery();
  }
  function drawQuery() {
    text('query', search.q || search.kind.hint);
    $('query').className = search.q ? '' : 'hint';
  }
  function showResults(rows, none) {
    var box = $('results');
    box.innerHTML = ''; box.scrollTop = 0;
    rows.forEach(function (r) { box.appendChild(row(r)); });
    if (!rows.length) box.appendChild(el('empty', none));
  }
  function runSearch(jump) {
    var id = ++searchId;
    if (!search.q.trim()) return showResults([], ' ');
    if (!search.kind.live) showResults([], 'Søger');
    search.kind.run(search.q.trim(), function (rows) {
      if (id !== searchId) return;
      showResults(rows, 'Ingen resultater.');
      if (jump && rows.length && page === 'search') setFocus($('results').querySelector('.item'));
    }, function () { if (id === searchId) showResults([], 'Ingen forbindelse. Prøv igen om lidt.'); });
  }
  var liveTimer;
  function type(ch) {
    if (ch === 'go') { clearTimeout(liveTimer); return runSearch(true); }
    search.q = ch === 'del' ? search.q.slice(0, -1) : (search.q + ch).slice(0, 40);
    drawQuery();
    if (!search.kind.live) return;
    clearTimeout(liveTimer);
    if (search.q.trim().length < (search.kind.min || 1)) { ++searchId; return showResults([], search.q.trim() ? 'Skriv lidt mere…' : ' '); }
    liveTimer = setTimeout(function () { runSearch(false); }, search.kind.delay || 0);
  }

  // ---- map menu ----
  function openMenu(title, entries, parent) {
    var box = $('menu-list');
    menu = { parent: parent };
    text('menu-title', title);
    box.innerHTML = '';
    entries.forEach(function (entry) { box.appendChild(el('item', entry[0], entry[1])); });
    show('menu', true); setFocus(box.firstChild);
  }
  function closeMenu() { menu = null; show('menu', false); }
  function then(fn) { return function () { fn(); closeMenu(); }; }
  function mapMenu() {
    var entries = [['Destinationer', destinations]];
    if (Nav.dest) entries.push(['Afslut rute', then(Nav.stop)]);
    if (Nav.status === 'active') entries.push([mainMap.overview ? 'Følg bilen' : 'Vis hele ruten', then(function () { var on = !mainMap.overview; mainMap.follow(); mainMap.overview = on; overviewAt = Date.now(); })]);
    entries.push([MapView.headingUp ? 'Hold nord opad' : 'Drej kortet med bilen', then(function () { MapView.headingUp = !MapView.headingUp; Store.set('headingUp', MapView.headingUp); mainMap.follow(); })]);
    entries.push([COLOURS[colours], function () {
      colours = { auto: 'day', day: 'night', night: 'auto' }[colours];
      Store.set('colours', colours); updateNight(); current().textContent = COLOURS[colours];
    }]);
    openMenu('Kort', entries);
  }
  function destinations() {
    openList('Hvor skal du hen?', function (done) {
      var rows = [{ title: 'Søg adresse eller sted', action: function () { openSearch('places'); } }, fixed('home', 'Hjem'), fixed('work', 'Arbejde')], seen = {};
      recent.concat(PLACES).forEach(function (p) {
        if (seen[p.name] || rows.length > 8) return;
        seen[p.name] = true;
        rows.push({ title: p.name, side: away(p), action: function () { navigate(p); } });
      });
      if (saved.home) rows.push({ title: 'Skift adresse for Hjem', action: function () { choose('home', 'Hjem'); } });
      if (saved.work) rows.push({ title: 'Skift adresse for Arbejde', action: function () { choose('work', 'Arbejde'); } });
      done(rows);
    }, 'Kort');
  }
  // One-tap home from the dashboard; asks for the address the first time.
  function goHome() { if (saved.home) navigate(saved.home); else choose('home', 'Hjem'); }
  function away(p) { return metres(Geo.dist([Vehicle.state.lon, Vehicle.state.lat], [p.lon, p.lat])); }
  function fixed(key, label) {
    var p = saved[key];
    return { title: label, side: p ? p.name : 'Vælg adresse', action: function () { if (p) navigate(p); else choose(key, label); } };
  }
  function choose(key, label) {
    openSearch('places', function (place) {
      saved[key] = place; Store.set('places', saved);
      back(); toast(label + ' er gemt');
    });
  }
  // Night colours when the sun is down where the car is.
  function updateNight() {
    var now = new Date(), rad = Math.PI / 180, v = Vehicle.state, day, tilt, hour, height;
    day = (now - Date.UTC(now.getUTCFullYear(), 0, 0)) / 864e5;
    tilt = -23.44 * Math.cos(2 * Math.PI * (day + 10) / 365.25) * rad;
    hour = ((now.getUTCHours() + now.getUTCMinutes() / 60 - 12) * 15 + v.lon) * rad;
    height = Math.sin(v.lat * rad) * Math.sin(tilt) + Math.cos(v.lat * rad) * Math.cos(tilt) * Math.cos(hour);
    MapView.night = colours === 'night' || (colours === 'auto' && height < -0.03);
  }
  function navigate(place) {
    recent = [place].concat(recent.filter(function (p) { return p.name !== place.name; })).slice(0, 5);
    Store.set('recent', recent);
    mainMap.follow(); mainMap.zoomBy = 0;
    Nav.start(place);
    Weather.update([Vehicle.state.lon, Vehicle.state.lat], place);
    go('map');
  }

  // ---- Spotify login/logout ----
  function deviceRow(d) {
    var pinned = Spotify.preferred() === d.id;
    return { title: d.name + (d.active ? ' • spiller nu' : ''), side: pinned ? 'Valgt' : 'Vælg',
      color: pinned ? '#1db954' : null,
      action: function () { Spotify.setPref(d.id); toast('Musik afspilles på ' + d.name); back(); } };
  }
  function spotifyTap() {
    if (typeof Spotify === 'undefined' || !Spotify.configured()) return toast('Spotify er ikke sat op');
    if (!Spotify.connected()) return Spotify.login();
    // Connected: let the user choose which device plays (e.g. the tablet), and log out.
    openList('Afspil på', function (done) {
      Spotify.devices(function (ds) {
        var rows = ds.map(deviceRow);
        if (!rows.length) rows.push({ title: 'Ingen enheder fundet', side: 'Åbn Spotify-appen', action: function () {} });
        rows.push({ title: 'Log ud af Spotify', color: '#e5383b', action: function () { ask('Log ud af Spotify?', 'Log ud', 'Behold', function () { Spotify.logout(); location.reload(); }); } });
        done(rows);
      });
    });
  }

  // ---- input ----
  // Fixed buttons carry data-do="name:argument"; rows made here carry a function.
  function activate(e) {
    var d = e.action ? null : e.getAttribute('data-do').split(':');
    if (e.action) e.action();
    else if (d[0] === 'go') go(d[1]);
    else if (d[0] === 'mapTile') { if (Nav.dest) go('map'); else destinations(); }
    else if (d[0] === 'hjem') goHome();
    else if (d[0] === 'music') Music[d[1]]();
    else if (d[0] === 'spotify') spotifyTap();
    else if (d[0] === 'list') openList(LISTS[d[1]][0], LISTS[d[1]][1]);
    else if (d[0] === 'search') openSearch(d[1]);
    else if (d[0] === 'back') back();
    else if (d[0] === 'menu') mapMenu();
    else if (d[0] === 'zoom') mainMap.zoom(+d[1]);
    else if (d[0] === 'follow') mainMap.follow();
    else if (d[0] === 'reset') ask('Vil du nulstille turen?', 'Nulstil', 'Behold', function () { Vehicle.resetTrip(); });
    render();
  }
  // cw, ccw, left, right, up, down, press, back, home, music, nav
  function input(name) {
    var by = { cw: 1, ccw: -1 }[name], tilt = { left: [1, 0], right: [-1, 0], up: [0, 1], down: [0, -1] }[name];
    if (name === 'home' || name === 'music') return go(name);
    if (name === 'nav') return go('map');
    if (name === 'back') {
      if (question) return closeAsk();
      if (menu) return menu.parent ? menu.parent() : closeMenu();
      if (page === 'map' && (mainMap.free || mainMap.overview)) return mainMap.follow();
      return back();
    }
    if (page === 'map' && !menu && !question) {
      if (name === 'press') mapMenu();
      else if (by) mainMap.zoom(by);
      else mainMap.pan(tilt[0] * 110, tilt[1] * 110);
      return render();
    }
    if (name === 'press') return activate(current());
    if (by) turnFocus(by); else tiltFocus(name);
  }

  // Touch and mouse: a short touch presses, a longer movement drags the map or a list.
  var drag = null, dragged = false;
  function up(e, test) { while (e && e !== document && !test(e)) e = e.parentNode; return e && e !== document ? e : null; }
  function down(e, x, y) {
    dragged = false;
    if (e === $('map')) drag = { x: x, y: y, move: function (dx, dy) { mainMap.pan(dx, dy); } };
    else if ((e = up(e, function (n) { return /scroll/.test(n.className); }))) drag = { x: x, y: y, move: function (dx, dy) { e.scrollTop -= dy; } };
  }
  function move(x, y) {
    if (!drag) return;
    if (!dragged && Math.abs(x - drag.x) + Math.abs(y - drag.y) < 12) return;
    dragged = true;
    drag.move(x - drag.x, y - drag.y);
    drag.x = x; drag.y = y;
  }
  document.addEventListener('mousedown', function (ev) { down(ev.target, ev.clientX, ev.clientY); });
  document.addEventListener('mousemove', function (ev) { move(ev.clientX, ev.clientY); });
  document.addEventListener('mouseup', function () { drag = null; });
  document.addEventListener('touchstart', function (ev) { down(ev.target, ev.touches[0].clientX, ev.touches[0].clientY); });
  document.addEventListener('touchmove', function (ev) { move(ev.touches[0].clientX, ev.touches[0].clientY); });
  document.addEventListener('touchend', function () { drag = null; });
  document.addEventListener('click', function (ev) {
    var e;
    if (dragged) { dragged = false; return; }
    if (up(ev.target, function (n) { return n.id === 'bar-home'; })) return go('home');
    e = up(ev.target, function (n) { return n.action || (n.getAttribute && n.getAttribute('data-do')); });
    if (question && !up(ev.target, function (n) { return n.id === 'ask'; })) return;
    if (menu && !question && !up(ev.target, function (n) { return n.id === 'menu'; })) return closeMenu();
    if (!e) return;
    if (/\bitem\b/.test(e.className)) setFocus(e);
    activate(e);
  });

  // ---- drawing the text parts ----
  function playIcon(id, playing) {
    if ($(id).playing === playing) return;
    $(id).playing = playing;
    $(id).innerHTML = '<svg viewBox="0 0 48 48"><path d="' + (playing ? 'M13 10h8v28h-8zM27 10h8v28h-8z' : 'M14 8v32l26-16z') + '"/></svg>';
  }
  function active(id, on, name) { name = ' ' + (name || 'active'); var e = $(id), c = e.className.replace(name, '') + (on ? name : ''); if (e.className !== c) e.className = c; }
  function turnPanel(icon, a, b, c) {
    var p = Nav.progress, guide = icon === (p && p.next), near = guide && p.toNext < 300, then, lane;
    show('turn-near', near);
    if (near) $('turn-near').firstChild.style.width = p.toNext / 3 + '%';
    active('turn', near && p.toNext < 100, 'near');
    lane = guide && p.toNext < 800 && icon.lanes && !/^ro/.test(icon.type) && icon.lanes.length < 8 && icon.lanes.some(function (l) { return !l.valid; }) ? icon : null;
    show('turn-lanes', lane);
    if (lane && $('turn-lanes').step !== lane) { $('turn-lanes').step = lane; $('turn-lanes').innerHTML = lanes(lane); }
    then = icon === AHEAD ? p.next : guide ? p.then : null;
    show('turn-then', then);
    if (then && $('turn-then').step !== then) {
      $('turn-then').step = then;
      $('turn-then').innerHTML = arrow(then);
      $('turn-then').appendChild(document.createTextNode('Derefter: ' + then.text.charAt(0).toLowerCase() + then.text.slice(1)));
    }
    text('turn-dist', a); text('turn-what', b); text('turn-road', c);
    if ($('turn-icon').step !== icon) { $('turn-icon').step = icon; $('turn-icon').innerHTML = arrow(icon); }
  }
  var PIN = { type: 'arrive', modifier: '' }, REROUTE = { type: 'reroute', modifier: '' }, AHEAD = { type: 'turn', modifier: 'straight' };

  function render() {
    var v = Vehicle.state, p = Nav.progress, on = Nav.status === 'active' && p, speed = Math.round(v.speed), trip = Vehicle.trip(), drive = Vehicle.drive(), m = Music.now();
    var weather = Weather.from('here', Date.now(), 5), arrival = on ? Date.now() + p.seconds * 1000 : 0, there;
    var next = on && (Nav.waiting ? 'Uden for ruten' : Nav.rerouting ? 'Finder ny rute' : metres(p.toNext) + ': ' + p.next.text);
    text('bar-clock', clock(new Date()));
    text('bar-temp', weather ? weather[0].temp + '°' : '');
    text('bar-net', Net.offline ? 'Ingen forbindelse' : '');
    text('bar-turn', on && page !== 'map' && page !== 'home' ? next : '');

    if (page === 'home') {
      text('home-map-title', on ? next : Nav.status === 'arrived' ? 'Du er fremme' : Nav.status === 'error' ? 'Ingen rute endnu' : Nav.dest ? 'Finder rute' : 'Hvor skal du hen?');
      text('home-map-sub', on ? Nav.dest.name + ', ' + clock(new Date(Date.now() + p.seconds * 1000)) : Nav.dest ? Nav.dest.name : 'Vælg en destination');
      text('home-track', m.track.title); text('home-artist', m.track.artist);
      playIcon('home-play', m.playing);
      // On a route, the weather that matters is the one you will arrive in.
      there = on && Weather.from('there', arrival, 4);
      text('home-where', there ? 'Ved ankomst' : 'Vejret her');
      sky('home-weather', (there || weather || [{}])[0].kind);
      text('home-temp', there || weather ? (there || weather)[0].temp + '°' : '');
      text('home-advice', there || weather ? Weather.advice(there || weather.slice(0, 4)) : 'Henter vejret');
    }
    if (page === 'map') {
      text('bar-title', Nav.dest ? Nav.dest.name.slice(0, 34) : 'Kort');
      show('turn', Nav.status !== 'idle');
      show('trip-strip', on && !Nav.rerouting && !Nav.waiting);
      if (mainMap.overview && v.speed > 5 && Date.now() - overviewAt > OVERVIEW_MS) mainMap.follow();
      show('btn-follow', mainMap.free || (mainMap.overview && on));
      if (mainMap.free && v.speed > 5 && Date.now() - mainMap.free.at > FOLLOW_AGAIN_MS) mainMap.follow();
      $('map-speed').firstChild.textContent = speed;
      if (on && Nav.waiting) turnPanel(REROUTE, metres(p.off), 'fra ruten', 'Venter på forbindelse');
      else if (on && Nav.rerouting) turnPanel(REROUTE, 'Ny rute', 'Finder en ny vej', '');
      else if (on) {
        if (p.toNext > 3000 && p.next.type !== 'arrive') turnPanel(AHEAD, metres(p.toNext), 'Fortsæt ligeud', p.road);
        else turnPanel(p.next, metres(p.toNext), p.next.text, p.next.type === 'arrive' ? Nav.dest.name : p.next.road);
        text('eta', clock(new Date(Date.now() + p.seconds * 1000)));
        text('left', duration(p.seconds) + ', ' + metres(p.metres));
      } else if (Nav.dest) {
        turnPanel(PIN, Nav.status === 'arrived' ? 'Fremme' : Nav.status === 'error' ? 'Ingen rute' : 'Finder rute', Nav.dest.name, Nav.status === 'error' ? 'Prøver igen om lidt' : '');
      }
    }
    if (page === 'music') {
      text('track-title', m.track.title); text('track-artist', m.track.artist);
      text('t-now', length(m.at)); text('t-end', length(m.track.length));
      $('progress').firstChild.style.width = m.at / m.track.length * 100 + '%';
      playIcon('ctl-play', m.playing);
      active('ctl-shuffle', m.shuffle); active('ctl-like', m.track.liked);
      if (typeof Spotify !== 'undefined') text('spotify-btn', Spotify.connected() ? 'Spotify ✓' : 'Spotify');
      drawRecent();
    }
    ensureCover('cover', m.track); ensureCover('home-cover', m.track);
    var ck = m.track && (m.track.uri || m.track.id);
    if (coverShown !== ck) { coverShown = ck; Music.cover($('cover'), m.track); Music.cover($('home-cover'), m.track); }
    if (page === 'car') {
      there = on && Weather.from('there', arrival, 5);
      text('car-where', there ? 'Vejret ved ' + Nav.dest.name + ', fra ankomst' : 'Vejret her');
      drawHours(there || weather);
      text('trip-break', duration(drive.seconds));
      text('break-label', drive.seconds > 7200 ? 'Tid til en pause' : 'uden pause');
      text('trip-km', number(trip.metres / 1000, 1) + ' km'); text('trip-time', duration(trip.seconds));
      text('trip-avg', trip.seconds ? Math.round(trip.metres / trip.seconds * 3.6) + ' km/t' : '0 km/t');
      show('car-fuel', v.fuel !== null);
      if (v.fuel !== null) { $('fuel-bar').firstChild.style.width = v.fuel / v.tank * 100 + '%'; text('fuel-text', Math.round(v.fuel) + ' af ' + v.tank + ' liter'); }
    }
  }
  function drawRecent() {
    var lists = Music.recent(), key = lists.map(function (p) { return p.id; }).join();
    if (recentShown === key) return;
    recentShown = key;
    $('recent').innerHTML = '';
    lists.forEach(function (p) {
      var e = el('item playlist', p.name, function () { Music.play(p.tracks, 0, p); });
      e.style.backgroundColor = e.style.borderColor = p.color;
      $('recent').appendChild(e);
    });
    if (page === 'music') setFocus(current());
  }
  function sky(id, kind) {
    if ($(id).kind === kind) return;
    $(id).kind = kind; $(id).innerHTML = kind ? Weather.icon(kind) : '';
  }
  function drawHours(hours) {
    var box = $('hours'), key = hours ? hours.map(function (h) { return [h.time, h.temp, h.rain, h.kind].join(); }).join() : '';
    if (box.key === key) return;
    box.key = key;
    box.innerHTML = '';
    if (!hours) return box.appendChild(el('empty', 'Henter vejret'));
    hours.forEach(function (h) {
      var e = document.createElement('div'), t = document.createElement('span'), i = document.createElement('div'), b = document.createElement('b'), r = document.createElement('span');
      e.className = 'hour';
      t.textContent = 'kl. ' + new Date(h.time).getHours(); i.innerHTML = Weather.icon(h.kind);
      b.textContent = h.temp + '°'; r.textContent = h.rain >= 0.1 ? number(h.rain, 1) + ' mm' : h.kind === 'rain' ? 'lidt regn' : 'tørt';
      e.appendChild(t); e.appendChild(i); e.appendChild(b); e.appendChild(r); box.appendChild(e);
    });
  }

  // ---- start ----
  '1234567890'.split('').concat('qwertyuiopåasdfghjklæøzxcvbnm'.split('')).forEach(function (ch, i) {
    var e = el('item key', ch.toUpperCase(), function () { type(ch); });
    if (i === 10 || i === 21 || i === 32) e.style.clear = 'left';
    $('keys').appendChild(e);
  });
  [['Slet', 'del', 9], ['Mellemrum', ' ', -1], ['Søg', 'go', -1]].forEach(function (k) {
    var e = el('item key' + (k[2] < 0 ? ' wide' : ''), k[0], function () { type(k[1]); });
    if (k[2] < 0) $('keys').appendChild(e);
    else $('keys').insertBefore(e, $('keys').childNodes[k[2] + 1]);
  });
  Nav.onmessage = toast;
  MapView.headingUp = Store.get('headingUp', true);
  updateNight();
  Weather.update([Vehicle.state.lon, Vehicle.state.lat], null);
  setInterval(function () { Music.tick(); render(); }, 250);
  setInterval(function () {
    updateNight();
    Weather.update([Vehicle.state.lon, Vehicle.state.lat], Nav.dest);
    Vehicle.save();
    Store.set('route', Nav.dest && Nav.status !== 'arrived' ? { dest: Nav.dest, time: Date.now() } : null);
  }, 5000);
  var frame = window.requestAnimationFrame || function (fn) { setTimeout(fn, 50); };
  (function loop() {
    var start = Date.now(), cost;
    if (page === 'map') { fitCanvas(mainMap); mainMap.draw(); }
    if (page === 'home') { fitCanvas(homeMap); homeMap.draw(); }
    // On a slow screen, leave two thirds of the time for everything else.
    cost = Date.now() - start;
    if (cost > 8) setTimeout(loop, cost * 2); else frame(loop);
  })();
  go('home');
  resume(Store.get('route', null));
  if (typeof Spotify !== 'undefined') { Spotify.onmessage = toast; Spotify.init(function (ok) { if (ok) Music.playlists(function () {}); }); }
  if (typeof Channel !== 'undefined') Channel.listen(receive);

  function resume(r) {
    if (r && Date.now() - r.time < RESUME_MS) ask('Fortsæt til ' + r.dest.name + '?', 'Fortsæt', 'Nej tak', function () { navigate(r.dest); }, true);
  }
  // A destination shared from a phone: { name, lat, lon }
  function receive(place) {
    if (Nav.status !== 'active') { navigate(place); return toast('Destination modtaget fra telefonen'); }
    ask('Ny destination fra telefonen: ' + place.name, 'Skift rute', 'Behold rute', function () { navigate(place); });
  }

  return {
    input: input,
    page: function () { return page; },
    type: type,
    receive: receive
  };
})();
