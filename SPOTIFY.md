# Connecting Spotify

The app logs in to Spotify with PKCE — no server, and **no Client Secret** (never put the secret
in this project). The Client ID is already set in `app/config.js`. Two short setup steps remain,
both on Spotify's side.

## 1. Add the redirect URI

1. Go to <https://developer.spotify.com/dashboard> and open your app (Client ID `8a48eb6e…`).
2. **Settings → Redirect URIs** → add exactly:
   ```
   https://jonashax.github.io/mazda-app/app/
   ```
   (Optional, for testing on your PC: also add `http://127.0.0.1:8123/app/`.)
3. Save.

## 2. Let both of you log in

While the app is in development mode, Spotify only allows users you list (up to 25).

1. In the dashboard: **User Management** → add the Spotify account email for anyone who will use
   it in the car (your girlfriend's, and your own if it isn't the owner).
2. The owner account needs **Spotify Premium** — control and playback need it. Your Premium Family
   covers both of you.

## Using it

1. On the tablet, open the app → **Musik** → tap **Spotify** → log in and approve.
2. Playback happens on whatever device is running Spotify. Open the **Spotify app on the tablet**
   and start any song once; from then on the car app's play/pause/skip/shuffle/like, your
   playlists, liked songs, search and "now playing" all control it. Sound goes out over the
   tablet's Bluetooth/AUX link to the car, same as everything else.
3. If you tap play and nothing happens, the app will say "Åbn Spotify på en enhed og start en
   sang" — that just means no device is active yet. Start a track in Spotify once and retry.

Until you log in, the Music page plays sample tracks so the app is still usable.
