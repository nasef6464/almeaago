import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { authClient } from '../api/auth-client';
import type { AuthUser, MessageResult } from '../api/auth-types';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  signIn(email: string, password: string): Promise<AuthUser>;
  signInNationalId(nationalId: string, password: string): Promise<AuthUser>;
  signInPhone(phone: string, password: string): Promise<AuthUser>;
  startWhatsAppOTP(phone: string): ReturnType<typeof authClient.startWhatsAppOTP>;
  verifyWhatsAppOTP(phone: string, code: string): Promise<AuthUser>;
  googleStartURL(returnTo?: string): string;
  signUp(name: string, email: string, password: string): Promise<AuthUser>;
  signOut(): Promise<void>;
  forgotPassword(email: string): ReturnType<typeof authClient.forgotPassword>;
  resetPassword(token: string, password: string): ReturnType<typeof authClient.resetPassword>;
  verifyEmail(token: string): ReturnType<typeof authClient.verifyEmail>;
  resendEmailVerification(): ReturnType<typeof authClient.resendEmailVerification>;
  getCsrfToken(): Promise<string>;
  updateProfile(patch: {
    name?: string;
    avatar?: string;
    academicStage?: string;
    classNumber?: string;
    schoolName?: string;
  }): Promise<AuthUser>;
  changePassword(currentPassword: string, newPassword: string): Promise<MessageResult>;
  updateIdentity(patch: { nationalId?: string | null; phone?: string | null }): Promise<AuthUser>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const csrfTokenRef = useRef('');
  const csrfPromiseRef = useRef<Promise<string> | null>(null);
  const applyCsrfToken = useCallback((token: string) => {
    csrfTokenRef.current = token;
    if (!token) csrfPromiseRef.current = null;
  }, []);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    authClient
      .me()
      .then(({ user: currentUser }) => {
        if (!cancelled) {
          setUser(currentUser);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const ensureCsrf = useCallback(() => {
    if (csrfTokenRef.current) {
      return Promise.resolve(csrfTokenRef.current);
    }
    // Coalesce concurrent callers: the server rotates the CSRF token on
    // every GET /auth/csrf, so parallel fetches invalidate each other and
    // one caller then fails with 403 "Invalid CSRF token" (seen on the
    // classroom student page, whose enter effect fires twice in dev).
    if (!csrfPromiseRef.current) {
      csrfPromiseRef.current = authClient
        .csrf()
        .then((result) => {
          applyCsrfToken(result.csrfToken);
          return result.csrfToken;
        })
        .finally(() => {
          csrfPromiseRef.current = null;
        });
    }
    return csrfPromiseRef.current;
  }, [applyCsrfToken]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,

      async signIn(email, password) {
        const result = await authClient.login(email, password);
        setUser(result.user);
        applyCsrfToken(result.csrfToken);
        return result.user;
      },

      async signInNationalId(nationalId, password) {
        const result = await authClient.loginNationalId(nationalId, password);
        setUser(result.user);
        applyCsrfToken(result.csrfToken);
        return result.user;
      },

      async signInPhone(phone, password) {
        const result = await authClient.loginPhone(phone, password);
        setUser(result.user);
        applyCsrfToken(result.csrfToken);
        return result.user;
      },

      startWhatsAppOTP(phone) {
        return authClient.startWhatsAppOTP(phone);
      },

      async verifyWhatsAppOTP(phone, code) {
        const result = await authClient.verifyWhatsAppOTP(phone, code);
        setUser(result.user);
        applyCsrfToken(result.csrfToken);
        return result.user;
      },

      googleStartURL(returnTo = '/') {
        return authClient.googleStartURL(returnTo);
      },

      async signUp(name, email, password) {
        const result = await authClient.register(name, email, password);
        setUser(result.user);
        applyCsrfToken(result.csrfToken);
        return result.user;
      },

      async signOut() {
        const token = await ensureCsrf();
        await authClient.logout(token);
        setUser(null);
        applyCsrfToken('');
      },

      forgotPassword(email) {
        return authClient.forgotPassword(email);
      },

      resetPassword(token, password) {
        return authClient.resetPassword(token, password);
      },

      async verifyEmail(token) {
        const result = await authClient.verifyEmail(token);
        setUser((current) => (current?.id === result.user.id ? result.user : current));
        return result;
      },

      async resendEmailVerification() {
        const token = await ensureCsrf();
        return authClient.resendEmailVerification(token);
      },

      getCsrfToken() {
        return ensureCsrf();
      },

      async updateProfile(patch) {
        const token = await ensureCsrf();
        const result = await authClient.updateProfile(patch, token);
        setUser(result.user);
        return result.user;
      },

      async changePassword(currentPassword, newPassword) {
        const token = await ensureCsrf();
        return authClient.changePassword(currentPassword, newPassword, token);
      },

      async updateIdentity(patch) {
        const token = await ensureCsrf();
        const result = await authClient.updateIdentity(patch, token);
        setUser(result.user);
        return result.user;
      },
    }),
    [applyCsrfToken, ensureCsrf, loading, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return context;
}
