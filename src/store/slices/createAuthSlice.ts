import { StateCreator } from 'zustand';
import { PermissionAction, SiteScope, User } from '../../types';
import { clearClientSessionStorage, setAccessToken } from '../../lib/api';

export interface LoginResult {
  ok: boolean;
  error?: string;
}

export interface AuthSlice {
  currentUser: User | null;
  isAuthenticated: boolean;
  authMode: 'local' | 'ldap';
  breakglassEnabled: boolean;
  fetchAuthMode: () => Promise<void>;
  login: (email: string, password?: string) => Promise<LoginResult>;
  logout: () => Promise<void>;
  setCurrentUser: (user: User) => void;
  setActiveSite: (siteId: string) => void;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const createAuthSlice: StateCreator<AuthSlice & any, [], [], AuthSlice> = (set, get) => ({
  currentUser: null,
  isAuthenticated: false,
  authMode: 'local',
  breakglassEnabled: true,

  fetchAuthMode: async () => {
    try {
      const res = await fetch('/api/auth/mode', { credentials: 'include' });
      if (!res.ok) return;
      const data = (await res.json()) as { ldapEnabled: boolean; breakglassEnabled: boolean };
      set({
        authMode: data.ldapEnabled ? 'ldap' : 'local',
        breakglassEnabled: data.breakglassEnabled
      });
    } catch {
      // Ignore network errors on mode probe
    }
  },

  login: async (email, password) => {
    try {
      const response = await fetch('/api/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });

      if (!response.ok) {
        let errorMsg = 'Identifiants invalides';
        try {
          const body = (await response.json()) as { error?: string };
          if (body?.error) errorMsg = body.error;
        } catch {
          // Ignore non-JSON body
        }
        return { ok: false, error: errorMsg };
      }

      const data = (await response.json()) as {
        token: string;
        user: User;
        permissions?: Record<PermissionAction, boolean>;
        scope?: SiteScope;
        authMode?: 'local' | 'ldap';
      };

      // C13: Store access JWT strictly in memory (never localStorage)
      setAccessToken(data.token);

      set({
        currentUser: data.user,
        isAuthenticated: true,
        authMode: data.authMode || get().authMode,
        ...(data.permissions ? { effectivePermissions: data.permissions } : {}),
        ...(data.scope ? { effectiveScope: data.scope } : {}),
        ...(data.user.dashboardWidgetOrder ? { dashboardWidgetOrder: data.user.dashboardWidgetOrder } : {})
      });

      const userTheme = localStorage.getItem(`puma_theme_${data.user.id}`) || data.user.themePreference || 'dark';
      const root = window.document.documentElement;
      root.classList.remove('light', 'dark');
      if (userTheme === 'system') {
        const systemTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        root.classList.add(systemTheme);
      } else {
        root.classList.add(userTheme);
      }

      setTimeout(() => {
        get().initializeStore();
      }, 0);

      return { ok: true };
    } catch (error) {
      console.error('Login error:', error);
      return { ok: false, error: 'Impossible de joindre le serveur d’authentification.' };
    }
  },

  logout: async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {
      // Proceed with local cleanup even if offline
    }

    clearClientSessionStorage();
    set({
      currentUser: null,
      isAuthenticated: false,
      users: [],
      sites: [],
      objectives: [],
      notifications: [],
      comparisonMatrices: [],
      effectivePermissions: null,
      effectiveScope: null
    });

    const root = window.document.documentElement;
    root.classList.remove('light', 'dark');
    const systemTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    root.classList.add(systemTheme);
  },

  setCurrentUser: (user) => set({ currentUser: user }),

  setActiveSite: (siteId: string) => {
    const { currentUser } = get();
    if (currentUser && currentUser.siteIds?.includes(siteId)) {
      set({
        currentUser: { ...currentUser, siteId }
      });
    }
  }
});
