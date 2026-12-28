// Sample music. Spotify will replace the data here; the rest of the app only uses the returned functions.
var Music = (function () {
  // title, artist, seconds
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

  function colorOf(track) { var p = playlists.filter(function (l) { return l.tracks.indexOf(track) >= 0; })[0]; return p ? p.color : '#43464a'; }
  function skip(n) {
    if (shuffle && n > 0 && queue.length > 1) index = (index + 1 + Math.floor(Math.random() * (queue.length - 1))) % queue.length;
    else index = (index + n + queue.length) % queue.length;
    at = 0;
  }
  function play(tracks, i, from) {
    queue = tracks; index = i; source = from || null; at = 0; playing = true;
    if (from && from.id !== undefined) recent = [from.id].concat(recent.filter(function (r) { return r !== from.id; })).slice(0, 4);
  }
  return {
    playlists: playlists,
    recent: function () { return recent.map(function (i) { return playlists[i]; }); },
    liked: function () { return T.filter(function (t) { return t.liked; }); },
    tick: function () {
      var now = Date.now();
      if (playing) at += (now - last) / 1000;
      last = now;
      if (at >= queue[index].length) skip(1);
    },
    now: function () { return { track: queue[index], index: index, queue: queue, source: source, at: at, playing: playing, shuffle: shuffle }; },
    play: play,
    toggle: function () { playing = !playing; },
    next: function () { skip(1); },
    prev: function () { if (at > 4) at = 0; else skip(-1); },
    shuffle: function () { shuffle = !shuffle; },
    like: function () { queue[index].liked = !queue[index].liked; },
    // Calls back with tracks and playlists, as an online search will.
    search: function (q, done) {
      q = q.toLowerCase();
      done({
        tracks: T.filter(function (t) { return (t.title + ' ' + t.artist).toLowerCase().indexOf(q) >= 0; }),
        playlists: playlists.filter(function (p) { return p.name.toLowerCase().indexOf(q) >= 0; })
      });
    },
    // Placeholder cover: a few arcs in the playlist's colour.
    cover: function (canvas, track) {
      var c = canvas.getContext('2d'), s = canvas.width, i, n = track.id % 3;
      c.fillStyle = colorOf(track); c.fillRect(0, 0, s, s);
      for (i = 5; i > 0; i--) {
        c.beginPath(); c.arc(s * [0.2, 0.8, 0.5][n], s * [1, 0.9, 0.1][n], s * i * 0.17, 0, 7);
        c.fillStyle = i % 2 ? 'rgba(255,240,220,0.22)' : 'rgba(0,0,0,0.2)'; c.fill();
      }
    }
  };
})();
