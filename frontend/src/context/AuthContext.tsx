import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { api, getToken, setToken, ApiError } from "../api/client";

export interface AuthUserInfo {
  id: string;
  email: string;
  display_name: string;
}

interface AuthContextValue {
  user: AuthUserInfo | null;
  loading: boolean;
  hasFamily: boolean | null; // null = unknown yet
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName: string) => Promise<void>;
  logout: () => void;
  refreshFamilyStatus: () => Promise<void>;
  setHasFamily: (v: boolean) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUserInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasFamily, setHasFamilyState] = useState<boolean | null>(null);

  const bootstrap = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const res = await api.get<{ user: AuthUserInfo }>("/api/auth/me");
      setUser(res.user);
      try {
        await api.get("/api/families/me");
        setHasFamilyState(true);
      } catch (e) {
        setHasFamilyState(false);
      }
    } catch {
      setToken(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    bootstrap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.post<{ token: string; user: AuthUserInfo }>("/api/auth/login", {
      email,
      password,
    });
    setToken(res.token);
    setUser(res.user);
    try {
      await api.get("/api/families/me");
      setHasFamilyState(true);
    } catch {
      setHasFamilyState(false);
    }
  }, []);

  const register = useCallback(async (email: string, password: string, displayName: string) => {
    const res = await api.post<{ token: string; user: AuthUserInfo }>("/api/auth/register", {
      email,
      password,
      display_name: displayName,
    });
    setToken(res.token);
    setUser(res.user);
    setHasFamilyState(false);
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    setHasFamilyState(null);
  }, []);

  const refreshFamilyStatus = useCallback(async () => {
    try {
      await api.get("/api/families/me");
      setHasFamilyState(true);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        setHasFamilyState(false);
      }
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        hasFamily,
        login,
        register,
        logout,
        refreshFamilyStatus,
        setHasFamily: setHasFamilyState,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
