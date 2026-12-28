# Mazda app

A custom app for the Mazda Connect screen in a 2015 Mazda 2 (firmware 56.00.513 EU N), with Home, Map, Music and Trip and weather pages. The car screen is in Danish.
It runs in a PC simulator and as a full-screen web app on a tablet or phone (see TABLET.md). Nothing here installs anything in the car.

## Run it

Double-click `start.cmd`, or run `node server.js` and open http://localhost:8123. Needs Node.js, no packages.

## Layout

| Folder | What |
|---|---|
| `app/` | The app for the car. Plain ES5 JavaScript and simple CSS at 800x480, because the car's browser is old. |
| `simulator/` | PC only: pretends to be the car, the knob and the phone. |

The simulator talks to the app through `App.input()`, `App.receive()`, `Vehicle.update()` and `Net.blocked`. In the car, the real knob, phone and GPS will call the same functions.

## Services

Map tiles come from openstreetmap.org, routes from the OSRM demo server and place search from Nominatim, all based on OpenStreetMap. Weather comes from Open-Meteo.
They are fine for trying this out. They are donated services, so check their usage rules, and probably move to a paid or self-hosted one, before daily use.

## Not real yet

- Music is sample data, with no sound. Spotify is not connected.
- Position, speed and fuel are simulated. Whether the car exposes its fuel level is unknown.
- No live traffic, voice guidance or stored offline maps.
- The phone panel stands in for a page that sends destinations from Android or iPhone. That page is not built.
- Browser version, 800x480 resolution, internet access, drawing speed and local storage are untested in the car.

## Spotify and the phone page

- **Spotify** — the music page controls your real Spotify (now playing, play/pause/skip, your
  playlists, liked songs, search) once you log in. Two small setup steps in SPOTIFY.md.
- **Send from a phone** — open the `phone/` page on a phone to search an address and send it to
  the car's screen. Works same-browser out of the box; across devices after the Firebase setup in
  PHONE.md.
