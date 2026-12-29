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

// Request interceptor to attach auth context if needed
api.interceptors.request.use(
  (config) => config,
  (error) => Promise.reject(error)
);

// Response interceptor for consistent error handling
api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    if (!error.response) {
      // Network error
      throw new Error("Network error. Please try again.");
    }

    const { status, data } = error.response;

    switch (status) {
      case 400:
        throw new Error(data.error || "Bad request");
      case 401:
        throw new Error(data.error || "Unauthorized - session expired");
      case 403:
        throw new Error(data.error || "Forbidden");
      case 404:
        throw new Error(data.error || "Not found");
      case 409:
        throw new Error(data.error || "Conflict");
      case 422:
        throw new Error(data.error || "Validation error");
      case 500:
        throw new Error(data.error || "Internal server error");
      default:
        throw new Error(data.error || `Error ${status}`);
    }
  }
);

export type { api };

export default api;