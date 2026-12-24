import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from "firebase/auth";
import { auth, googleProvider } from "../lib/firebase";
import {
  ensureUserProfile,
  getUserProfile,
  getUserSettings,
  saveUserSettings,
  updateUserProfile,
} from "../lib/firestore";
import { AcademicLevel, CitationStyle, UserProfile, UserSettings } from "../types/academic";
import { checkIsAdminUser } from "../lib/adminFirestore";

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  settings: UserSettings | null;
  authReady: boolean;
  emailVerified: boolean;
  isAdmin: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  sendPasswordRecovery: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  saveProfileChanges: (updates: {
    displayName: string;
    institution: string;
    department: string;
    academicLevel: AcademicLevel;
    preferredCitation: CitationStyle;
    bio: string;
  }) => Promise<void>;
  saveSettingsChanges: (
    updates: Omit<UserSettings, "ownerId" | "updatedAt">
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function mapAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || "";
  switch (code) {
    case "auth/popup-closed-by-user":
      return "Sign-in window was closed before completing.";
    case "auth/popup-blocked":
      return "Your browser blocked the sign-in popup. Please allow popups for this site.";
    case "auth/operation-not-allowed":
      return "Email/Password sign-in is not enabled yet in Firebase Console. Use Continue with Google, or enable Email/Password under Authentication > Sign-in method.";
    case "auth/email-already-in-use":
      return "An account already exists with this email address.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/weak-password":
      return "Password must be at least 6 characters long.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Incorrect email or password. Please check your credentials or reset your password.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment before trying again.";
    default:
      return err instanceof Error ? err.message : "Authentication failed. Please try again.";
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authReady, setAuthReady] = useState(false);

  const hydrateUserData = useCallback(async (firebaseUser: User) => {
    if (!firebaseUser.emailVerified) {
      setProfile(null);
      setSettings(null);
      setIsAdmin(false);
      return;
    }
    try {
      const [prof, adminFlag] = await Promise.all([
        ensureUserProfile({
          uid: firebaseUser.uid,
          displayName: firebaseUser.displayName || firebaseUser.email?.split("@")[0] || "Scholar",
          email: firebaseUser.email || "",
          photoURL: firebaseUser.photoURL || "",
        }),
        checkIsAdminUser(firebaseUser.uid, firebaseUser.email, firebaseUser.emailVerified),
      ]);
      setProfile(prof);
      setIsAdmin(adminFlag);
      const userPrefs = await getUserSettings(firebaseUser.uid);
      setSettings(userPrefs);
    } catch (err) {
      console.error("Failed to load user profile/settings:", err);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        await hydrateUserData(firebaseUser);
      } else {
        setProfile(null);
        setSettings(null);
        setIsAdmin(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [hydrateUserData]);

  const signInWithGoogle = useCallback(async () => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await hydrateUserData(cred.user);
    } catch (err) {
      throw new Error(mapAuthError(err));
    }
  }, [hydrateUserData]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        await hydrateUserData(cred.user);
      } catch (err) {
        throw new Error(mapAuthError(err));
      }
    },
    [hydrateUserData]
  );

  const registerWithEmail = useCallback(
    async (name: string, email: string, password: string) => {
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(cred.user, { displayName: name.trim() });
        await sendEmailVerification(cred.user);
        setUser(cred.user);
      } catch (err) {
        throw new Error(mapAuthError(err));
      }
    },
    []
  );

  const sendPasswordRecovery = useCallback(async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      throw new Error(mapAuthError(err));
    }
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) throw new Error("Not signed in.");
    try {
      await sendEmailVerification(auth.currentUser);
    } catch (err) {
      throw new Error(mapAuthError(err));
    }
  }, []);

  const refreshVerificationStatus = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await reload(auth.currentUser);
    const updated = auth.currentUser;
    setUser(updated);
    if (updated.emailVerified) {
      await hydrateUserData(updated);
      return true;
    }
    return false;
  }, [hydrateUserData]);

  const logout = useCallback(async () => {
    await signOut(auth);
    setUser(null);
    setProfile(null);
    setSettings(null);
    setIsAdmin(false);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!auth.currentUser || !auth.currentUser.emailVerified) return;
    const fresh = await getUserProfile(auth.currentUser.uid);
    if (fresh) setProfile(fresh);
  }, []);

  const saveProfileChanges = useCallback(
    async (updates: {
      displayName: string;
      institution: string;
      department: string;
      academicLevel: AcademicLevel;
      preferredCitation: CitationStyle;
      bio: string;
    }) => {
      if (!auth.currentUser) throw new Error("Not signed in.");
      await updateUserProfile(auth.currentUser.uid, updates);
      await refreshProfile();
    },
    [refreshProfile]
  );

  const saveSettingsChanges = useCallback(
    async (updates: Omit<UserSettings, "ownerId" | "updatedAt">) => {
      if (!auth.currentUser) throw new Error("Not signed in.");
      await saveUserSettings(auth.currentUser.uid, updates);
      setSettings({
        ownerId: auth.currentUser.uid,
        ...updates,
        updatedAt: new Date(),
      });
    },
    []
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        settings,
        authReady,
        emailVerified: Boolean(user?.emailVerified),
        isAdmin,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        sendPasswordRecovery,
        resendVerificationEmail,
        refreshVerificationStatus,
        logout,
        refreshProfile,
        saveProfileChanges,
        saveSettingsChanges,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
