import {
  createContext,
  onSettled,
  Show,
  createSignal,
  useContext,
  type ParentComponent,
} from 'solid-js';
import type { JSX } from '@solidjs/web';
import {
  getAuthConfig,
  getMe,
  login as apiLogin,
  logout as apiLogout,
} from '~/api';
import { USER_ROLE } from '~/domain';
import { unwrapWarehouseResult } from '~/lib/warehouse-result';
import type { AuthConfigResponse, AuthUser } from '~/types';

export type { AuthConfigResponse as AuthConfig, AuthUser };

export interface AuthContextValue {
  user: () => AuthUser | null | undefined;
  authConfig: () => AuthConfigResponse | undefined;
  authError: () => string | null;
  loading: () => boolean;
  login: (credential: string) => Promise<void>;
  logout: () => Promise<void>;
  refetch: () => Promise<void>;
  setUserLocale: (locale: string) => void;
  hasPermission: (perm: string) => boolean;
  hasAnyPermission: (...perms: string[]) => boolean;
}

const AuthContext = createContext<AuthContextValue>();

export const AuthProvider: ParentComponent = (props) => {
  const [user, setUser] = createSignal<AuthUser | null | undefined>(undefined);
  const [authConfig, setAuthConfig] = createSignal<
    AuthConfigResponse | undefined
  >(undefined);
  const [authError, setAuthError] = createSignal<string | null>(null);
  const [loading, setLoading] = createSignal(true);

  const fetchAuth = async () => {
    setLoading(true);
    setAuthError(null);
    try {
      const cfg = unwrapWarehouseResult(await getAuthConfig());
      setAuthConfig(cfg);

      if (!cfg.auth_enabled) {
        setUser({
          email: '',
          name: 'Developer',
          picture: '',
          role: USER_ROLE.SUPERADMIN,
          locale: 'en',
          permissions: ['*'],
        });
        return;
      }

      const meRes = await getMe();
      if (meRes.ok) {
        setUser(meRes.data.user);
      } else if (meRes.status === 401) {
        setUser(null);
      } else {
        setAuthError(meRes.message);
        setUser(null);
      }
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Failed to load auth configuration',
      );
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  onSettled(() => {
    void fetchAuth();
  });

  const login = async (credential: string): Promise<void> => {
    setAuthError(null);
    const data = unwrapWarehouseResult(await apiLogin(credential));
    setUser(data.user);
  };

  const logout = async (): Promise<void> => {
    unwrapWarehouseResult(await apiLogout());
    setUser(null);
  };

  const refetch = async (): Promise<void> => {
    await fetchAuth();
  };

  const setUserLocale = (locale: string) => {
    setUser((prev) => (prev ? { ...prev, locale } : prev));
  };

  const hasPermission = (perm: string): boolean => {
    const u = user();
    if (!u) return false;
    if (u.role === USER_ROLE.SUPERADMIN) return true;
    const perms = u.permissions || [];
    return perms.includes('*') || perms.includes(perm);
  };

  const hasAnyPermission = (...perms: string[]): boolean => {
    return perms.some((p) => hasPermission(p));
  };

  const value: AuthContextValue = {
    user,
    authConfig,
    authError,
    loading,
    login,
    logout,
    refetch,
    setUserLocale,
    hasPermission,
    hasAnyPermission,
  };

  return <AuthContext value={value}>{props.children}</AuthContext>;
};

export const useAuth = (): AuthContextValue => {
  return useContext(AuthContext);
};

export const PermissionGuard: ParentComponent<{
  permission: string;
  fallback?: JSX.Element;
}> = (props) => {
  const auth = useAuth();
  return (
    <Show when={auth.hasPermission(props.permission)} fallback={props.fallback}>
      {props.children}
    </Show>
  );
};
