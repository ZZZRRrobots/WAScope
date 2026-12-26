# WAScope

WAScope visually filters chat rows on WhatsApp Web using a local allowlist.

## Browser support

The same source code is designed for:
- Mozilla Firefox (Manifest V3)
- Google Chrome
- Chromium and compatible Chromium-based browsers that support Manifest V3 extensions

The extension uses the cross-browser `chrome.*` WebExtension compatibility API and does not require separate Firefox and Chrome codebases.

## Install for testing

### Firefox
1. Open `about:debugging#/runtime/this-firefox`.
2. Choose **Load Temporary Add-on**.
3. Select this repository's `manifest.json` file.

### Chrome / Chromium
1. Open `chrome://extensions` (or `chromium://extensions`).
2. Enable **Developer mode**.
3. Choose **Load unpacked**.
4. Select the cloned WAScope repository folder (the folder containing `manifest.json`).

After loading, open or refresh https://web.whatsapp.com/ and open WAScope from the browser toolbar.

## Features

- Select which chats remain visible.
- Save and load local profiles.
- Apply the visual filter automatically after reload.
- Show all chats.
- Pin selected chats to the top where WhatsApp's current DOM structure permits.
- Hide the Archived entry where WhatsApp's current DOM structure permits.
- Treat your own chat like any other chat.

## Limitations and privacy

WAScope only changes the appearance of WhatsApp Web on this device. It is not a security lock. Hidden chats may still be reachable through WhatsApp search, notifications, direct navigation, or other views. WhatsApp can change its interface, which may require selector updates.

WAScope does not send chat data to a server.
