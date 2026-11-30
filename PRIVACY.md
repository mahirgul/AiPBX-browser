# AiPBX Browser privacy

AiPBX Browser helps you prepare a phone number in your own AiPBX portal and open your call history and voicemail.

## Information kept in the browser

The extension stores your configured AiPBX portal address and right-click menu preference in your browser's local extension storage. Change these in the extension settings. Remove the extension to delete its stored settings.

If you explicitly choose the right-click action, the extension copies the selected text into your browser's session storage so its review page can display it. The review page removes the stored selection after reading it. The browser clears session storage when the extension or browser restarts. The extension puts only a random reference in the review page URL.

## Interaction with the portal

The extension asks for permission to access the HTTPS host you configure. When you choose to prepare a call, it fills the quick dial field on that exact portal origin. It uses the existing portal sign-in session. You decide whether to place the call from the portal. The portal and your organization's phone service handle calls and records under their own policies.

The extension opens the portal when requested. It uses local browser APIs to put a number in the dialer field and does not send that number to a developer or analytics service. It contains no telemetry, ads, or remote application code. It does not read call history, voicemail content, or portal credentials.

For questions, use the [AiPBX Browser issue tracker](https://github.com/mahirgul/AiPBX-browser/issues). Keep phone numbers, account details, and portal credentials out of public reports.
