# AiPBX Browser

Chrome and Firefox extension for [AiPBX](https://github.com/mahirgul/AiPBX) users.

**Current release: 0.4.0.**

See the [roadmap](ROADMAP.md) for the first release and [ideas](IDEAS.md) for proposals.

## Try the pilot

- **Chrome or Edge (121+)** — open `chrome://extensions` or `edge://extensions`, enable Developer mode, click **Load unpacked**, and select the `extension/` folder.
- **Firefox desktop (142+)** — open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and select `extension/manifest.json`. A temporary add-on lasts until Firefox restarts.

1. Open the extension settings, enter the HTTPS origin of your AiPBX portal and grant access to that host.
2. Sign in to AiPBX and check that the portal's top bar has the quick dial field.
3. Type or paste a number in the extension and click **Prepare in AiPBX**. The extension reuses a compatible AiPBX tab in the current window or opens a new one. Review the number in quick dial and press **Enter** in the portal to place the call.

To use a number from another web page, enable the right-click action in settings. Select just the number and choose **Prepare selected number in AiPBX**. The extension shows the selection for review before sending it to the portal. It handles ordinary digits, an optional international prefix `+`, common visual separators and pasted simple `tel:` links.

To review a number by clicking a `tel:` link, add the exact HTTPS website under **Settings** and grant access to that host. Reload the website, click a phone link and review the number. Remove the site from the list to turn off this behavior.

**Missed calls** and **Voicemail** open the corresponding views in My Phone using the existing portal session.

The pilot uses the existing portal session and phone permissions. The portal address, enabled phone-link sites and menu preference are stored locally in the browser. The extension accesses the configured PBX and sites you explicitly enable and keeps the selected number in browser session memory until the review form reads it.

## Phone notifications

Phone notifications require AiPBX 1.82.11 or later. Sign in to the portal and choose whether to enable call notifications, voicemail notifications, or both in the extension settings. Grant browser notification permission. Keep the browser running after closing the portal tab.

- Chrome and Edge show incoming call alerts while your extension rings. Click the alert to open My Phone.
- Chrome and Edge receive missed-call and voicemail alerts live. Firefox checks for these events once a minute. Click an alert to open the corresponding My Phone view.
- Missed-call alerts cover unanswered calls offered directly to one extension. Queue and parallel offers can still show incoming call alerts in Chrome and Edge.

## Store packages

Run `python3 scripts/package.py` to build the Chrome, Edge and Firefox upload ZIPs in `dist/`.
See the [store listing and reviewer steps](store/LISTING.md) and the [privacy policy](PRIVACY.md).

## Design rules

- Keep future live status on a single background connection shared by all tabs.
- Use a revocable key scoped to one user for future authenticated background access.
- The server decides every permission; the extension only shows what it is given.
- The pilot loads directly from source with no build step. Development tools stay outside the AiPBX server install.

## License

MIT, like AiPBX. See [LICENSE](LICENSE).
