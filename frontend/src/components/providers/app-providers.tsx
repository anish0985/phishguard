"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes";

import { apiFetch, refreshAccessToken, setAccessToken } from "@/lib/api-client";
import type { ThemeChoice, User } from "@/types/api";

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  setSession: (token: string | null, user: User | null) => void;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  isLoading: true,
  setSession: () => {},
  refreshUser: async () => {},
  logout: async () => {},
});

interface EffectsContextValue {
  reduceEffects: boolean;
  prefersReducedMotion: boolean;
  hasWebGL: boolean;
  shouldUse2DFallback: boolean;
  setReduceEffects: (value: boolean) => Promise<void>;
}

const EffectsContext = createContext<EffectsContextValue>({
  reduceEffects: false,
  prefersReducedMotion: false,
  hasWebGL: true,
  shouldUse2DFallback: false,
  setReduceEffects: async () => {},
});

function detectWebGL(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl2") ||
          canvas.getContext("webgl") ||
          canvas.getContext("experimental-webgl")),
    );
  } catch {
    return false;
  }
}

function InnerStateProviders({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [reduceEffectsState, setReduceEffectsState] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [hasWebGL, setHasWebGL] = useState(true);
  const [isLowPower, setIsLowPower] = useState(false);
  const { setTheme } = useTheme();

  useEffect(() => {
    const storedReduce = window.localStorage.getItem("phishguard_reduce_effects");
    if (storedReduce === "true") {
      setReduceEffectsState(true);
    }
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mq.matches);
    const onMqChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener("change", onMqChange);

    setHasWebGL(detectWebGL());
    const cores = navigator.hardwareConcurrency ?? 4;
    setIsLowPower(cores <= 2);

    return () => mq.removeEventListener("change", onMqChange);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle(
      "reduce-effects",
      reduceEffectsState || prefersReducedMotion,
    );
  }, [reduceEffectsState, prefersReducedMotion]);

  const syncUserPreferencesToClient = useCallback(
    (u: User | null) => {
      if (!u) return;
      const serverTheme = (u.preferences?.theme ?? u.theme ?? "system") as ThemeChoice;
      setTheme(serverTheme);
      if (typeof u.preferences?.reduce_effects === "boolean") {
        setReduceEffectsState(u.preferences.reduce_effects);
        window.localStorage.setItem(
          "phishguard_reduce_effects",
          String(u.preferences.reduce_effects),
        );
      }
    },
    [setTheme],
  );

  const refreshUser = useCallback(async () => {
    try {
      const me = await apiFetch<User>("/users/me");
      setUser(me);
      syncUserPreferencesToClient(me);
    } catch {
      setUser(null);
    }
  }, [syncUserPreferencesToClient]);

  useEffect(() => {
    let active = true;
    (async () => {
      const tok = await refreshAccessToken();
      if (!active) return;
      if (tok) {
        await refreshUser();
      }
      if (active) setIsLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [refreshUser]);

  const setSession = useCallback(
    (token: string | null, nextUser: User | null) => {
      setAccessToken(token);
      setUser(nextUser);
      syncUserPreferencesToClient(nextUser);
    },
    [syncUserPreferencesToClient],
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch("/auth/logout", { method: "POST", skipAuthRefresh: true });
    } catch {
      // ignore network failure on logout
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  const setReduceEffects = useCallback(
    async (value: boolean) => {
      setReduceEffectsState(value);
      window.localStorage.setItem("phishguard_reduce_effects", String(value));
      if (user) {
        try {
          await apiFetch("/users/me/preferences", {
            method: "PATCH",
            body: JSON.stringify({ reduce_effects: value }),
          });
        } catch {
          // keep local toggle responsive even if offline
        }
      }
    },
    [user],
  );

  const shouldUse2DFallback =
    !hasWebGL || prefersReducedMotion || reduceEffectsState || isLowPower;

  return (
    <AuthContext.Provider value={{ user, isLoading, setSession, refreshUser, logout }}>
      <EffectsContext.Provider
        value={{
          reduceEffects: reduceEffectsState,
          prefersReducedMotion,
          hasWebGL,
          shouldUse2DFallback,
          setReduceEffects,
        }}
      >
        {children}
      </EffectsContext.Provider>
    </AuthContext.Provider>
  );
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      storageKey="phishguard-theme"
    >
      <InnerStateProviders>{children}</InnerStateProviders>
    </NextThemesProvider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

export function useEffects() {
  return useContext(EffectsContext);
}
