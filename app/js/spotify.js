// Spotify as a remote control. Logs in with PKCE (no secret, no server). Playback happens on
// whatever device runs Spotify (e.g. the tablet's Spotify app); this app shows what's playing,
// controls it, and browses the user's library. Runs on a tablet browser, so modern JS is fine.
var Spotify = (function () {
  var CID = (window.CONFIG && CONFIG.spotify && CONFIG.spotify.clientId) || '';
  var SCOPE = 'user-read-playback-state user-modify-playback-state user-read-currently-playing ' +
    'playlist-read-private playlist-read-collaborative user-library-read user-library-modify user-read-recently-played';
  var AUTH = 'https://accounts.spotify.com/authorize', TOKEN = 'https://accounts.spotify.com/api/token';
  var COLORS = ['#a8432c', '#23695f', '#3b4f86', '#8a3a68', '#8a5a14', '#4d4478', '#7c2f36', '#2f5f7a'];

  var tok = null, player = null, polling = false, liked = {};
  var onmessage = function () {};

  try { tok = JSON.parse(localStorage.getItem('spotify.tok')); } catch (e) { tok = null; }
  function save() { try { localStorage.setItem('spotify.tok', JSON.stringify(tok)); } catch (e) {} }
  function drop() { tok = null; try { localStorage.removeItem('spotify.tok'); } catch (e) {} }
  // Always resolve to the canonical ".../app/" so it matches the registered redirect URI whether the
  // installed app launches at ".../app", ".../app/" or ".../app/index.html".
  function redirectUri() {
    var p = location.pathname.replace(/index\.html$/, '');
    if (p.charAt(p.length - 1) !== '/') p += '/';
    return location.origin + p;
  }

  // ---- PKCE login ----
  function rand(n) {
    var a = new Uint8Array(n); crypto.getRandomValues(a);
    return btoa(String.fromCharCode.apply(null, a)).replace(/[^A-Za-z0-9]/g, '').slice(0, n);
  }
  function b64url(buf) {
    return btoa(String.fromCharCode.apply(null, new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  async function challenge(v) { return b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v))); }

  async function authUrl() {
    var v = rand(72);
    localStorage.setItem('spotify.verifier', v);
    return AUTH + '?client_id=' + CID + '&response_type=code&redirect_uri=' + encodeURIComponent(redirectUri()) +
      '&code_challenge_method=S256&code_challenge=' + (await challenge(v)) + '&scope=' + encodeURIComponent(SCOPE);
  }
  async function login() { if (CID) location.href = await authUrl(); }

  async function form(body) {
    var r = await fetch(TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body });
    if (!r.ok) throw new Error('token ' + r.status);
    return r.json();
  }
  async function exchange(code) {
    var v = localStorage.getItem('spotify.verifier') || '';
    var j = await form('grant_type=authorization_code&code=' + encodeURIComponent(code) +
      '&redirect_uri=' + encodeURIComponent(redirectUri()) + '&client_id=' + CID + '&code_verifier=' + encodeURIComponent(v));
    tok = { access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in - 60) * 1000 };
    save(); localStorage.removeItem('spotify.verifier');
  }
  async function refresh() {
    if (!tok || !tok.refresh) throw new Error('no refresh');
    var j;
    try { j = await form('grant_type=refresh_token&refresh_token=' + encodeURIComponent(tok.refresh) + '&client_id=' + CID); }
    catch (e) { drop(); throw e; }
    tok.access = j.access_token; tok.exp = Date.now() + (j.expires_in - 60) * 1000;
    if (j.refresh_token) tok.refresh = j.refresh_token;
    save();
  }

  // ---- API ----
  async function api(path, opts) {
    if (!tok) throw new Error('no token');
    if (Date.now() > tok.exp) await refresh();
    opts = opts || {};
    var r = await fetch('https://api.spotify.com/v1' + path, {
      method: opts.method || 'GET',
      headers: Object.assign({ Authorization: 'Bearer ' + tok.access }, opts.headers || {}),
      body: opts.body
    });
    if (r.status === 401) { await refresh(); return api(path, opts); }
    if (r.status === 204 || r.status === 202) return null;
    if (!r.ok) throw new Error('api ' + r.status);
    var t = await r.text();
    return t ? JSON.parse(t) : null;
  }

  function colorFor(s) { var h = 0, i; s = s || ''; for (i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) & 0xffff; return COLORS[h % COLORS.length]; }
  function mapTrack(it) {
    if (!it) return null;
    var imgs = (it.album && it.album.images) || [];
    return {
      id: it.id, uri: it.uri, title: it.name || 'Ukendt',
      artist: (it.artists || []).map(function (a) { return a.name; }).join(', '),
      length: Math.round((it.duration_ms || 0) / 1000),
      art: (imgs[1] || imgs[0] || {}).url || null,
      liked: it.id ? !!liked[it.id] : false
    };
  }
  function mapList(p) {
    var imgs = p.images || [];
    return { id: p.id, uri: p.uri, name: p.name, color: colorFor(p.name), art: (imgs[0] || {}).url || null,
      count: p.tracks ? p.tracks.total : 0, tracks: null };
  }

  // ---- player state (polled) ----
  async function checkLiked(t) {
    if (!t || !t.id || liked[t.id] !== undefined) return;
    try { var a = await api('/me/tracks/contains?ids=' + t.id); if (a) { liked[t.id] = !!a[0]; if (player && player.track && player.track.id === t.id) player.track.liked = liked[t.id]; } }
    catch (e) {}
  }
  async function poll() {
    try {
      var s = await api('/me/player');
      if (s && s.item) {
        var t = mapTrack(s.item);
        player = { track: t, at: (s.progress_ms || 0) / 1000, playing: !!s.is_playing, shuffle: !!s.shuffle_state,
          device: s.device && s.device.name, source: { name: (s.context && s.context.type) ? 'Spotify' : 'Spotify' },
          queue: [t], polledAt: Date.now(), noDevice: false };
        checkLiked(t);
      } else {
        player = { track: null, playing: false, noDevice: true, polledAt: Date.now() };
      }
    } catch (e) { /* keep last state */ }
  }
  function startPoll() { if (polling) return; polling = true; poll(); setInterval(poll, 4000); }

  function state() {
    if (!player || !player.track) return player;
    var at = player.at + (player.playing ? (Date.now() - player.polledAt) / 1000 : 0);
    return { track: player.track, at: Math.min(at, player.track.length), playing: player.playing,
      shuffle: player.shuffle, queue: player.queue, source: player.source, noDevice: false };
  }

  // ---- controls ----
  function soon() { setTimeout(poll, 500); }
  function act(p) { return p.then(soon, function (e) {
    if (('' + e).indexOf('404') >= 0) onmessage('Åbn Spotify på en enhed og start en sang');
    else onmessage('Spotify svarede ikke'); soon();
  }); }
  function toggle() {
    if (player) { player.playing = !player.playing; player.polledAt = Date.now(); }
    act(api(player && !player.playing ? '/me/player/pause' : '/me/player/play', { method: 'PUT' }));
  }
  function next() { act(api('/me/player/next', { method: 'POST' })); }
  function prev() { act(api('/me/player/previous', { method: 'POST' })); }
  function shuffle() { var s = !(player && player.shuffle); if (player) player.shuffle = s; act(api('/me/player/shuffle?state=' + s, { method: 'PUT' })); }
  function toggleLike() {
    var t = player && player.track; if (!t || !t.id) return;
    var now = !t.liked; t.liked = now; liked[t.id] = now;
    act(api('/me/tracks?ids=' + t.id, { method: now ? 'PUT' : 'DELETE' }));
  }
  // Playback happens on a Spotify "device" (a running Spotify app). This app is the remote.
  var prefDev = (function () { try { return localStorage.getItem('spotify.dev') || null; } catch (e) { return null; } })();
  function devices(cb) {
    api('/me/player/devices').then(function (r) {
      cb(((r && r.devices) || []).map(function (d) { return { id: d.id, name: d.name, type: d.type, active: !!d.is_active }; }));
    }, function () { cb([]); });
  }
  // Where to play: the device the user pinned (if it's online), else the active one, else the only one.
  function pickDevice(cb) {
    api('/me/player/devices').then(function (r) {
      var ds = (r && r.devices) || [];
      var pref = prefDev && ds.filter(function (d) { return d.id === prefDev; })[0];
      var active = ds.filter(function (d) { return d.is_active; })[0];
      cb((pref || active || (ds.length === 1 ? ds[0] : null)) || null);
    }, function () { cb(null); });
  }
  function setPref(id) {
    prefDev = id; try { localStorage.setItem('spotify.dev', id); } catch (e) {}
    act(api('/me/player', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ device_ids: [id], play: false }) }));
  }
  function playOnDevice(body) {
    pickDevice(function (id) {
      if (!id) { onmessage('Åbn Spotify-appen på tabletten, så kan du styre den herfra'); return; }
      act(api('/me/player/play?device_id=' + id, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
    });
  }
  function playContext(uri, offset) { playOnDevice({ context_uri: uri, offset: { position: offset || 0 } }); }
  function playTracks(uris, offset) { playOnDevice({ uris: uris.slice(0, 50), offset: { position: offset || 0 } }); }

  // ---- library loaders (callback style, to match the rest of the app) ----
  function playlists(cb) {
    api('/me/playlists?limit=50').then(function (r) { cb(((r && r.items) || []).filter(Boolean).map(mapList)); }, function () { cb([]); });
  }
  function playlistTracks(p, cb) {
    if (p.tracks) return cb(p.tracks);
    api('/playlists/' + p.id + '/tracks?limit=100&fields=items(track(id,uri,name,artists(name),duration_ms,album(images)))').then(function (r) {
      var t = ((r && r.items) || []).map(function (i) { return mapTrack(i && i.track); }).filter(Boolean);
      p.tracks = t; cb(t);
    }, function () { cb([]); });
  }
  function likedTracks(cb) {
    api('/me/tracks?limit=50').then(function (r) {
      cb(((r && r.items) || []).map(function (i) { var t = i && mapTrack(i.track); if (t) { t.liked = true; liked[t.id] = true; } return t; }).filter(Boolean));
    }, function () { cb([]); });
  }
  function recentTracks(cb) {
    api('/me/player/recently-played?limit=20').then(function (r) {
      var seen = {}, out = [];
      ((r && r.items) || []).forEach(function (i) { var t = mapTrack(i.track); if (t && !seen[t.uri]) { seen[t.uri] = 1; out.push(t); } });
      cb(out);
    }, function () { cb([]); });
  }
  function queue(cb) {
    api('/me/player/queue').then(function (r) {
      var cur = r && r.currently_playing ? [mapTrack(r.currently_playing)] : [];
      var q = cur.concat(((r && r.queue) || []).map(mapTrack)).filter(Boolean);
      cb({ tracks: q, source: { name: 'Kø' } });
    }, function () { cb({ tracks: [], source: { name: 'Kø' } }); });
  }
  function search(q, cb) {
    api('/search?type=track,playlist&limit=10&q=' + encodeURIComponent(q)).then(function (r) {
      cb({ tracks: ((r && r.tracks && r.tracks.items) || []).map(mapTrack).filter(Boolean),
        playlists: ((r && r.playlists && r.playlists.items) || []).filter(Boolean).map(mapList) });
    }, function () { cb({ tracks: [], playlists: [] }); });
  }

  // ---- startup: finish a login redirect, then begin polling ----
  async function init(done) {
    var p = new URLSearchParams(location.search);
    if (p.get('code')) { try { await exchange(p.get('code')); } catch (e) {} history.replaceState({}, '', redirectUri()); }
    else if (p.get('error')) { history.replaceState({}, '', redirectUri()); }
    if (tok) startPoll();
    if (done) done(!!tok);
  }

  return {
    connected: function () { return !!tok; },
    configured: function () { return !!CID; },
    login: login, logout: drop, init: init,
    set onmessage(fn) { onmessage = fn || function () {}; },
    state: state,
    toggle: toggle, next: next, prev: prev, shuffle: shuffle, toggleLike: toggleLike,
    playContext: playContext, playTracks: playTracks,
    devices: devices, setPref: setPref, preferred: function () { return prefDev; },
    playlists: playlists, playlistTracks: playlistTracks, liked: likedTracks, recent: recentTracks, queue: queue, search: search
  };
})();
