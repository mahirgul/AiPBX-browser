'use strict';

const api = globalThis.browser ?? chrome;
const element = id => document.getElementById(id);
const address = element('address');
const prefix = element('outside-prefix');
const extensionLength = element('extension-length');
const { allWebsites, hostPermission, formatNumber, parseOutsidePrefix } = AiPbxDial;
let pbxOrigin = '';
let allPhoneLinksEnabled = false;

function parseOrigin(value) {
    try {
        const url = new URL(value.trim());
        if (url.protocol === 'https:' && url.hostname && !url.hostname.includes('*') && !url.username && !url.password &&
            url.pathname === '/' && !url.search && !url.hash) return url.origin;
    } catch {
        // Require a complete HTTPS address.
    }
    throw new Error('Enter the HTTPS address of your AiPBX portal.');
}

function safeHostname(value) {
    try {
        const url = new URL(value);
        return url.protocol === 'https:' ? url.hostname : '';
    } catch {
        return '';
    }
}

element('configure').addEventListener('submit', async event => {
    event.preventDefault();
    const status = element('settings-status');
    const save = event.submitter;
    save.disabled = true;
    try {
        const origin = parseOrigin(address.value);
        const voicemailNotices = element('voicemail-notices').checked;
        const callNotices = element('call-notices').checked;
        const review = element('review-before-calling').checked;
        const convertPlus = element('convert-plus').checked;
        const outsidePrefix = parseOutsidePrefix(prefix.value);
        const crmUrlTemplate = AiPbxScreenPop.validateTemplate(element('crm-url-template').value);
        const crmAutoPop = element('crm-auto-pop').checked && !!crmUrlTemplate;
        const permission = hostPermission(origin);
        if (voicemailNotices || callNotices) permission.permissions = ['notifications'];
        if (!await api.permissions.request(permission)) {
            throw new Error('Allow access to your AiPBX portal to prepare numbers.');
        }
        const oldOrigin = pbxOrigin;
        const { phoneFavorites } = await api.storage.local.get('phoneFavorites');
        const prunedFavorites = (phoneFavorites && typeof phoneFavorites === 'object' && !Array.isArray(phoneFavorites) && Array.isArray(phoneFavorites[origin]))
            ? { [origin]: phoneFavorites[origin] }
            : {};
        await api.storage.local.set({
            pbxOrigin: origin, selectionMenu: element('selection-menu').checked, voicemailNotices, callNotices,
            reviewBeforeCalling: review, convertPlus, outsidePrefix, extensionLength: Number(extensionLength.value),
            crmUrlTemplate, crmAutoPop,
            phoneFavorites: prunedFavorites,
        });
        pbxOrigin = origin;
        address.value = origin;
        const oldHost = safeHostname(oldOrigin);
        const newHost = safeHostname(origin);
        if (oldHost && oldHost !== newHost) {
            await releaseHost(oldOrigin);
        }
        if (!voicemailNotices && !callNotices &&
            await api.permissions.contains({ permissions: ['notifications'] }).catch(() => false)) {
            await api.permissions.remove({ permissions: ['notifications'] }).catch(() => {});
        }
        await renderPhoneLinks();
        status.textContent = 'Settings saved.';
    } catch (error) {
        status.textContent = error.message;
    } finally {
        save.disabled = false;
    }
});

async function releaseHost(origin) {
    const hostname = safeHostname(origin);
    if (!hostname) return;
    const { pbxOrigin: portal, telSites = [] } = await api.storage.local.get(['pbxOrigin', 'telSites']);
    if (![portal, ...telSites].some(url => url && safeHostname(url) === hostname)) {
        await api.permissions.remove(hostPermission(origin));
    }
}

async function renderPhoneLinks() {
    const { telMode, telSites = [] } = await api.storage.local.get(['telMode', 'telSites']);
    allPhoneLinksEnabled = telMode === 'all' && await api.permissions.contains(allWebsites);
    const legacy = telMode === undefined && telSites.length > 0;
    element('tel-toggle').textContent = allPhoneLinksEnabled
        ? 'Turn off phone links' : 'Enable phone links on all websites';
    element('tel-legacy-off').hidden = !legacy;
    element('restore-portal').hidden = !pbxOrigin || await api.permissions.contains(hostPermission(pbxOrigin));
    element('tel-description').textContent = legacy ? 'Phone links still work on previously allowed websites.' : '';
}

async function updatePhoneLinks(enable) {
    const status = element('tel-status');
    const toggle = element('tel-toggle');
    const legacyOff = element('tel-legacy-off');
    toggle.disabled = legacyOff.disabled = true;
    try {
        if (enable) {
            if (!pbxOrigin) throw new Error('Save your AiPBX portal address first.');
            if (!await api.permissions.request(allWebsites)) {
                throw new Error('Allow access to websites to handle their phone links.');
            }
            await api.storage.local.set({ telMode: 'all' });
        } else {
            const { telSites = [] } = await api.storage.local.get('telSites');
            await api.storage.local.set({ telMode: 'off' });
            await api.storage.local.remove('telSites');
            const portalPattern = pbxOrigin ? hostPermission(pbxOrigin).origins[0] : '';
            const previous = telSites.flatMap(site => {
                try {
                    return new URL(site).protocol === 'https:' ? hostPermission(site).origins : [];
                } catch {
                    return [];
                }
            });
            const origins = [...new Set([...allWebsites.origins, ...previous.filter(pattern => pattern !== portalPattern)])];
            await api.permissions.remove({ origins });
        }

        const result = await api.runtime.sendMessage({ type: 'syncTelSites' });
        if (!result?.ok) throw new Error('Could not update phone link handling. Reload the extension and try again.');
        status.textContent = enable
            ? 'Enabled. Reload any page that is already open.'
            : 'Phone link handling is off.';
        if (!enable && pbxOrigin && !await api.permissions.contains(hostPermission(pbxOrigin))) {
            // Some browsers remove the narrow grant together with the wildcard.
            if (!await api.permissions.request(hostPermission(pbxOrigin)).catch(() => false)) {
                status.textContent += ' Restore portal access to continue calling.';
            }
        }
    } catch (error) {
        status.textContent = error.message;
    } finally {
        await renderPhoneLinks();
        toggle.disabled = legacyOff.disabled = false;
    }
}

element('tel-toggle').addEventListener('click', () => updatePhoneLinks(!allPhoneLinksEnabled));
element('tel-legacy-off').addEventListener('click', () => updatePhoneLinks(false));
element('selection-pill').addEventListener('change', async event => {
    const checked = event.target.checked;
    await api.storage.local.set({ selectionPill: checked });
    await api.runtime.sendMessage({ type: 'syncTelSites' }).catch(() => {});
    element('tel-status').textContent = checked
        ? 'Floating call button enabled for selected phone numbers on allowed websites. Reload open tabs to activate.'
        : 'Floating call button turned off.';
});
element('detect-numbers').addEventListener('change', async event => {
    const checked = event.target.checked;
    await api.storage.local.set({ detectNumbers: checked });
    await api.runtime.sendMessage({ type: 'syncTelSites' }).catch(() => {});
    element('tel-status').textContent = checked
        ? 'Plain-text number detection enabled on allowed websites. Reload open tabs to scan.'
        : 'Plain-text number detection turned off.';
});
element('restore-portal').addEventListener('click', async () => {
    try {
        const granted = await api.permissions.request(hostPermission(pbxOrigin));
        element('tel-status').textContent = granted ? 'Portal access restored.' : 'Allow access to your AiPBX portal to prepare calls.';
        await renderPhoneLinks();
    } catch (error) {
        element('tel-status').textContent = error.message;
    }
});

function renderNoticeStatus(state) {
    const labels = {
        connected: 'Phone notifications connected.',
        'connected-poll': 'Checking for missed calls and voicemail every minute.',
        'sign-in': 'Sign in to the AiPBX portal to receive notifications.',
        'portal-permission': 'Save settings to permit access to the AiPBX portal.',
        unavailable: 'Phone notifications are unavailable on this portal.',
        reconnecting: 'Reconnecting phone notifications…',
    };
    element('notice-status').textContent = labels[state] || '';
}

function renderExample() {
    try {
        const convertPlus = element('convert-plus').checked;
        const example = convertPlus ? '+431234567' : '031234567';
        const sample = formatNumber(example, { convertPlus, outsidePrefix: prefix.value, extensionLength: Number(extensionLength.value) });
        element('dial-example').textContent = sample === example ? '' : `${example} → ${sample}`;
    } catch {
        element('dial-example').textContent = '';
    }
}

element('convert-plus').addEventListener('change', renderExample);
prefix.addEventListener('input', renderExample);
extensionLength.addEventListener('change', renderExample);

api.storage.onChanged.addListener((changes, area) => {
    if (area === 'session' && changes.noticeStatus) renderNoticeStatus(changes.noticeStatus.newValue);
});

async function initialize() {
    const config = await api.storage.local.get(null);
    if (config.pbxOrigin) {
        try {
            pbxOrigin = parseOrigin(config.pbxOrigin);
            address.value = pbxOrigin;
        } catch {
            pbxOrigin = '';
            address.value = '';
        }
    }
    element('selection-menu').checked = !!config.selectionMenu;
    element('review-before-calling').checked = config.reviewBeforeCalling !== false;
    element('convert-plus').checked = !!config.convertPlus;
    prefix.value = config.outsidePrefix || '';
    extensionLength.value = config.extensionLength ?? 6;
    element('voicemail-notices').checked = !!config.voicemailNotices;
    element('call-notices').checked = !!config.callNotices;
    element('crm-url-template').value = config.crmUrlTemplate || '';
    element('crm-auto-pop').checked = !!config.crmAutoPop;
    element('selection-pill').checked = config.selectionPill !== false;
    element('detect-numbers').checked = !!config.detectNumbers;
    renderNoticeStatus((await api.storage.session.get('noticeStatus')).noticeStatus);
    renderExample();
    await renderPhoneLinks();
}

initialize().catch(error => {
    element('settings-status').textContent = error.message;
});
