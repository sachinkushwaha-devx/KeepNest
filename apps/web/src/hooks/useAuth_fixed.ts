import { create } from 'zustand/middleware/persist';
import { persist } from 'zustand/middleware';
import api from '../api/apiClient';
import { loginSchema, registerSchema } from '@monorepo/api/src/modules/auth/auth.validation';
import { useNavigate } from 'react-router-dom';
import useToast from './useToast';

interface User {
  id: string;
  name: string;
  email: string;
}

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  accessToken: string | null;
  refreshToken: string | null;

  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  register: (name: string, email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<{ success: boolean; error?: string }>;
  refreshSession: () => Promise<{ success: boolean; error?: string }>;
  checkAuth: () => Promise<void>;
}

export const useAuth = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      isAuthenticated: false,
      isLoading: true,
      accessToken: null,
      refreshToken: null,

      login: async (email: string, password: string) => {
        set({ isLoading: true });
        try {
          const input = loginSchema.parse({ email, password });
          const response = await api.post('/api/v1/auth/login', input);

          const { user, accessToken } = response.data;

          set({
            user,
            isAuthenticated: true,
            accessToken,
          });

          return { success: true };
        } catch (err: any) {
          const message =
            err?.response?.data?.error ||
            err.message ||
            'Login failed';
          return { success: false, error: message };
        } finally {
          set({ isLoading: false });
        }
      },

      register: async (name: string, email: string, password: string) => {
        set({ isLoading: true });
        try {
          const input = registerSchema.parse({ name, email, password });
          const response = await api.post('/api/v1/auth/register', input);

          const { user, accessToken } = response.data;

          set({
            user,
            isAuthenticated: true,
            accessToken,
          });

          return { success: true };
        } catch (err: any) {
          const message =
            err?.response?.data?.error ||
            err.message ||
            'Registration failed';
          return { success: false, error: message };
        } finally {
          set({ isLoading: false });
        }
      },

      logout: async () => {
        set({ isLoading: true });
        try {
          await api.post('/api/v1/auth/logout');
          set({
            user: null,
            isAuthenticated: false,
            accessToken: null,
          });
          return { success: true };
        } catch (err: any) {
          const message =
            err?.response?.data?.error ||
            err.message ||
            'Logout failed';
          return { success: false, error: message };
        } finally {
          set({ isLoading: false });
        }
      },

      refreshSession: async () => {
        set({ isLoading: true });
        try {
          const response = await api.post('/api/v1/auth/refresh');
          const { accessToken, user } = response.data;

          set({
            user,
            isAuthenticated: true,
            accessToken,
          });

          return { success: true };
        } catch (err: any) {
          await get().logout();
          return { success: false, error: 'Session expired - please login again' };
        } finally {
          set({ isLoading: false });
        }
      },

      checkAuth: async () => {
        try {
          const response = await api.get('/api/v1/auth/me');
          const { user } = response.data;
          set({
            user,
            isAuthenticated: true,
          });
        } catch (err) {
          set({
            user: null,
            isAuthenticated: false,
          });
        } finally {
          set({ isLoading: false });
        }
      },
    }),
    {
      name: 'collectra-auth',
      partialize: (state) => ({
        user: state.user,
        isAuthenticated: state.isAuthenticated,
      }),
    }
  )
);

export const useAuthValue = () => {
  const state = useAuth.getState();
  return {
    user: state.user,
    isAuthenticated: state.isAuthenticated,
    isLoading: state.isLoading,
    accessToken: state.accessToken,
    login: state.login,
    register: state.register,
    logout: state.logout,
    refreshSession: state.refreshSession,
    checkAuth: state.checkAuth,
  };
};
