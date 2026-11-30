# AiPBX Browser store listing

**Name** AiPBX Browser

**Short description** Send a selected phone number to your AiPBX dialer and open missed calls or voicemail.

## Description

Prepare a number in your AiPBX portal without retyping it. Enter or paste a number in the extension, or enable its right-click action and select a number on a web page. Review the number in the AiPBX quick dial field and place the call from the portal. Open missed calls and voicemail from the same toolbar popup.

AiPBX Browser is for desktop browsers. You need an AiPBX portal with HTTPS and a signed-in account that can use quick dial. Enter your portal address in settings and approve access to that host. AiPBX Browser uses the portal's existing calling and access controls.

## Store privacy form

- **Single purpose** Prepare numbers and open personal phone views in the user's AiPBX portal.
- **Storage** Save the portal origin and menu preference on the device. Selected text is stored in browser session memory until the review page reads it.
- **Scripting and HTTPS host access** Fill the quick dial field on the exact user-configured portal origin. The extension prompts for host permission when that origin is saved.
- **Context menus** Offer an opt-in action on text explicitly selected by the user.
- **Remote code and telemetry** The extension ships all its JavaScript in the ZIP and contains no telemetry.
- **Privacy policy** Use the public [AiPBX Browser privacy policy](https://github.com/mahirgul/AiPBX-browser/blob/main/PRIVACY.md) once live. The policy explains local handling of phone numbers and the portal interaction.
- **Support** [AiPBX Browser issues](https://github.com/mahirgul/AiPBX-browser/issues).

## Test instructions for reviewers

Test portal [sip.aipbx.bid](https://sip.aipbx.bid/). The restricted reviewer account can view My Phone and access quick dial. The reviewer credentials belong in the store's private review form. The reviewer account has no provisioned SIP device and its dial permission group denies destinations by default.

1. Open the portal and sign in with the test account.
2. Open the extension, enter the portal origin, enable the right-click action, and save. Approve access to the portal host.
3. Enter `+43 1 234567` in the extension and choose **Prepare in AiPBX**. The existing portal tab should show `+431234567` in quick dial. Stop at the prefilled number.
4. Open a web page with a dummy number, select it, and choose **Prepare selected number in AiPBX**. Review and prepare it. Verify that the quick dial field contains the normalized number and that no call starts.
5. Use the **Missed calls** and **Voicemail** shortcuts. Verify that each opens the corresponding My Phone view.

The submitted package includes the readable source. Build the three upload ZIPs from a checkout with `python3 scripts/package.py`.

## Store artwork

- [128×128 package icon](../extension/icons/aipbx-128.png)
- [300×300 listing logo](logo-300.png)
- [440×280 promotional tile](promo-440x280.png)
- [1280×800 screenshot](screenshot-1280x800.png)
