import { defineBackground } from "wxt/utils/define-background";

function main(): void {
  // Background service worker ready
}

export default defineBackground(main) as { main: () => void };