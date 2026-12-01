import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Platform } from "react-native";

import { ApiError, authApi, AuthSession, UserProfile } from "../services/api";
import {
  clearRefreshToken,
  readRefreshToken,
  writeRefreshToken,
} from "../services/auth-storage";

type AuthContextValue = {
  user: UserProfile | null;
  accessToken: string | null;
  isLoading: boolean;
  restoreError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (
    displayName: string,
    email: string,
    password: string,
  ) => Promise<void>;
  signOut: () => Promise<void>;
  retryRestore: () => Promise<void>;
  updateProfile: (displayName:string) => Promise<void>;
  runAuthenticated: <T>(operation: (token: string) => Promise<T>) => Promise<T>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Đã xảy ra lỗi không xác định.";
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const tokenRef = useRef<string | null>(null);
  const refreshFlight = useRef<Promise<AuthSession | null> | null>(null);

  const applySession = useCallback(async (session: AuthSession) => {
    if (session.refresh_token) {
      await writeRefreshToken(session.refresh_token);
    } else if (Platform.OS !== "web") {
      throw new Error("Backend không trả refresh token cho ứng dụng di động.");
    }
    setUser(session.user);
    setAccessToken(session.access_token);
    tokenRef.current = session.access_token;
  }, []);

  const restoreStoredSession = useCallback(async () => {
    if (refreshFlight.current) return refreshFlight.current;
    const flight = (async () => {
      const token = Platform.OS === "web" ? undefined : await readRefreshToken();
      if (Platform.OS !== "web" && !token) return null;
      const session = await authApi.refresh(token ?? undefined);
      await applySession(session);
      return session;
    })();
    refreshFlight.current = flight;
    try { return await flight; }
    finally { if (refreshFlight.current === flight) refreshFlight.current = null; }
  }, [applySession]);

  const runAuthenticated = useCallback(async <T,>(operation: (token: string) => Promise<T>): Promise<T> => {
    const original = tokenRef.current;
    if (!original) throw new ApiError("Vui lòng đăng nhập để tiếp tục.", 401);
    try { return await operation(original); }
    catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
      try {
        if (tokenRef.current === original) await restoreStoredSession();
        const renewed = tokenRef.current;
        if (!renewed) throw new ApiError("Phiên đăng nhập đã hết hạn.", 401);
        return await operation(renewed);
      } catch (refreshError) {
        if (refreshError instanceof ApiError && refreshError.status === 401) {
          await clearRefreshToken(); tokenRef.current = null;
          setUser(null); setAccessToken(null);
        }
        throw refreshError;
      }
    }
  }, [restoreStoredSession]);

  const retryRestore = useCallback(async () => {
    setIsLoading(true);
    setRestoreError(null);
    try {
      const session = await restoreStoredSession();
      if (!session) {
        tokenRef.current = null;
        setUser(null);
        setAccessToken(null);
        return;
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await clearRefreshToken();
        tokenRef.current = null;
        setUser(null);
        setAccessToken(null);
      } else {
        setRestoreError(errorMessage(error));
      }
    } finally {
      setIsLoading(false);
    }
  }, [restoreStoredSession]);

  useEffect(() => {
    let active = true;
    void restoreStoredSession()
      .catch(async (error: unknown) => {
        if (error instanceof ApiError && error.status === 401) {
          await clearRefreshToken();
          if (active) {
            tokenRef.current = null;
            setUser(null);
            setAccessToken(null);
          }
        } else if (active) {
          setRestoreError(errorMessage(error));
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [restoreStoredSession]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      setRestoreError(null);
      const session = await authApi.login({ email, password });
      await applySession(session);
    },
    [applySession],
  );

  const signUp = useCallback(
    async (displayName: string, email: string, password: string) => {
      setRestoreError(null);
      const session = await authApi.register({
        display_name: displayName,
        email,
        password,
      });
      await applySession(session);
    },
    [applySession],
  );

  const signOut = useCallback(async () => {
    if (refreshFlight.current) await refreshFlight.current;
    const refreshToken = await readRefreshToken();
    if (Platform.OS === "web") {
      await authApi.logout();
      await clearRefreshToken();
      setUser(null);
      setAccessToken(null);
      tokenRef.current = null;
      return;
    }

    if (refreshToken) await authApi.logout(refreshToken);

    await clearRefreshToken();
    setUser(null);
    setAccessToken(null);
    tokenRef.current = null;
  }, []);

  const updateProfile=useCallback(async(displayName:string)=>{
    const profile=await runAuthenticated(token=>authApi.updateProfile(token,displayName));
    setUser(current=>current?.id===profile.id?profile:current);
  },[runAuthenticated]);

  const value = useMemo(
    () => ({
      user,
      accessToken,
      isLoading,
      restoreError,
      signIn,
      signUp,
      signOut,
      retryRestore,
      updateProfile,
      runAuthenticated,
    }),
    [
      user,
      accessToken,
      isLoading,
      restoreError,
      signIn,
      signUp,
      signOut,
      retryRestore,
      updateProfile,
      runAuthenticated,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (value === null) {
    throw new Error("useAuth phải được sử dụng bên trong AuthProvider.");
  }
  return value;
}
