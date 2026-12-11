# AiPBX Browser roadmap

AiPBX Browser should give office staff a way to prepare calls from a CRM, answer and control calls, and keep up with their extension and queues from the browser.

## Local pilot

- [x] Prepare a typed, pasted or selected number in the existing AiPBX portal dialer.
- [x] Reuse an open portal tab and provide shortcuts to missed calls and voicemail.
- [x] Handle clicked `tel:` links on all websites after an optional browser permission grant.
- [x] Offer direct calling through the portal when the user turns off number review.
- [x] Clean selected numbers and configure international conversion and an outside-line prefix in a separate settings tab.

The dialer, selection menu and clicked telephone links use the same phone number
parser. See the [AiPBX code simplification plan](https://github.com/mahirgul/AiPBX/blob/main/docs/code-simplification.md).

The source review traced the shared parser through the background scripts,
extension pages and registered telephone link scripts. Keep the parser in
all three browser packages and keep call settings in the existing dialer
helper when updating number handling.

## Calling from CRM pages

- [x] Add optional detection of plain-text phone numbers on enabled sites (CRM click-to-call) and CRM screen-pop URL templates.
- [x] Search the AiPBX extension directory with device presence.
- Keep site-by-site controls so only approved CRM and business websites are scanned.

## Live status and notifications

- Connect to AiPBX as one user with a revocable credential and use a single shared connection to the Go service through the PBX HTTPS address.
- [x] Pilot live voicemail arrival notifications with the portal tab closed.
- [x] Show incoming calls with the portal tab closed in Chrome and Edge.
- [x] Add missed-call notifications and an unread badge in Chrome, Edge and Firefox.
- [x] Support live incoming call alerts in Firefox (WebSocket while active + 1-minute alarm poll fallback).
- [x] Set Do Not Disturb and let authorized queue agents join, leave, pause and resume.
- Use AiPBX desktop or mobile notifications when the browser process has exited.

## Browser softphone

- [x] Control the portal's registered web phone from the popup and answer or decline there.
- [x] Add hold, resume, mute, transfer, hangup and call parking for the registered web phone.
- [x] Pin directory favorites for speed dial and exempt short extensions from the outside-line prefix.
- [x] Add an independent persistent pop-out call window, quick redial history, and keyboard shortcuts (`Alt+Shift+D`, `Alt+Shift+P`).
- Add authorized recording controls and server-side CTI (AMI Originate) for desk phones in a future server release.
- Keep contact, call, recording and queue access within the signed-in user's PBX permissions.

## 0.4.0 release checklist

- [x] Build Chrome, Edge and Firefox ZIPs and verify notifications on the demo with the portal tab closed.
- [x] Release server support in [AiPBX 1.82.11](https://github.com/mahirgul/AiPBX/releases/tag/v1.82.11). The extension requires this update for alerts.
- [x] Publish and verify the [HTTPS privacy policy](https://aipbx.bid/browser-privacy/) covering the optional notification permission, short-lived tickets and local event markers.
- [x] Publish the three ZIPs in the [GitHub release](https://github.com/mahirgul/AiPBX-browser/releases/tag/v0.4.0).
- [ ] Review the Chrome, Edge and Firefox submissions with the updated [listing and permission explanations](store/LISTING.md), then send the packages for review.

Proposals beyond this work go in [Ideas](IDEAS.md).
