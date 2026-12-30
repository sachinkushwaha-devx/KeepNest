import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthValue } from "../hooks/useAuth_fixed";
import useToast from "../hooks/useToast";
import { collections } from "../../api";

const Dashboard: React.FC = () => {
  const {
    user,
    isAuthenticated,
    isLoading,
    login,
    register,
    logout,
    refreshSession,
    checkAuth,
  } = useAuthValue();
  const navigate = useNavigate();
  const [collections, setCollections] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { showToast } = useToast();

  // Fetch collections on mount
  useEffect(() => {
    const loadCollections = async () => {
      setLoading(true);
      try {
        const response = await collections.list();
        setCollections(response || []);
        setError(null);
      } catch (err: any) {
        setError(err.message || "Failed to load collections");
        showToast("error", "Error loading collections");
      } finally {
        setLoading(false);
      }
    };

    if (isAuthenticated) loadCollections();
  }, [isAuthenticated]);

  const handleCreateCollection = async (collectionData: {
    name: string;
    description?: string;
    icon?: string;
    color?: string;
    isDefault?: boolean;
  }) => {
    try {
      await collections.create(collectionData);
      showToast("success", "Collection created successfully");
      loadCollections();
    } catch (err: any) {
      showToast("error", err.message || "Failed to create collection");
    }
  };

  const handleDeleteCollection = async (id: string) => {
    const confirmed = window.confirm("Are you sure you want to delete this collection?");
    if (!confirmed) return;

    try {
      await collections.delete(id);
      showToast("success", "Collection deleted successfully");
      loadCollections();
    } catch (err: any) {
      showToast("error", err.message || "Failed to delete collection");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 text-gray-900">
        <div className="flex min-h-screen items-center justify-center">
          <p className="text-gray-600">Loading dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="bg-white shadow-sm rounded-lg p-6 mb-8">
        <h2 className="text-xl font-semibold text-gray-900 mb-4">
          Dashboard
        </h2>

        {error && (
          <div className="bg-red-100 border-l-4 border-red-500 text-red-700 p-4 rounded-md mb-4">
            <p>{error}</p>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="border rounded-lg p-6 hover:shadow-md transition-shadow">
            <h3 className="text-semibold text-gray-500 mb-2">Total Collections</h3>
            <p className="text-3xl font-bold text-gray-900">
              {collections.length}
            </p>
          </div>

          <div className="border rounded-lg p-6 hover:shadow-md transition-shadow">
            <h3 className="text-semibold text-gray-500 mb-2">Recent Collections</h3>
            <p className="text-gray-500">
              {collections.length > 0 ? `${collections.length} collections` : "No collections yet"}
            </p>
          </div>

          <div className="border rounded-lg p-6 hover:shadow-md transition-shadow">
            <h3 className="text-semibold text-gray-500 mb-2">Saved Items</h3>
            <p className="text-gray-500">
              {collections.length > 0 ? "See collections" : "No saved items yet"}
            </p>
          </div>
        </div>
      </div>

      {/* Collections Management Section */}
      <div className="bg-white shadow-sm rounded-lg p-6 mb-8">
        <h2 className="text-xl font-semibold text-gray-900 mb-4">
          Collections Management
        </h2>

        {collections.length > 0 ? (
          <div className="space-y-4">
            {collections.map((collection) => (
              <div key={collection._id || collection.id} className="p-4 border rounded-lg">
                <h4 className="font-medium text-gray-900">
                  {collection.name || "Unnamed Collection"}
                </h4>
                {collection.description && (
                  <p className="text-sm text-gray-500 line-clamp-2">
                    {collection.description}
                  </p>
                )}
                {collection.icon && (
                  <img
                    src={collection.icon}
                    alt={collection.name}
                    className="w-8 h-8 rounded mr-2"
                  />
                )}
                <button
                  onClick={() => navigate(`/collections/${collection._id || collection.id}`)}
                  className="text-xs text-blue-600 underline hover:text-blue-800 mt-2 block"
                >
                  View Details
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-gray-500 text-sm py-8">
            No collections yet. <a href="/collections" className="text-blue-600 hover underline">
              Create your first collection
            </a>
          </p>
        )}
      </div>
    </div>
  );
};

export default Dashboard;