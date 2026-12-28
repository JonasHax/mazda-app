# Running it on a tablet or phone

The app is a normal web app, so the simplest, zero-risk way to use it in the car is a dedicated
screen — a cheap Android tablet or an old phone — instead of the car's own unit. Nothing is installed
in the car, and the factory system stays untouched.

## One-time setup on the tablet

1. Open the app's web address in the tablet's browser (Chrome on Android, Safari on iOS):
   **https://jonashax.github.io/mazda-app/app/**  (live a minute or two after the first push).
2. Add it to the home screen:
   - **Android/Chrome:** menu → *Add to Home screen* → *Install*.
   - **iPhone/Safari:** Share → *Add to Home Screen*.
3. Open it from the new icon. It runs **full-screen**, with no browser bars, and the app's own
   files are cached so it still opens without signal (the map and music still need internet).

## In the car

- **Mount** the tablet in landscape in a vent or suction holder.
- **Power** from the 12V socket (the car has one next to the USB/AUX panel).
- **Internet:** turn on your phone's hotspot, or use the tablet's own SIM.
- **Sound:** pair the tablet to the car over **Bluetooth**, or use the **AUX** jack. Spotify then
  plays through the car speakers while the app shows the controls.
- **Navigation:** search for a destination on the app itself, or (once built) send one from a phone.

## Why this instead of the car's screen

The 2015 unit can't safely run a modern web app: the only framework for custom apps on it is
abandoned, can't show a live map or stream music, and has no trustworthy installer. A tablet runs
this exact app, unchanged, today — see the notes in the repo history.
