import { getApp, getApps, initializeApp } from "firebase/app";
import { getAnalytics, isSupported } from "firebase/analytics";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { getDatabase } from "firebase/database";

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId && firebaseConfig.appId
);

export const isRealtimeDbConfigured = Boolean(isFirebaseConfigured && firebaseConfig.databaseURL);

// Reuse existing Firebase app instance so HMR / multiple imports never initialize Firebase twice.
// Guard initialization when VITE_FIREBASE_* env vars are absent so the app still renders cleanly.
let app = null;
let auth = null;
let rtdb = null;
let googleProvider = null;

if (isFirebaseConfigured) {
  try {
    app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    auth = getAuth(app);
    rtdb = isRealtimeDbConfigured ? getDatabase(app) : null;
    googleProvider = new GoogleAuthProvider();
    googleProvider.setCustomParameters({ prompt: "select_account" });

    if (typeof window !== "undefined" && firebaseConfig.measurementId) {
      isSupported()
        .then((supported) => {
          if (supported && app) {
            getAnalytics(app);
          }
        })
        .catch(() => {});
    }
  } catch (err) {
    console.warn("Firebase initialization skipped:", err?.message || err);
  }
}

export { auth, rtdb, googleProvider };

export default app;
