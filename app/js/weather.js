// Forecast where the car is and at the destination, from open-meteo.com.
var Weather = (function () {
  var REFRESH_MS = 30 * 60000, RETRY_MS = 60000, MOVED_M = 15000;
  var spots = { here: null, there: null };          // { p, time, tried, hours }

  function load(name, p) {
    var s = spots[name], now = Date.now(), xhr;
    if (s && Geo.dist(s.p, p) > MOVED_M) s = null;
    if (s && (now - s.time < REFRESH_MS || now - s.tried < RETRY_MS)) return;
    s = spots[name] = s || { p: p, time: 0, hours: null };
    s.tried = now;
    if (Net.blocked) return;
    xhr = new XMLHttpRequest();
    // Two decimals is about a kilometre, plenty for weather.
    xhr.open('GET', 'https://api.open-meteo.com/v1/forecast?latitude=' + p[1].toFixed(2) + '&longitude=' + p[0].toFixed(2) +
      '&hourly=temperature_2m,precipitation,weather_code,wind_speed_10m,is_day&timeformat=unixtime&forecast_days=3&wind_speed_unit=ms');
    xhr.timeout = 15000;
    xhr.onload = function () {
      var h;
      try { h = JSON.parse(xhr.responseText).hourly; } catch (e) { return; }
      if (!h) return;
      s.hours = h.time.map(function (t, i) {
        return { time: t * 1000, temp: Math.round(h.temperature_2m[i]), rain: h.precipitation[i], kind: kind(h.weather_code[i], h.is_day[i]), wind: Math.round(h.wind_speed_10m[i]) };
      });
      s.time = Date.now();
    };
    xhr.send();
  }
  function kind(code, day) {
    if (code >= 95) return 'thunder';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if (code >= 51) return 'rain';
    if (code >= 45) return 'fog';
    if (code === 3) return 'cloud';
    if (code >= 1) return day ? 'partly' : 'cloud';
    return day ? 'sun' : 'moon';
  }
  var CLOUD = 'M14 37a8 8 0 0 1 0-16 11 11 0 0 1 21-1 8.5 8.5 0 0 1 0 17z', HIGH = 'M14 29a7 7 0 0 1 0-14 10 10 0 0 1 20-1 7.5 7.5 0 0 1 0 15z';
  var SHAPES = {
    sun: 'M24 16a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM24 5v4M24 39v4M5 24h4M39 24h4M10.5 10.5l3 3M34.5 34.5l3 3M10.5 37.5l3-3M34.5 13.5l3-3',
    moon: 'M31 8a17 17 0 1 0 9 25A15 15 0 0 1 31 8z',
    partly: CLOUD + 'M10 15a8 8 0 0 1 12-5M14 2v1M4 8l1 1M2 18h1',
    cloud: CLOUD, fog: HIGH + 'M8 36h32M13 43h22',
    rain: HIGH + 'M15 35l-3 8M25 35l-3 8M35 35l-3 8',
    snow: HIGH + 'M14 37v.1M24 37v.1M34 37v.1M19 43v.1M29 43v.1',
    thunder: HIGH + 'M26 31l-6 8h7l-5 7'
  };
  return {
    TEXT: { sun: 'Sol', moon: 'Klart', partly: 'Let skyet', cloud: 'Overskyet', fog: 'Tåge', rain: 'Regn', snow: 'Sne', thunder: 'Torden' },
    icon: function (k) { return '<svg viewBox="0 0 48 48"><path class="line" d="' + SHAPES[k] + '"/></svg>'; },
    update: function (car, dest) {
      load('here', car);
      if (dest) load('there', [dest.lon, dest.lat]);
    },
    // The next n hours from a time, or null before the forecast has arrived.
    from: function (name, time, n) {
      var s = spots[name], out;
      if (!s || !s.hours) return null;
      out = s.hours.filter(function (h) { return h.time > time - 3600000; }).slice(0, n);
      return out.length ? out : null;
    },
    // The one thing worth telling a driver about these hours.
    advice: function (hours) {
      var i, h;
      function at(h, i) { return i ? ' kl. ' + new Date(h.time).getHours() : ' nu'; }
      for (i = 0; i < hours.length; i++) if (hours[i].temp <= 2) return 'Risiko for glat vej' + at(hours[i], i);
      for (i = 0; i < hours.length; i++) {
        h = hours[i];
        if (h.kind === 'thunder' || h.kind === 'snow' || h.kind === 'fog') return Weather.TEXT[h.kind] + at(h, i);
        if (h.wind >= 14) return 'Hård vind' + at(h, i);
      }
      for (i = 0; i < hours.length; i++) if (hours[i].rain >= 0.2) return 'Regn' + at(hours[i], i);
      for (i = 0; i < hours.length; i++) if (hours[i].kind === 'rain') return 'Lidt regn' + at(hours[i], i);
      return 'Tørt de næste timer';
    }
  };
})();
