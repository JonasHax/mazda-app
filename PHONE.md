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
