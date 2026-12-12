import { defineContentScript } from "wxt/utils/define-content-script";

function main(): void {
  // Content script ready
}

export default defineContentScript({
  matches: [],
  main,
}) as { matches: string[]; main(): void };