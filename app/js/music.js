// Music. Uses real Spotify when logged in (see spotify.js); otherwise plays sample data so the
// app is usable offline and before Spotify is connected. The rest of the app calls the same
// methods either way; the loaders (playlists, liked, queue, tracksOf, search) call back, because
// Spotify is online.
var Music = (function () {
  function onSpot() { return typeof Spotify !== 'undefined' && Spotify.connected(); }

  // ---- sample data ----
  var T = [
    ['Kystvejen', 'Havnelys', 214], ['Andet gear', 'Pendlerne', 187], ['Lav sol', 'Ida Vang', 241], ['Kilometer 200', 'Nordgående', 263],
    ['Vinduerne nede', 'Ida Vang', 198], ['Rasteplads', 'Pendlerne', 176], ['Viskerblade', 'Langsomt Signal', 232], ['Gadelygter', 'Havnelys', 255],
    ['Hjemme klokken ni', 'Nordgående', 209], ['Højere', 'Papirkroner', 191], ['Omkvædet igen', 'Papirkroner', 204], ['En gang til', 'Pendlerne', 222],
    ['Storebælt', 'Nordgående', 248], ['Fredag eftermiddag', 'Papirkroner', 183], ['Regn på taget', 'Langsomt Signal', 271], ['Grøn bølge', 'Pendlerne', 169],
    ['Sidste færge', 'Havnelys', 236], ['Morgenkaffe', 'Ida Vang', 178], ['Tom motorvej', 'Langsomt Signal', 302], ['Bagsædet', 'Papirkroner', 195]
  ].map(function (t, i) { return { id: i, title: t[0], artist: t[1], length: t[2], liked: i % 4 === 0 }; });
  var playlists = [
    ['Morgentur', '#a8432c', [0, 1, 2, 17, 15, 4]], ['Roadtrip', '#23695f', [3, 4, 5, 12, 18, 11, 13]], ['Regnvejr', '#3b4f86', [6, 7, 8, 14, 18]],
    ['Syng med', '#8a3a68', [9, 10, 11, 13, 19]], ['Fredag', '#8a5a14', [13, 9, 15, 19, 4]], ['Sen aften', '#4d4478', [18, 14, 7, 16]],
    ['Dansk favorit', '#7c2f36', [16, 0, 12, 2, 8, 10]], ['Motorvej', '#2f5f7a', [12, 3, 18, 11, 1]]
  ].map(function (p, i) { return { id: i, name: p[0], color: p[1], tracks: p[2].map(function (n) { return T[n]; }) }; });
  var recent = [0, 1, 2, 3];
  var queue = playlists[0].tracks, source = playlists[0], index = 0, at = 48, playing = true, shuffle = false, last = Date.now();
  var spotRecent = [];   // cached Spotify playlists for the home strip

  function colorOf(track) {
    if (track && track.color) return track.color;
    var p = playlists.filter(function (l) { return l.tracks.indexOf(track) >= 0; })[0];
    return p ? p.color : '#43464a';
  }
  function skip(n) {
    if (shuffle && n > 0 && queue.length > 1) index = (index + 1 + Math.floor(Math.random() * (queue.length - 1))) % queue.length;
    else index = (index + n + queue.length) % queue.length;
    at = 0;
  }
  function samplePlay(tracks, i, from) {
    queue = tracks; index = i; source = from || null; at = 0; playing = true;
    if (from && from.id !== undefined) recent = [from.id].concat(recent.filter(function (r) { return r !== from.id; })).slice(0, 4);
  }

  var EMPTY = { id: '_none', title: 'Ingen afspilning', artist: 'Tryk på en playliste for at starte', length: 1, liked: false, art: null };
  var WAIT = { id: '_wait', title: 'Spotify', artist: 'Forbinder…', length: 1, liked: false, art: null };

  // ---- cover art: real album image when available, else coloured arcs ----
  var imgs = {};
  function drawArt(canvas, url) {
    var c = canvas.getContext('2d'), w = canvas.width, h = canvas.height, img = imgs[url];
    if (!img) { img = imgs[url] = new Image(); img.src = url; }
    if (img.complete && img.naturalWidth) { try { c.drawImage(img, 0, 0, w, h); } catch (e) {} return; }
    c.fillStyle = '#2a2d31'; c.fillRect(0, 0, w, h);
    img.onload = function () { try { c.drawImage(img, 0, 0, w, h); } catch (e) {} };
  }
  function drawArcs(canvas, track) {
    var c = canvas.getContext('2d'), s = canvas.width, i, id = track && typeof track.id === 'number' ? track.id : 0, n = id % 3;
    c.fillStyle = colorOf(track); c.fillRect(0, 0, s, canvas.height);
    for (i = 5; i > 0; i--) {
      c.beginPath(); c.arc(s * [0.2, 0.8, 0.5][n], s * [1, 0.9, 0.1][n], s * i * 0.17, 0, 7);
      c.fillStyle = i % 2 ? 'rgba(255,240,220,0.22)' : 'rgba(0,0,0,0.2)'; c.fill();
    }
  }

  return {
    same: function (a, b) { return !!(a && b && (a === b || (a.uri && a.uri === b.uri))); },

    // Sync, cached: the home strip reads this every frame.
    recent: function () { return onSpot() ? spotRecent : recent.map(function (i) { return playlists[i]; }); },

    // Async loaders.
    playlists: function (cb) { if (onSpot()) Spotify.playlists(function (ps) { spotRecent = ps.slice(0, 4); cb(ps); }); else cb(playlists); },
    liked: function (cb) { if (onSpot()) Spotify.liked(cb); else cb(T.filter(function (t) { return t.liked; })); },
    queue: function (cb) { if (onSpot()) Spotify.queue(cb); else { var n = queue; cb({ tracks: n, source: source || { name: 'Kø' } }); } },
    tracksOf: function (p, cb) { if (onSpot()) Spotify.playlistTracks(p, cb); else cb(p.tracks); },
    search: function (q, cb) {
      if (onSpot()) { Spotify.search(q, cb); return; }
      q = q.toLowerCase();
      cb({ tracks: T.filter(function (t) { return (t.title + ' ' + t.artist).toLowerCase().indexOf(q) >= 0; }),
        playlists: playlists.filter(function (p) { return p.name.toLowerCase().indexOf(q) >= 0; }) });
    },

    tick: function () {
      if (onSpot()) return;
      var now = Date.now();
      if (playing) at += (now - last) / 1000;
      last = now;
      if (at >= queue[index].length) skip(1);
    },
    now: function () {
      if (onSpot()) {
        var s = Spotify.state();
        if (s && s.track) return { track: s.track, index: 0, queue: s.queue || [s.track], source: s.source || {}, at: s.at, playing: s.playing, shuffle: s.shuffle };
        return { track: s === null ? WAIT : EMPTY, index: 0, queue: [EMPTY], source: {}, at: 0, playing: false, shuffle: false };
      }
      return { track: queue[index], index: index, queue: queue, source: source, at: at, playing: playing, shuffle: shuffle };
    },
    play: function (tracks, i, from) {
      if (onSpot()) {
        if (from && from.uri) Spotify.playContext(from.uri, i);
        else Spotify.playTracks((tracks || []).map(function (t) { return t.uri; }).filter(Boolean), i);
        return;
      }
      samplePlay(tracks, i, from);
    },
    toggle: function () { if (onSpot()) Spotify.toggle(); else playing = !playing; },
    next: function () { if (onSpot()) Spotify.next(); else skip(1); },
    prev: function () { if (onSpot()) Spotify.prev(); else if (at > 4) at = 0; else skip(-1); },
    shuffle: function () { if (onSpot()) Spotify.shuffle(); else shuffle = !shuffle; },
    like: function () { if (onSpot()) Spotify.toggleLike(); else queue[index].liked = !queue[index].liked; },

    cover: function (canvas, track) {
      if (track && track.art) drawArt(canvas, track.art);
      else drawArcs(canvas, track);
    }
  };
})();
