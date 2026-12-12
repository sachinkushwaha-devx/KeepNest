import { defineManifest } from "wxt";

export default defineManifest({
  manifest_version: 3,
  name: "Monorepo Extension",
  version: "1.0.0",
  description: "Chrome extension for the monorepo product",
  permissions: ["storage", "tabs"],
  host_permissions: [],
  action: {
    default_popup: "popup.html",
    default_title: "Monorepo Extension",
  },
  side_panel: {
    default_path: "sidepanel.html",
  },
});