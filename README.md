# AiPBX Browser

Chrome and Firefox extension for [AiPBX](https://github.com/mahirgul/AiPBX) users.

**Current release: 0.4.0.** The 0.5.0 packages add call controls, a directory and agent settings.

See the [roadmap](ROADMAP.md) for the first release and [ideas](IDEAS.md) for proposals.

## Try the pilot

- **Chrome or Edge (121+)** — open `chrome://extensions` or `edge://extensions`, enable Developer mode, click **Load unpacked**, and select the `extension/` folder.
- **Firefox desktop (142+)** — open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and select `extension/manifest.json`. A temporary add-on lasts until Firefox restarts.

1. Select **Settings** in the extension popup to open the settings tab. Enter the HTTPS origin of your AiPBX portal and grant access to that host.
2. Sign in to AiPBX and check that the portal's top bar has the quick dial field.
3. Type or paste a number in the extension and click **Prepare in AiPBX**. The extension reuses a compatible AiPBX tab in the current window or opens a new one. Review the number in quick dial and press **Enter** in the portal to place the call.

To use a number from another web page, enable the right-click action in settings. Select one number and choose **Prepare selected number in AiPBX**. The extension removes all characters except the digits 0–9 and `+`. The saved number must have at most one `+`, at the beginning.

In 0.5.0, select **Enable phone links on all websites** and grant the browser permission once. Reload any open pages. Clicking a simple `tel:` link on an HTTP or HTTPS page opens the review screen by default. Choose **Turn off phone links** to remove all-site access. If the browser also revokes portal access, restore access to your AiPBX portal only when prompted.

To start a call immediately from a phone link, the right-click action or the extension dialer, clear **Review numbers before calling** and save. The extension calls through the signed-in AiPBX portal's quick dial using your existing phone mode and PBX permissions.

Under **Dialing format**, optionally replace an initial `+` with `00` and enter an outside-line prefix. By default, numbers of up to six digits skip the prefix. Change the limit to match your PBX. A number that still starts with `+` keeps that format. For example, with prefix `9` and conversion enabled, `+43 (1) 234-567` dials as `900431234567`, while `7410` stays `7410`. Leave the prefix field empty to disable it.

**Missed calls** and **Voicemail** open the corresponding views in My Phone using the existing portal session.

The extension uses the existing portal session and phone permissions. It stores the portal address and preferences locally and keeps numbers awaiting review in browser session memory until the review form reads them.

## Call controls, directory and queues

- Keep a signed-in AiPBX portal tab open with its WebRTC phone registered. In the popup, answer or decline the ringing web call. During the call you can mute, unmute, hold, resume, transfer, park or hang up. Parking must be enabled on the PBX.
- Chrome and Edge also offer **Answer** and **Decline** on an incoming alert when the extension detects a ringing web phone in an open portal tab. If the portal tab is closed, you still get the incoming alert, with a shortcut to open the portal.
- Open **Directory and favorites** to search active extensions, see device availability and pin a contact for quick dialing. Favorites are saved locally for that portal.
- Open **Availability and queues** to turn Do Not Disturb on or off, join or leave assigned dynamic queues, and start or end a break. Existing My Phone and call center permissions apply. If the PBX has pending configuration changes, a DND change waits for Apply.
- Directory, transfer, parking and Do Not Disturb require AiPBX 1.82.12 or later. Transfer and parking apply only to the selected two-party web call.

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
