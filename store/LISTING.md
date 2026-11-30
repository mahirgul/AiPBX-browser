# AiPBX Browser store listing

**Name** AiPBX Browser

**Short description** Prepare calls in AiPBX and get incoming call, missed-call and voicemail alerts.

## Description

Prepare a number in your AiPBX portal without retyping it. Enter or paste a number in the extension, or enable its right-click action and select a number on a web page. Review the number in the AiPBX quick dial field and place the call from the portal. Open missed calls and voicemail from the same toolbar popup.

On a compatible AiPBX server, turn on phone notifications to see incoming calls in Chrome and Edge, and missed calls or new voicemail in Chrome, Edge and Firefox. Keep the browser running. Clicking a notification opens the corresponding AiPBX view.

AiPBX Browser is for desktop browsers. You need an AiPBX portal with HTTPS and a signed-in account that can use quick dial. Enter your portal address in settings and approve access to that host. AiPBX Browser uses the portal's existing calling and access controls.

## Store privacy form

- **Single purpose** Access the user's own AiPBX phone features from the browser, including preparing calls, personal phone views and phone alerts.
- **Storage** Save the portal origin, enabled phone-link sites and user preferences. Keep selected text temporarily until the review page reads it. Store unread notification flags and, where needed, event markers and a short-lived access ticket in browser session memory.
- **Notifications** Show incoming call, missed-call and voicemail alerts from the user's configured AiPBX portal when the user enables them.
- **Alarms** Check for missed calls and voicemail in Firefox and periodically recover the background notification connection.
- **Scripting and HTTPS host access** Fill the quick dial field on the exact user-configured portal origin. The extension prompts for host permission when that origin is saved.
- **Context menus** Offer an opt-in action on text explicitly selected by the user.
- **Remote code and telemetry** The extension ships all its JavaScript in the ZIP and contains no telemetry.
- **Privacy policy** Use the public [AiPBX Browser privacy policy](https://aipbx.bid/browser-privacy/). It covers local handling of phone numbers, portal interaction and optional notifications.
- **Support** [AiPBX Browser issues](https://github.com/mahirgul/AiPBX-browser/issues).

## Test instructions for reviewers

Test portal [sip.aipbx.bid](https://sip.aipbx.bid/). The restricted reviewer account can view My Phone and access quick dial. The reviewer credentials belong in the store's private review form. The reviewer account has no provisioned SIP device and its dial permission group denies destinations by default.

1. Open the portal and sign in with the test account.
2. Open the extension, enter the portal origin, enable the right-click action, and save. Approve access to the portal host.
3. Enter `+43 1 234567` in the extension and choose **Prepare in AiPBX**. The existing portal tab should show `+431234567` in quick dial. Stop at the prefilled number.
4. Open a web page with a dummy number, select it, and choose **Prepare selected number in AiPBX**. Review and prepare it. Verify that the quick dial field contains the normalized number and that no call starts.
5. Use the **Missed calls** and **Voicemail** shortcuts. Verify that each opens the corresponding My Phone view.
6. Enable either phone notification option and grant the optional notification permission. Verify that the extension settings show a connected status in Chrome or Edge, or a status indicating periodic checks in Firefox.

The submitted package includes the readable source. Build the three upload ZIPs from a checkout with `python3 scripts/package.py`.

## Store artwork

- [128×128 package icon](../extension/icons/aipbx-128.png)
- [300×300 listing logo](logo-300.png)
- [440×280 promotional tile](promo-440x280.png)
- [1280×800 screenshot](screenshot-1280x800.png)
