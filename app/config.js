// Settings you fill in. Safe to keep in a public repo: these are all public values.
var CONFIG = {
  spotify: {
    // Your Spotify app's Client ID (developer.spotify.com). The Client Secret is NOT needed
    // and must never go here - this app logs in with PKCE, which uses no secret.
    clientId: '8a48eb6e483b448cb90d6e80ffc6594d'
  },

  // Links the phone page to the car app so a destination can be sent between devices.
  // Pick any word; use the same one on both. Treat it as a shared password.
  pairCode: 'mazda-haxnet',

  // To send destinations from one device to another (phone -> tablet), paste the
  // databaseURL of a free Firebase Realtime Database here (see PHONE.md). Leave it null and
  // sending still works between two tabs of the same browser, just not across devices.
  firebase: null
  // Example once set up:
  // firebase: { databaseURL: 'https://your-project-default-rtdb.europe-west1.firebasedatabase.app' }
};
