# AiPBX Browser privacy

AiPBX Browser helps you prepare a phone number in your own AiPBX portal and open your call history and voicemail.

## Information kept in the browser

The extension stores your configured AiPBX portal address, favorited extensions and names, and your phone-link, number review, dialing format, notification and right-click menu preferences in your browser's local extension storage. Change these in the extension settings. Remove the extension to delete its stored settings.

The extension stores your selected phone number in browser session storage when review is enabled or when direct dialing cannot start and the extension opens the review page instead. The review page removes the selection after reading it. The browser clears session storage when the extension or browser restarts. The review page URL contains only a random reference to the selection.

## Phone links on websites

If you enable phone links on all websites, the extension requests optional access to HTTP and HTTPS pages to handle links you click. It reads the number in the clicked `tel:` link. It does not scan page text for numbers. You can turn off phone-link handling and remove the all-sites permission from the extension settings. Websites you enabled in 0.4.0 keep their existing behavior until you turn off phone links or allow all-site access.

## Phone notifications

If you enable phone notifications, the extension uses your existing signed-in portal session to obtain a short-lived, read-only notification ticket. It keeps the ticket in memory while connecting to your HTTPS AiPBX service. Firefox keeps the short-lived ticket and missed-call and voicemail event markers in browser session storage to check for new events once a minute. Live call events include a hashed call identifier so the extension can dismiss the right alert when ringing ends. Browser notifications contain no caller name, phone number, audio or transcript. Clicking an alert opens the relevant portal screen. On browsers that show Answer and Decline buttons, the background extension reads the ringing call’s current state and identifier inside the signed-in portal page to target that call. It may read the caller name or number along with that state. It keeps this information in memory while the alert is active. You can turn call and voicemail notifications on or off separately.

## Interaction with the portal

The extension asks for permission to access the HTTPS portal host you configure. The review option is on by default. If you turn it off, your click on a phone link or your explicit use of the right-click action or extension's Call button sends the number to your configured portal and starts a call using its existing quick dial. The portal and your organization's phone service handle calls and records under their own policies.

The extension opens the portal when requested. It uses local browser APIs to put a number in the dialer field and does not send that number to a developer or analytics service. It contains no telemetry, ads, or remote application code. It does not read call history, voicemail content, or portal credentials.

The popup uses your signed-in portal session to search your PBX extension directory and read device availability, your queue memberships and your current web phone call state. The extension sends search queries and requested phone or queue actions only to your configured portal. It displays the current caller name or number in the popup for the duration of the call and does not save it. The AiPBX portal's existing web phone handles the media and microphone permission.

For questions, use the [AiPBX Browser issue tracker](https://github.com/mahirgul/AiPBX-browser/issues). Keep phone numbers, account details, and portal credentials out of public reports.
