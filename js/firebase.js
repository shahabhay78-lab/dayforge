import { initializeApp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js";
import { initializeFirestore, doc, setDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-firestore.js";
import { getMessaging, getToken, isSupported as isMessagingSupported } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-messaging.js";

const firebaseConfig = {
  apiKey: "AIzaSyAfufQjtSc7jTFm2teWJpsNRyrXZhsZYVQ",
  authDomain: "dayforge-8223f.firebaseapp.com",
  projectId: "dayforge-8223f",
  storageBucket: "dayforge-8223f.firebasestorage.app",
  messagingSenderId: "487263279486",
  appId: "1:487263279486:web:8bd341cf1aeb929c39bb2f"
};

// Public VAPID key from Firebase Console > Project Settings > Cloud Messaging >
// Web configuration > "Generate key pair". Safe to keep in source (it's public,
// unlike the admin service-account key used server-side in api/send-due-notifications.js).
const VAPID_PUBLIC_KEY = "BNGnsvAG2SQ_EtYvg-4vYeMz_f7MP2UxYDeByHZHXXkbTR0aqmCQM7sQMwZeQneLGsODk0lz3qQ8OOkOIJ3C91U";

const app      = initializeApp(firebaseConfig);
const auth     = getAuth(app);

// Force long-polling to bypass strict mobile firewalls or adblockers blocking WebSockets
const db = initializeFirestore(app, {
  experimentalForceLongPolling: true
});

const provider = new GoogleAuthProvider();

// Register the service worker once here (module loads before the page body's
// scripts run), and reuse this same registration for FCM's getToken() below —
// avoids needing a separate firebase-messaging-sw.js file.
const swRegistration = ('serviceWorker' in navigator)
  ? navigator.serviceWorker.register('sw.js').catch((e) => { console.warn('SW registration failed:', e); return null; })
  : Promise.resolve(null);

let currentUser         = null;
let unsubscribeSnapshot = null;
let isSyncingToLocal    = false;

// Detect mobile browser
function isMobile() {
  return /Android|iPhone|iPad|iPod|Opera Mini|IEMobile|Mobile/i.test(navigator.userAgent);
}

let pendingWrites = 0;
window.addEventListener('beforeunload', (e) => {
  if (pendingWrites > 0) {
    e.preventDefault();
    e.returnValue = 'Syncing data to cloud... Please wait a moment!';
  }
});

export const FirebaseSync = {

  init(onLoginStatusChange) {
    // Handle redirect result first (mobile sign-in comes back here)
    getRedirectResult(auth).then((result) => {
      if (result && result.user) {
        console.log('DayForge: redirect sign-in successful');
      }
    }).catch((error) => {
      if (error.code !== 'auth/no-auth-event') {
        console.error('Redirect sign-in error:', error);
      }
    });

    onAuthStateChanged(auth, async (user) => {
      currentUser = user;
      if (user) {
        onLoginStatusChange(true, user);
        this.startListening();
        // If notification permission was already granted (e.g. returning
        // user), (re)register this device's push token now that we know who
        // to associate it with.
        if (('Notification' in window) && Notification.permission === 'granted') {
          this.registerPushToken();
        }
      } else {
        onLoginStatusChange(false, null);
        if (unsubscribeSnapshot) unsubscribeSnapshot();
      }
    });
  },

  // Register this device for real push notifications (works with the app
  // fully closed). Requires the user to be signed in — the backend cron
  // job only knows about users who have a Firestore doc, so a local-only
  // (not signed in) user still gets the existing in-page notifications but
  // not push ones. Call after Notification permission has been granted.
  async registerPushToken() {
    // TEMP DEBUG: on-screen alerts so push-registration failures are visible
    // without needing remote console access from a phone. Remove once push
    // notifications are confirmed working end to end.
    if (!currentUser) { alert('DayForge debug: registerPushToken skipped — not signed in'); return null; }
    if (VAPID_PUBLIC_KEY.startsWith('REPLACE_WITH')) {
      alert('DayForge debug: VAPID key not configured');
      return null;
    }
    try {
      const supported = await isMessagingSupported();
      if (!supported) { alert('DayForge debug: Firebase Messaging not supported on this browser'); return null; }
      const registration = await swRegistration;
      if (!registration) { alert('DayForge debug: service worker registration unavailable'); return null; }
      const messaging = getMessaging(app);
      const token = await getToken(messaging, { vapidKey: VAPID_PUBLIC_KEY, serviceWorkerRegistration: registration });
      if (!token) { alert('DayForge debug: getToken returned empty'); return null; }
      if (window.Storage) window.Storage.setState({ fcmToken: token });
      alert('DayForge debug: token registered OK (' + token.slice(0, 12) + '…)');
      return token;
    } catch (e) {
      alert('DayForge debug: push token registration failed — ' + (e && e.message ? e.message : e));
      return null;
    }
  },

  async login() {
    try {
      // Always try popup first (best UX, less prone to ITP blocking)
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error('Login failed', error);
      
      // If browser blocked the popup, fallback to redirect
      if (error.code === 'auth/popup-blocked') {
        console.log('Popup blocked, falling back to redirect...');
        await signInWithRedirect(auth, provider);
      } else if (error.code === 'auth/unauthorized-domain') {
        alert('This domain is not authorized. Please contact support.');
      } else if (error.code !== 'auth/popup-closed-by-user') {
        alert('Login failed: ' + error.message);
      }
    }
  },

  async logout() {
    await signOut(auth);
    // Do NOT clear localStorage — keep local data safe on device
    location.reload();
  },

  // On login: push ALL local df_ keys to Firestore (local is always source of truth)
  async pushAllLocalData() {
    if (!currentUser) return;
    try {
      const payload = {};
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('df_')) {
          payload[key] = localStorage.getItem(key);
        }
      }
      
      if (Object.keys(payload).length > 0) {
        const userRef = doc(db, 'users', currentUser.uid);
        const uploadPromise = setDoc(userRef, payload, { merge: true });
        const timeoutPromise = new Promise((resolve, reject) => setTimeout(() => reject(new Error('timeout')), 15000));
        await Promise.race([uploadPromise, timeoutPromise]);
        
        console.log(`DayForge: pushed ${Object.keys(payload).length} local keys to cloud via SDK`);
      }
    } catch (e) {
      console.error('Failed to push local data to cloud', e);
      throw e;
    }
  },

  // Push a single key change to Firestore (called by storage.js on every write)
  async pushData(key, value) {
    if (!currentUser || isSyncingToLocal) return;
    try {
      pendingWrites++;
      const userRef = doc(db, 'users', currentUser.uid);
      await setDoc(userRef, { [key]: JSON.stringify(value) }, { merge: true });
    } catch (e) {
      console.error('Failed to sync to cloud', e);
    } finally {
      pendingWrites--;
    }
  },

  // Listen for changes from OTHER devices
  // SAFE MERGE: never overwrite existing local data — only fill in missing keys
  startListening() {
    if (!currentUser) return;
    const userRef = doc(db, 'users', currentUser.uid);

    unsubscribeSnapshot = onSnapshot(userRef, (docSnap) => {
      if (!docSnap.exists()) return;

      const data  = docSnap.data();
      let changed = false;

      isSyncingToLocal = true;
      for (const [key, jsonString] of Object.entries(data)) {
        const localStr = localStorage.getItem(key);
        if (localStr !== jsonString) {
          // SAFE MERGE: Check if local is newer than remote before blindly overwriting
          try {
            const localObj = JSON.parse(localStr);
            const remoteObj = JSON.parse(jsonString);
            if (localObj && remoteObj && localObj._ts && remoteObj._ts) {
              if (localObj._ts > remoteObj._ts) {
                // Local is newer! (Likely due to a dropped/aborted push). Re-push to cloud.
                FirebaseSync.pushData(key, localObj);
                continue; // Skip overwriting local
              }
            }
          } catch(e) {}

          localStorage.setItem(key, jsonString);
          changed = true;
        }
      }
      isSyncingToLocal = false;

      if (changed) {
        console.log('DayForge: pulled updates from cloud');
        window.dispatchEvent(new CustomEvent('dayforge-sync', { detail: { source: 'remote' } }));
      }
    });
  }
};

window.FirebaseSync = FirebaseSync;
