# AiPBX Browser

Chrome and Firefox extension for [AiPBX](https://github.com/mahirgul/AiPBX) users.

**Status: planning, nothing is built yet.**

## Planned first version

- Toolbar status and badge: waiting calls, missed calls, voicemail.
- One-click status change (available, on break, do not disturb).
- Click-to-call on `tel:` links and selected numbers (optional permission, off by default).
- Incoming call notification, also when no portal tab is open.

The extension controls and shows state; the audio (WebRTC) stays in the portal tab or the phone app.

## Design rules

- One background connection shared by all tabs; no per-tab polling.
- A narrow, per-user, revocable key. Never an administrator key.
- The server decides every permission; the extension only shows what it is given.
- Node and TypeScript are used for development and CI only. They never become part of an AiPBX install.

## License

MIT, like AiPBX. See [LICENSE](LICENSE).
