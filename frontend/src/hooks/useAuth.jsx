import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth";
import { auth, googleProvider, isFirebaseConfigured } from "../firebase";
import { api, getStoredToken, setStoredToken } from "../services/api";
import { syncUserLoginProfile } from "../services/realtimeDb";

const AuthContext =
  globalThis.__ACN_AUTH_CONTEXT__ || (globalThis.__ACN_AUTH_CONTEXT__ = createContext(null));

function mapFirebaseAuthError(err) {
  const code = err?.code || "";
  if (code === "auth/popup-closed-by-user") {
    return "Google sign-in popup was closed before finishing.";
  }
  if (code === "auth/popup-blocked") {
    return "Your browser blocked the Google sign-in popup. Please allow popups and try again.";
  }
  if (code === "auth/cancelled-popup-request") {
    return "Another Google sign-in attempt is already in progress.";
  }
  if (code === "auth/unauthorized-domain") {
    const host = typeof window !== "undefined" && window.location?.hostname ? window.location.hostname : "this domain";
    return `Domain "${host}" is not authorized in Firebase Console -> Authentication -> Settings -> Authorized domains.`;
  }
  if (code === "auth/operation-not-allowed") {
    return "Google Sign-In is not enabled in Firebase Console -> Authentication -> Sign-in method.";
  }
  return err?.message || "Google sign-in failed. Please try again.";
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [firebaseUid, setFirebaseUid] = useState(auth?.currentUser?.uid || null);
  const [loading, setLoading] = useState(true);

  const loadUser = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await api.me();
      setUser(me);
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUser();
  }, [loadUser]);

  useEffect(() => {
    if (!auth) return () => {};
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUid(fbUser?.uid || null);
    });
    return () => unsubscribe();
  }, []);

  const login = async (email, password) => {
    const res = await api.login({ email, password });
    setStoredToken(res.access_token);
    setUser(res.user);
    return res.user;
  };

  const loginWithGoogle = async () => {
    if (!isFirebaseConfigured || !auth || !googleProvider) {
      throw new Error("Firebase web configuration is missing in environment variables.");
    }
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const fbUser = result.user;
      setFirebaseUid(fbUser.uid);
      const idToken = await fbUser.getIdToken();
      const res = await api.firebaseLogin({
        id_token: idToken,
        full_name: fbUser.displayName || "",
        photo_url: fbUser.photoURL || "",
      });
      setStoredToken(res.access_token);
      setUser(res.user);
      // Sync Realtime DB profile in the background so it never stalls login navigation.
      syncUserLoginProfile(fbUser, res.user).catch(() => {});
      return res.user;
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    }
  };

  const register = async (fullName, email, password) => {
    const res = await api.register({ full_name: fullName, email, password });
    setStoredToken(res.access_token);
    setUser(res.user);
    return res.user;
  };

  const logout = () => {
    if (auth) {
      signOut(auth).catch(() => {});
    }
    setFirebaseUid(null);
    setStoredToken(null);
    setUser(null);
  };

  const refreshUser = async () => {
    try {
      const me = await api.me();
      setUser(me);
    } catch {
      // keep existing state if transient error
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        firebaseUid,
        loading,
        login,
        loginWithGoogle,
        register,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
