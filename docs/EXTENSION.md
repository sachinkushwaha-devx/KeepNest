# Chrome Extension Architecture

## Framework

- WXT (Web Extension Tooling)
- Chrome Manifest V3

## Entry Points

- **Background**: Service worker for long-running tasks
- **Content Scripts**: Injected into web pages
- **Popup**: Browser action popup UI
- **Side Panel**: Chrome side panel UI

## Directory Structure

```
apps/extension/src/
  background/     # Service worker entry
  content_scripts/# Content script entries
  popup/          # Popup UI entry
  side_panel/     # Side panel UI entry
  storage/        # Chrome storage abstractions
  messaging/      # Extension messaging abstractions
  adapters/       # Browser API adapters
```

## Permissions Strategy

- **Minimum required permissions only**
- No `<all_urls>` host permission by default
- Active tab permission only when needed
- Storage permission for extension state
- Permissions declared in `manifest.config.ts` (WXT)

## Communication

- Extension components communicate via Chrome messaging API
- External API calls go to backend via fetch
- Messaging abstractions in `apps/extension/src/messaging/`