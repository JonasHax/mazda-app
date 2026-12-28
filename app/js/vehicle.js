// Everything the app knows about the car. The simulator calls Vehicle.update() now;
// in the car, the GPS reader will call the same function.
var Vehicle = (function () {
  var BREAK_S = 15 * 60;             // a stop this long counts as a break
  var state = { lon: 12.56794, lat: 55.67594, heading: 322, speed: 0, fuel: null, tank: 44 };
  var last = null, trip = Store.get('trip', null) || { metres: 0, seconds: 0 };
  var drive = Store.get('drive', null) || { seconds: 0, stopped: 0, saved: Date.now() };

  drive.stopped += (Date.now() - drive.saved) / 1000;       // time with the ignition off

  // patch.time is in milliseconds. speed is km/h, fuel is litres.
  function update(patch) {
    var key, dt;
    for (key in patch) if (patch.hasOwnProperty(key)) state[key] = patch[key];
    if (last !== null && state.time > last) {
      dt = (state.time - last) / 1000;
      if (drive.stopped >= BREAK_S) drive.seconds = 0;
      if (state.speed > 0.5) {
        trip.seconds += dt; trip.metres += state.speed / 3.6 * dt;
        drive.seconds += dt; drive.stopped = 0;
      } else drive.stopped += dt;
    }
    last = state.time;
    Nav.update([state.lon, state.lat]);
  }
  return {
    state: state, update: update,
    trip: function () { return trip; },
    drive: function () { return drive; },
    resetTrip: function () { trip = { metres: 0, seconds: 0 }; },
    save: function () { drive.saved = Date.now(); Store.set('trip', trip); Store.set('drive', drive); }
  };
})();
