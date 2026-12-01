# AiPBX Browser store listing

**Name** AiPBX Browser

**Short description** Prepare calls in AiPBX and get incoming call, missed-call and voicemail alerts.

## Description

Prepare a number in your AiPBX portal without retyping it. Enter or paste a number in the extension, or enable its right-click action and select a number on a web page. Review the number in the AiPBX quick dial field and place the call from the portal. Open missed calls and voicemail from the same toolbar popup.

Enable phone links on all websites with one optional permission. Turn off number review if you want to call directly from clicked links, selected numbers or the toolbar dialer. The Settings page lets you convert an initial + to 00 and set an outside-line prefix.

Use a registered AiPBX web phone to answer, decline, mute, hold, transfer and park calls from the popup. Search the extension directory with device availability, pin favorites, and manage Do Not Disturb and assigned queues where your portal permissions allow it.

On a compatible AiPBX server, turn on phone notifications to see incoming calls in Chrome and Edge, and missed calls or new voicemail in Chrome, Edge and Firefox. Keep the browser running. Clicking a notification opens the corresponding AiPBX view.

AiPBX Browser is for desktop browsers. You need an AiPBX portal with HTTPS and a signed-in account that can use quick dial. Enter your portal address in settings and approve access to that host. AiPBX Browser uses the portal's existing calling and access controls.

## Store privacy form

- **Single purpose** Manage telephone calls and personal phone settings in the user's own AiPBX portal from the browser.
- **Storage** Save the portal origin, user preferences and favorited extensions locally. Keep a selected number temporarily for review. Store unread flags and, where needed, event markers and a short-lived access ticket in browser session memory.
- **Notifications** Show incoming call, missed-call and voicemail alerts from the user's configured AiPBX portal when enabled. Chrome and Edge can offer answer and decline actions for a ringing portal web phone.
- **Alarms** Check for missed calls and voicemail in Firefox and periodically recover the background notification connection.
- **Scripting and portal host access** Fill the quick dial field or control the signed-in web phone on the exact user-configured HTTPS portal origin. The extension invokes the portal's existing phone and queue actions when the user requests them.
- **Optional access to all websites** When the user enables all-site phone links, handle only the `tel:` link they click on an HTTP or HTTPS website. Use its number for review or direct calling, according to their preference. No page text scanning or collection is performed.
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
7. Enable all-site phone links, grant the optional site access and reload a test page containing a `tel:` link. Click the link and verify that the number opens in the review screen. Keep the restricted reviewer account when testing direct calling.
8. Open **Directory and favorites**, search for a test extension such as `7411` and pin it. Check that the favorite appears in the popup. Use the screenshots to review call controls and queue actions that require a registered web phone or agent permissions.

The submitted package includes the readable source. Build the three upload ZIPs from a checkout with `python3 scripts/package.py`.

## Store artwork

- [128×128 package icon](../extension/icons/aipbx-128.png)
- [300×300 listing logo](logo-300.png)
- [440×280 promotional tile](promo-440x280.png)
- [1280×800 call controls, directory and queues](screenshot-call-controls-1280x800.png)
- [1280×800 settings and dialing format](screenshot-settings-1280x800.png)
