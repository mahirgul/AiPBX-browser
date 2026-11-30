# AiPBX Browser roadmap

AiPBX Browser should give office staff a way to prepare calls from a CRM, answer and control calls, and keep up with their extension and queues from the browser.

## Local pilot

- [x] Prepare a typed, pasted or selected number in the existing AiPBX portal dialer.
- [x] Reuse an open portal tab and provide shortcuts to missed calls and voicemail.
- [x] Open a number review screen when the user clicks a simple `tel:` link on a website they enable.
- [x] Let users remove a website from phone-link handling.

## Calling from CRM pages

- Add optional detection of plain-text phone numbers on enabled sites, with regional number formatting and a preview before dialing.
- Use the existing AiPBX contact directory for search and caller matching.
- Keep site-by-site controls so only approved CRM and business websites are scanned.

## Live status and notifications

- Connect to AiPBX as one user with a revocable credential and use a single shared connection to the Go service through the PBX HTTPS address.
- [x] Pilot live voicemail arrival notifications with the portal tab closed.
- [x] Show incoming calls with the portal tab closed in Chrome and Edge.
- [x] Add missed-call notifications and an unread badge in Chrome, Edge and Firefox.
- Support live incoming call alerts in Firefox.
- Change presence and do-not-disturb status, and let authorized queue agents log in, log out, pause and resume.
- Use AiPBX desktop or mobile notifications when the browser process has exited.

## Browser softphone

- Open a persistent call window with a dialpad, incoming call controls and WebRTC audio/video using the existing AiPBX phone integration.
- Add hold, mute, transfer and authorized recording, with controls for the current call. Add CTI for supported desk phones.
- Add configurable keys for speed dial, extension status monitoring and call parking.
- Keep contact, call, recording and queue access within the signed-in user's PBX permissions.

## 0.4.0 release checklist

- [x] Build Chrome, Edge and Firefox ZIPs and verify notifications on the demo with the portal tab closed.
- [x] Release server support in [AiPBX 1.82.11](https://github.com/mahirgul/AiPBX/releases/tag/v1.82.11). The extension requires this update for alerts.
- [x] Publish and verify the [HTTPS privacy policy](https://aipbx.bid/browser-privacy/) covering the optional notification permission, short-lived tickets and local event markers.
- [x] Publish the three ZIPs in the [GitHub release](https://github.com/mahirgul/AiPBX-browser/releases/tag/v0.4.0).
- [ ] Review the Chrome, Edge and Firefox submissions with the updated [listing and permission explanations](store/LISTING.md), then send the packages for review.

Proposals beyond this work go in [Ideas](IDEAS.md).
