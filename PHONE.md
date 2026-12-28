# Sending destinations from a phone

Open **https://jonashax.github.io/mazda-app/phone/** on either phone (yours or your girlfriend's),
add it to the home screen, search an address, and tap it to send it to the car's screen. The car
either starts the route or, if one is already running, asks whether to switch.

There are two modes.

## Same browser (works now, no setup)

If the phone page and the car app are open in the **same browser on the same device**, sending
works instantly over local storage — nothing to configure. Good for trying it out on your PC
(the end-to-end test used this).

## Across devices: phone → tablet (one-time Firebase setup)

To send from a phone to the tablet, they need a tiny shared mailbox online. A free Firebase
Realtime Database does this with no server and no SDK — the car polls it, the phone writes to it.

1. Go to <https://console.firebase.google.com> → **Add project** (any name; Analytics optional).
2. **Build → Realtime Database → Create database** → pick a Europe location → start in **test
   mode**.
3. Copy the database URL — it looks like
   `https://your-project-default-rtdb.europe-west1.firebasedatabase.app`.
4. Put it in `app/config.js`:
   ```js
   firebase: { databaseURL: 'https://your-project-default-rtdb.europe-west1.firebasedatabase.app' }
   ```
5. In **Realtime Database → Rules**, allow just the channel path:
   ```json
   { "rules": { "channels": { ".read": true, ".write": true } } }
   ```
6. Keep the same `pairCode` in `app/config.js` on both the car app and the phone page (it's the
   same file, so this is automatic). Treat the code like a shared password — pick a non-obvious
   one, since anyone who knows the URL and code could send a destination. It's only ever a
   destination, so the risk is low.
7. Commit and push. The phone page footer will then show "Parret med bilen".

## How it works

The phone writes `{ place, ts }` to `channels/<pairCode>` in the database. The car app polls that
every few seconds and, on a newer timestamp, calls its "destination received" handler — the same
one the built-in simulator uses. No personal data leaves the two devices beyond the destination
you pick.

## Sharing straight from Maps (Android)

After adding the phone page to the home screen, it shows up in the Android share sheet:

1. In **Google Maps** (or any app), open a place → **Share**.
2. Pick **Til bilen** from the share sheet.
3. The page opens with that place ready — tap it to send to the car.

It reads coordinates straight from the shared link when they're there, and otherwise looks the
place up by name. The URL is cleaned afterwards, so nothing lingers in the address bar.

**iPhone:** iOS/Safari does not support share targets, so "Til bilen" will not appear in the iOS
share sheet. On an iPhone, search the address in the app instead, or in Maps use **Share → Copy**
and paste it into the search box. Searching and sending work fully on iPhone; only the one-tap
share sheet entry is Android-only.
