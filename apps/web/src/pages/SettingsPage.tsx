import React from "react";
import { useNavigate } from "react-router-dom";
import { useAuthValue } from "../hooks/useAuth_fixed";
import useToast from "../hooks/useToast";

const SettingsPage: React.FC = () => {
  const { logout, logoutAll, user, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const handleLogout = async () => {
    try {
      await logout();
      showToast("success", "Logged out successfully");
      navigate("/login");
    } catch (err: any) {
      showToast("error", err.message || "Failed to log out");
    }
  };

  const handleLogoutAll = async () => {
    try {
      await logoutAll();
      showToast("success", "All sessions logged out successfully");
      navigate("/login");
    } catch (err: any) {
      showToast("error", err.message || "Failed to log out from all sessions");
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-gray-50 text-gray-900">
        <div className="flex min-h-screen items-center justify-center">
          <p className="text-gray-600">Please log in to access settings.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <h1 className="text-2xl font-semibold text-gray-900 mb-8">
        Settings
      </h1>

      {/* Logout Section */}
      <div className="bg-white shadow-sm rounded-lg p-6 mb-8">
        <h2 className="text-xl font-semibold text-gray-900 mb-6">
          Account Actions
        </h2>

        <button
          onClick={handleLogout}
          className="w-full py-3 px-4 bg-red-100 text-red-800 font-medium rounded-md hover:bg-red-200 transition-colors disabled:opacity-50"
        >
          Logout
        </button>
      </div>

      {/* Logout All Sessions Section */}
      <div className="bg-white shadow-sm rounded-lg p-6">
        <h2 className="text-xl font-semibold text-gray-900 mb-6">
          Security
        </h2>

        <p className="text-sm text-gray-500 mb-4">
          Log out from all other active sessions while keeping your current session active.
        </p>

        <button
          onClick={handleLogoutAll}
          className="w-full py-3 px-4 bg-red-100 text-red-800 font-medium rounded-md hover:bg-red-200 transition-colors disabled:opacity-50"
        >
          Logout From All Sessions
        </button>
      </div>
    </div>
  );
};

export default SettingsPage;