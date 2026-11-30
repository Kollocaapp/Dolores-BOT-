"use client";

// État de connexion. Le panel n'affiche des données qu'au niveau « aal2 » (2FA validée),
// le même niveau que la base exige pour toute lecture.

import type { User } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { supabase } from "./supabase";

export type AuthState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "enroll"; user: User }
  | { status: "challenge"; user: User; factorId: string }
  | { status: "ready"; user: User }
  | { status: "error"; message: string };

type AuthContextValue = {
  state: AuthState;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Erreur inattendue.";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading" });

  const refresh = useCallback(async () => {
    try {
      const sb = supabase();
      const {
        data: { session },
      } = await sb.auth.getSession();
      if (!session) {
        setState({ status: "signed-out" });
        return;
      }
      const { data: level, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
      if (error) throw error;
      if (level.currentLevel === "aal2") {
        setState({ status: "ready", user: session.user });
        return;
      }
      const { data: factors, error: factorError } = await sb.auth.mfa.listFactors();
      if (factorError) throw factorError;
      const verified = factors.totp.find((f) => f.status === "verified");
      setState(
        verified
          ? { status: "challenge", user: session.user, factorId: verified.id }
          : { status: "enroll", user: session.user },
      );
    } catch (error) {
      setState({ status: "error", message: errorMessage(error) });
    }
  }, []);

  useEffect(() => {
    void refresh();
    let unsubscribe = () => {};
    try {
      // Ne jamais appeler Supabase directement dans ce rappel : on diffère.
      const { data } = supabase().auth.onAuthStateChange(() => {
        setTimeout(() => void refresh(), 0);
      });
      unsubscribe = () => data.subscription.unsubscribe();
    } catch {
      // Configuration absente : l'état « error » est déjà affiché par refresh().
    }
    return unsubscribe;
  }, [refresh]);

  const signOut = useCallback(async () => {
    await supabase().auth.signOut();
    setState({ status: "signed-out" });
  }, []);

  return <AuthContext.Provider value={{ state, refresh, signOut }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth doit être utilisé dans AuthProvider");
  return value;
}
