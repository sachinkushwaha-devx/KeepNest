import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuthValue } from "../hooks/useAuth_fixed";
import useToast from "../hooks/useToast";
import { collections } from "../api/apiClient";

const CollectionsPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuthValue();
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
          <p className="text-gray-600">Loading collections...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      <h1 className="text-2xl font-semibold text-gray-900 mb-6">
        My Collections
      </h1>

      {error && (
        <div className="bg-red-100 border-l-4 border-red-500 text-red-700 p-4 rounded-md mb-6">
          <p>{error}</p>
        </div>
      )}

      {/* Collection Creation Form */}
      <div className="bg-white shadow-sm rounded-lg p-6 mb-8">
        <h2 className="text-xl font-semibold text-gray-900 mb-4">
          Create New Collection
        </h2>

        <form
          onSubmit={async (e: React.FormEvent) => {
            e.preventDefault();
            const nameInput = e.target.elements.namedItem("name") as HTMLInputElement;
            const descriptionInput = e.target.elements.namedItem(
              "description"
            ) as HTMLTextAreaElement;
            const iconInput = e.target.elements.namedItem("icon") as HTMLInputElement;
            const colorInput = e.target.elements.namedItem("color") as HTMLInputElement;
            const isDefaultInput = e.target.elements.namedItem(
              "isDefault"
            ) as HTMLInputElement;

            const collectionData = {
              name: nameInput.value,
              description: descriptionInput?.value,
              icon: iconInput?.value,
              color: colorInput?.value,
              isDefault: isDefaultInput?.checked,
            };

            await handleCreateCollection(collectionData);
            nameInput.value = "";
            descriptionInput?.value = "";
            iconInput?.value = "";
            colorInput?.value = "";
            isDefaultInput?.checked = false;
          }}
        >
          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Name
            </label>
            <input
              type="text"
              name="name"
              required
              className="w-full px-4 py-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>

          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Description
            </label>
            <textarea
              name="description"
              rows={3}
              className="w-full px-4 py-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>

          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Icon URL
            </label>
            <input
              type="text"
              name="icon"
              placeholder="https://example.com/icon.png"
              className="w-full px-4 py-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>

          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Color
            </label>
            <input
              type="text"
              name="color"
              placeholder="#FF5733"
              className="w-full px-4 py-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>

          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Default Collection
            </label>
            <input
              type="checkbox"
              name="isDefault"
              className="rounded border-gray-300 focus:ring-blue-500"
            />
          </div>

          <button
            type="submit"
            className="w-full py-3 px-4 bg-blue-600 text-white font-medium rounded-md hover:bg-blue-700 transition-colors disabled:opacity-50"
          >
            Create Collection
          </button>
        </form>
      </div>

      {/* Collections List */}
      <div className="bg-white shadow-sm rounded-lg p-6">
        <h2 className="text-xl font-semibold text-gray-900 mb-4">
          Your Collections
        </h2>

        {loading ? (
          <p className="text-gray-500">Loading collections...</p>
        ) : collections.length === 0 ? (
          <p className="text-gray-500 text-sm py-8">
            No collections yet. <a href="/collections/create" className="text-blue-600 hover underline">
              Create your first collection
            </a>
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {collections.map((collection) => (
              <div
                key={collection._id || collection.id}
                className="border rounded-lg p-6 hover:shadow-md transition-shadow"
              >
                <h4 className="font-medium text-gray-900">
                  {collection.name || "Unnamed Collection"}
                </h4>
                {collection.description && (
                  <p className="text-sm text-gray-500 line-clamp-2 mb-4">
                    {collection.description}
                  </p>
                )}
                {collection.icon && (
                  <img
                    src={collection.icon}
                    alt={collection.name}
                    className="w-12 h-12 rounded mr-2 mb-4"
                  />
                )}
                <div className="flex justify-between text-sm text-gray-500">
                  <span>Created: {new Date(
                    collection.createdAt
                  ).toLocaleDateString()}</span>
                  <span>Items: {collection.collectionIds?.length || 0}</span>
                </div>
                <button
                  onClick={() =>
                    navigate(`/collections/${collection._id || collection.id}`)
                  }
                  className="text-xs text-blue-600 underline hover:text-blue-800 mt-2 block"
                >
                  View Details
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Create Collection Link */}
        {isAuthenticated && (
          <div className="mt-6 pt-6 border-t border-gray-200">
            <a
              href="/collections/create"
              className="text-sm text-blue-600 hover underline"
            >
              Create a new collection
            </a>
          </div>
        )}
      </div>
    </div>
  );
};

export default CollectionsPage;