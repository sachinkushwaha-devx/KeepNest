import React, { useEffect } from "react";
import { BrowserRouter as Router, Routes, Route, useNavigate, useLocation, Navigate } from "react-router-dom";
import { useAuthValue } from "./hooks/useAuth_fixed";
import "./styles/index.css";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import Dashboard from "./components/Dashboard";
import CollectionsPage from "./pages/CollectionsPage";
import SavedItemsPage from "./pages/SavedItemsPage";
import SettingsPage from "./pages/SettingsPage";

const App: React.FC = () => {
  const {
    user,
    isAuthenticated,
    isLoading,
    logout,
    refreshSession,
  } = useAuthValue();
  const navigate = useNavigate();
  const location = useLocation();

  // Restore session after page reload / page navigation
  useEffect(() => {
    refreshSession().then((result) => {
      if (result.success && !isAuthenticated) {
        navigate("/dashboard", { replace: true });
      } else if (!result.success && isAuthenticated) {
        navigate("/login", { replace: true });
      }
    });
  }, [isAuthenticated, navigate, refreshSession]);

  // Prevent authenticated users from accessing auth pages
  useEffect(() => {
    if (isAuthenticated && (location.pathname === "/login" || location.pathname === "/register")) {
      navigate("/dashboard", { replace: true });
    }
  }, [isAuthenticated, location.pathname]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 text-gray-900">
        <div className="flex min-h-screen items-center justify-center">
          <p className="text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <Router>
      <nav className="border-b border-gray-200 bg-white px-4 py-6">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <h1 className="text-xl font-semibold text-gray-900">
            {isAuthenticated ? "Collectra" : "Monorepo Web App"}
          </h1>

          <div className="flex items-center gap-4">
            {isAuthenticated ? (
              <>
                <span className="text-gray-700">Welcome, {user?.name || "User"}</span>
                <button
                  onClick={() => logout()}
                  className="text-sm text-blue-600 underline hover:text-blue-800"
                >
                  Logout
                </button>
              </>
            ) : (
              <>
                <a href="/login" className="text-sm text-gray-600 hover:text-gray-900">
                  Login
                </a>
                <a href="/register" className="text-sm text-gray-600 hover:text-gray-900">
                  Register
                </a>
              </>
            )}
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 py-8">
        <Routes>
          {isLoading || !isAuthenticated ? (
            <>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
            </>
          ) : null}

          {!isLoading && isAuthenticated ? (
            <>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/collections" element={<CollectionsPage />} />
              <Route path="/saved-items" element={<SavedItemsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
            </>
          ) : null}
        </Routes>
      </main>
    </Router>
  );
};

export default App;
