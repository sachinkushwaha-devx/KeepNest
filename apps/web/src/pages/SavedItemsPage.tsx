import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth_fixed";
import { useToast } from "../hooks/useToast";
import { collections } from "../../api";

interface SavedItem {
  id: string;
  title: string;
  description?: string;
  originalUrl: string;
  platform: string;
  contentType: string;
  actionType: string;
  thumbnailUrl?: string;
  metadata: Record<string, unknown>;
  tags: string[];
  captureMethod: string;
  capturedAt: Date;
}

const SavedItemsPage: React.FC = () => {
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [savedItems, setSavedItems] = useState<SavedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCollection, setSelectedCollection] = useState<string | null>(null);
  const [collections, setCollections] = useState<any[]>([]);
  const { showToast } = useToast();

  // Fetch collections for filter dropdown
  useEffect(() => {
    const loadCollections = async () => {
      try {
        const response = await collections.list();
        setCollections(response || []);
      } catch (err: any) {
        setError(err.message || "Failed to load collections");
      }
    };
    if (isAuthenticated) loadCollections();
  }, [isAuthenticated]);

  // Fetch saved items for selected collection
  useEffect(() => {
    const loadSavedItems = async () => {
      setLoading(true);
      try {
        if (selectedCollection) {
          const response = await collections.get(
            `/collection/${selectedCollection}`
          );
          setSavedItems(response.data?.data || []);
        } else {
          setSavedItems([]);
        }
        setLoading(false);
      } catch (err: any) {
        setError(err.message || "Failed to load saved items");
        showToast("error", "Error loading saved items");
        setLoading(false);
      }
    };

    if (isAuthenticated) loadSavedItems();
  }, [selectedCollection, isAuthenticated]);

  const handleCreateSavedItem = async (itemData: {
    title: string;
    description?: string;
    originalUrl: string;
    canonicalUrl?: string;
    platform: string;
    contentType: string;
    actionType: string;
    thumbnailUrl?: string;
    metadata?: Record<string, unknown>;
    tags?: string[];
    captureMethod?: string;
    collectionId?: string;
  }) => {
    try {
      await collections.createSavedItem(itemData);
      showToast("success", "Saved item created successfully");
      if (selectedCollection) {
        loadSavedItems();
      }
    } catch (err: any) {
      showToast("error", err.message || "Failed to create saved item");
    }
  };

  const handleDeleteSavedItem = async (id: string) => {
    const confirmed = window.confirm("Are you sure you want to delete this saved item?");
    if (!confirmed) return;

    try {
      await collections.remove(id);
      showToast("success", "Saved item removed successfully");
      if (selectedCollection) {
        loadSavedItems();
      }
    } catch (err: any) {
      showToast("error", err.message || "Failed to delete saved item");
    }
  };

  const handleCollectionChange = async (collectionId: string | null) => {
    setSelectedCollection(collectionId);
    setSavedItems([]);
    setLoading(true);
    try {
      if (collectionId) {
        const response = await collections.get(
          `/collection/${collectionId}`
        );
        setSavedItems(response.data?.data || []);
      }
    } catch (err: any) {
      setError(err.message || "Failed to load saved items");
      showToast("error", "Error loading saved items");
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 text-gray-900">
        <div className="flex min-h-screen items-center justify-center">
          <p className="text-gray-600">Loading saved items...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      <h1 className="text-2xl font-semibold text-gray-900 mb-6">
        Saved Items
      </h1>

      {error && (
        <div className="bg-red-100 border-l-4 border-red-500 text-red-700 p-4 rounded-md mb-6">
          <p>{error}</p>
        </div>
      )}

      {/* Collection Filter */}
      {collections.length > 0 && (
        <div className="bg-white shadow-sm rounded-lg p-6 mb-8">
          <h2 className="text-sm font-medium text-gray-500 mb-4">
            Filter by Collection
          </h2>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => handleCollectionChange(null)}
              className={selectedCollection === null ? "px-4 py-2 bg-blue-600 text-white rounded-md" : "px-4 py-2 bg-gray-200 text-gray-700 rounded-md hover:bg-gray-300"}
            >
              All Collections
            </button>
            {collections.map((collection) => (
              <button
                key={collection._id || collection.id}
                onClick={() => handleCollectionChange(collection._id || collection.id)}
                className={selectedCollection === collection._id || collection.id
                  ? "px-4 py-2 bg-blue-600 text-white rounded-md"
                  : "px-4 py-2 bg-gray-200 text-gray-700 rounded-md hover:bg-gray-300"}
              >
                {collection.name || "Unnamed"}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Saved Items Section */}
      {selectedCollection ? (
        <div>
          {/* Create Saved Item Form */}
          <div className="bg-white shadow-sm rounded-lg p-6 mb-8">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">
              Add New Saved Item
            </h2>

            <form
              onSubmit={async (e: React.FormEvent) => {
                e.preventDefault();
                const titleInput = e.target.elements.namedItem(
                  "title"
                ) as HTMLInputElement;
                const urlInput = e.target.elements.namedItem(
                  "originalUrl"
                ) as HTMLInputElement;
                const platformSelect = e.target.elements.namedItem(
                  "platform"
                ) as HTMLSelectElement;
                const contentTypeSelect = e.target.elements.namedItem(
                  "contentType"
                ) as HTMLSelectElement;
                const actionTypeSelect = e.target.elements.namedItem(
                  "actionType"
                ) as HTMLSelectElement;

                const itemData = {
                  title: titleInput.value,
                  originalUrl: urlInput.value,
                  platform: platformSelect.value,
                  contentType: contentTypeSelect.value,
                  actionType: actionTypeSelect.value,
                  thumbnailUrl: undefined,
                  metadata: {},
                  tags: [],
                  captureMethod: "manual",
                  collectionId: selectedCollection,
                };

                await handleCreateSavedItem(itemData);
                titleInput.value = "";
                urlInput.value = "";
              }}
            >
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Title
                </label>
                <input
                  type="text"
                  name="title"
                  required
                  className="w-full px-4 py-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>

              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Original URL
                </label>
                <input
                  type="url"
                  name="originalUrl"
                  required
                  className="w-full px-4 py-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>

              <div className="mb-4 grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Platform
                  </label>
                  <select
                    name="platform"
                    required
                    className="w-full px-4 py-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="web">Web</option>
                    <option value="youtube">YouTube</option>
                    <option value="instagram">Instagram</option>
                    <option value="tiktok">TikTok</option>
                    <option value="twitter">Twitter</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Content Type
                  </label>
                  <select
                    name="contentType"
                    required
                    className="w-full px-4 py-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="article">Article</option>
                    <option value="video">Video</option>
                    <option value="image">Image</option>
                  </select>
                </div>
              </div>

              <div className="mb-4 grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Action Type
                  </label>
                  <select
                    name="actionType"
                    required
                    className="w-full px-4 py-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="save">Save</option>
                    <option value="view">View</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Capture Method
                  </label>
                  <select
                    name="captureMethod"
                    required
                    className="w-full px-4 py-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="manual">Manual</option>
                    <option value="automatic">Automatic</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-3 px-4 bg-blue-600 text-white font-medium rounded-md hover:bg-blue-700 transition-colors disabled:opacity-50"
              >
                Add Saved Item
              </button>
            </form>
          </div>

          {/* Saved Items List */}
          <div className="bg-white shadow-sm rounded-lg p-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">
              Saved Items from {collections.find(
                (c: any) => c._id === selectedCollection || c.id === selectedCollection
              )?.name || "This Collection"}
            </h2>

            {savedItems.length === 0 ? (
              <p className="text-gray-500 text-sm py-8">
                No saved items yet. Add your first item above.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {savedItems.map((item: SavedItem) => (
                  <div
                    key={item.id}
                    className="border rounded-lg p-4 hover:shadow-md transition-shadow"
                  >
                    <div className="flex items-start gap-4">
                      {item.thumbnailUrl && (
                        <img
                          src={item.thumbnailUrl}
                          alt={item.title}
                          className="w-12 h-12 rounded object-cover flex-shrink-0"
                        />
                      )}
                      <div className="flex-1 min-w-0">
                        <h4 className="font-medium text-gray-900 line-clamp-2">
                          {item.title}
                        </h4>
                        <p className="text-sm text-gray-500 line-clamp-1 mb-2">
                          {item.platform}
                        </p>
                        <p className="text-xs text-gray-400">
                          {item.contentType} • {item.actionType}
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 flex justify-between text-sm text-gray-500">
                      <span>Added: {new Date(item.capturedAt).toLocaleDateString()}</span>
                      <button
                        onClick={() => navigate(`/saved-items/${item.id}`)}
                        className="text-blue-600 hover underline"
                      >
                        View
                      </button>
                      <button
                        onClick={() => handleDeleteSavedItem(item.id)}
                        className="text-red-600 hover underline"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        {/* No collection selected - show create form */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Left: Create Item Form */}
          <div className="bg-white shadow-sm rounded-lg p-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">
              Save a New Item
            </h2>

            <p className="text-sm text-gray-500 mb-4">
              Select a collection above to filter saved items, or create a new item
            </p>

            <form
              onSubmit={async (e: React.FormEvent) => {
                e.preventDefault();
                const titleInput = e.target.elements.namedItem(
                  "title"
                ) as HTMLInputElement;
                const urlInput = e.target.elements.namedItem(
                  "originalUrl"
                ) as HTMLInputElement;
                const platformSelect = e.target.elements.namedItem(
                  "platform"
                ) as HTMLSelectElement;
                const contentTypeSelect = e.target.elements.namedItem(
                  "contentType"
                ) as HTMLSelectElement;
                const actionTypeSelect = e.target.elements.namedItem(
                  "actionType"
                ) as HTMLSelectElement;

                const itemData = {
                  title: titleInput.value,
                  originalUrl: urlInput.value,
                  platform: platformSelect.value,
                  contentType: contentTypeSelect.value,
                  actionType: actionTypeSelect.value,
                  thumbnailUrl: undefined,
                  metadata: {},
                  tags: [],
                  captureMethod: "manual",
                };

                await handleCreateSavedItem(itemData);
                titleInput.value = "";
                urlInput.value = "";
              }}
            >
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Title
                </label>
                <input
                  type="text"
                  name="title"
                  required
                  className="w-full px-4 py-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>

              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Original URL
                </label>
                <input
                  type="url"
                  name="originalUrl"
                  required
                  className="w-full px-4 py-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>

              <div className="mb-4 grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Platform
                  </label>
                  <select
                    name="platform"
                    required
                    className="w-full px-4 py-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="web">Web</option>
                    <option value="youtube">YouTube</option>
                    <option value="instagram">Instagram</option>
                    <option value="tiktok">TikTok</option>
                    <option value="twitter">Twitter</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Content Type
                  </label>
                  <select
                    name="contentType"
                    required
                    className="w-full px-4 py-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="article">Article</option>
                    <option value="video">Video</option>
                    <option value="image">Image</option>
                    <option value="bookmark">Bookmark</option>
                  </select>
                </div>
              </div>

              <div className="mb-4 grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Action Type
                  </label>
                  <select
                    name="actionType"
                    required
                    className="w-full px-4 py-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="save">Save</option>
                    <option value="like">Like</option>
                    <option value="view">View</option>
                    <option value="bookmark">Bookmark</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Capture Method
                  </label>
                  <select
                    name="captureMethod"
                    required
                    className="w-full px-4 py-3 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  >
                    <option value="manual">Manual</option>
                    <option value="automatic">Automatic</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-3 px-4 bg-blue-600 text-white font-medium rounded-md hover:bg-blue-700 transition-colors disabled:opacity-50"
              >
                Save Item
              </button>
            </form>
          </div>

          {/* Right: Collections Overview */}
          <div className="bg-white shadow-sm rounded-lg p-6">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">
              Your Collections
            </h2>

            <div className="space-y-4">
              {collections.map((collection: any) => (
                <div
                  key={collection._id || collection.id}
                  className="p-4 border rounded-lg hover:shadow-md transition-shadow"
                >
                  <h4 className="font-medium text-gray-900">
                    {collection.name || "Unnamed Collection"}
                  </h4>
                  <p className="text-sm text-gray-500">
                    {collection.collectionIds?.length || 0} saved items
                  </p>
                  <a
                    href={`/collections/${collection._id || collection.id}`}
                    className="text-blue-600 hover underline text-sm"
                  >
                    View collection
                  </a>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SavedItemsPage;