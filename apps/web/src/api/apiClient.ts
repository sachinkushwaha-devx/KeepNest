import axios from "axios";

// Read base URL from Vite env vars (never hardcode)
const BASE_URL = (import.meta.env as any).VITE_API_URL || "http://localhost:3000/api/v1";

const api = axios.create({
  baseURL: BASE_URL,
  withCredentials: true, // HttpOnly cookies for refresh tokens
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

// Collection API methods
export const collections = {
  list: async (params?: { page?: number; limit?: number }) => {
    const response = await api.get('/api/v1/collections', { params });
    return response.data;
  },
  create: async (collectionData: { name: string; description?: string; icon?: string; color?: string }) => {
    const response = await api.post('/api/v1/collections', collectionData);
    return response.data;
  },
  delete: async (id: string) => {
    await api.delete(`/api/v1/collections/${id}`);
  },
};

// Saved Items API methods
export const savedItems = {
  list: async (collectionId?: string, params?: { page?: number; limit?: number }) => {
    const url = collectionId ? `/api/v1/collections/${collectionId}/saved-items` : `/api/v1/saved-items`;
    const response = await api.get(url, { params });
    return response.data;
  },
  create: async (itemData: {
    title: string;
    originalUrl: string;
    platform: string;
    contentType: string;
    actionType: string;
    captureMethod?: string;
    description?: string;
  }) => {
    const response = await api.post('/api/v1/saved-items', itemData);
    return response.data;
  },
  delete: async (id: string) => {
    await api.delete(`/api/v1/saved-items/${id}`);
  },
  get: async (id: string) => {
    const response = await api.get(`/api/v1/saved-items/${id}`);
    return response.data;
  },
};

// Auth API methods
export const auth = {
  login: async (email: string, password: string) => {
    const response = await api.post('/api/v1/auth/login', { email, password });
    return response.data;
  },
  register: async (name: string, email: string, password: string) => {
    const response = await api.post('/api/v1/auth/register', { name, email, password });
    return response.data;
  },
  refresh: async () => {
    const response = await api.post('/api/v1/auth/refresh');
    return response.data;
  },
  logout: async () => {
    await api.post('/api/v1/auth/logout');
  },
  me: async () => {
    const response = await api.get('/api/v1/auth/me');
    return response.data;
  },
};

export type { api };

export default api;