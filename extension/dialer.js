'use strict';

const api = globalThis.browser ?? chrome;

const element = id => document.getElementById(id);
const address = element('address');
const number = element('number');
const prepare = element('prepare');
let pbxOrigin = '';

function parseOrigin(value, name = 'your AiPBX portal') {
    try {
        const url = new URL(value.trim());
        if (url.protocol === 'https:' && url.hostname && !url.hostname.includes('*') && !url.username && !url.password &&
            url.pathname === '/' && !url.search && !url.hash) return url.origin;
    } catch {
        // Require a complete HTTPS address.
    }
    throw new Error(`Enter the HTTPS address of ${name}.`);
}

function hostPermission(origin) {
    return { origins: [`https://${new URL(origin).hostname}/*`] };
}

function parseNumber(value) {
    let candidate = value.trim();
    if (/^tel:/i.test(candidate)) {
        try {
            candidate = decodeURIComponent(candidate.slice(4));
        } catch {
            throw new Error('Enter one valid phone number.');
        }
    }
    if (!/^[+\d().\-\p{Zs}]+$/u.test(candidate)) throw new Error('Enter one valid phone number.');
    const compact = candidate.replace(/[().\-\p{Zs}]/gu, '');
    if (!/^\+?\d{1,20}$/.test(compact)) throw new Error('Enter one valid phone number.');
    return compact;
}

function setOrigin(origin) {
    pbxOrigin = origin;
    element('portal-links').hidden = !origin;
    prepare.disabled = !origin;
    if (origin) {
        element('portal').href = origin;
        element('missed').href = new URL('/my-phone?tab=history&filter=missed', origin);
        element('voicemail').href = new URL('/my-phone?tab=voicemail', origin);
    }
}

function matchesPortal(tab, origin) {
    try {
        return new URL(tab.url).origin === origin;
    } catch {
        return false;
    }
}

async function prepareInTab(tabId, origin, value) {
    const [injection] = await api.scripting.executeScript({
        target: { tabId },
        func: fillDialer,
        args: [origin, value],
    });
    return injection?.result === true;
}

async function reusePortalTab(origin, value) {
    const tabs = await api.tabs.query({ currentWindow: true });
    const candidates = tabs.filter(tab => !tab.discarded && tab.status === 'complete' && matchesPortal(tab, origin));
    candidates.sort((a, b) => Number(b.active) - Number(a.active) || b.lastAccessed - a.lastAccessed);
    for (const tab of candidates) {
        // A tab may have navigated or closed since discovery.
        if (!await prepareInTab(tab.id, origin, value).catch(() => false)) continue;
        await api.tabs.update(tab.id, { active: true });
        return true;
    }
    return false;
}

function waitForTab(tabId) {
    return new Promise((resolve, reject) => {
        const stopped = new Error('The AiPBX tab closed or took too long to load.');
        const timeout = setTimeout(() => finish(reject, stopped), 12000);

        function finish(callback, value) {
            clearTimeout(timeout);
            api.tabs.onUpdated.removeListener(onUpdated);
            api.tabs.onRemoved.removeListener(onRemoved);
            callback(value);
        }

        function onUpdated(id, change, tab) {
            if (id === tabId && change.status === 'complete') finish(resolve, tab);
        }

        function onRemoved(id) {
            if (id === tabId) finish(reject, stopped);
        }

        api.tabs.onUpdated.addListener(onUpdated);
        api.tabs.onRemoved.addListener(onRemoved);
        api.tabs.get(tabId).then(tab => {
            if (tab.status === 'complete') finish(resolve, tab);
        }, error => finish(reject, error));
    });
}

function fillDialer(origin, value) {
    // This function is serialized and runs in the portal's isolated extension world.
    if (location.origin !== origin) return false;
    const field = document.getElementById('header-quick-dial-input');
    if (!(field instanceof HTMLInputElement) || field.disabled ||
        field.readOnly || !field.getClientRects().length) return false;
    field.value = value;
    field.focus();
    return true;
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
        const permission = hostPermission(origin);
        if (voicemailNotices || callNotices) permission.permissions = ['notifications'];
        if (!await api.permissions.request(permission)) {
            throw new Error('Allow access to your AiPBX portal to prepare numbers.');
        }
        const oldOrigin = pbxOrigin;
        await api.storage.local.set({ pbxOrigin: origin, selectionMenu: element('selection-menu').checked, voicemailNotices, callNotices });
        setOrigin(origin);
        address.value = origin;
        if (oldOrigin && new URL(oldOrigin).hostname !== new URL(origin).hostname) {
            await releaseHost(oldOrigin);
        }
        status.textContent = 'Settings saved.';
    } catch (error) {
        status.textContent = error.message;
    } finally {
        save.disabled = false;
    }
});

async function releaseHost(origin) {
    const { pbxOrigin: portal, telSites = [] } = await api.storage.local.get(['pbxOrigin', 'telSites']);
    const hostname = new URL(origin).hostname;
    if (![portal, ...telSites].some(url => url && new URL(url).hostname === hostname)) {
        await api.permissions.remove(hostPermission(origin));
    }
}

async function renderTelSites() {
    const { telSites = [] } = await api.storage.local.get('telSites');
    const list = element('tel-sites');
    list.replaceChildren(...telSites.map(origin => {
        const item = document.createElement('li');
        const label = document.createElement('span');
        label.textContent = origin;
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = 'Remove';
        remove.setAttribute('aria-label', `Remove ${origin}`);
        remove.addEventListener('click', async () => {
            const status = element('tel-status');
            try {
                const { telSites: current = [] } = await api.storage.local.get('telSites');
                await api.storage.local.set({ telSites: current.filter(site => site !== origin) });
                await releaseHost(origin);
                await syncTelSettings();
                status.textContent = 'Website removed.';
            } catch (error) {
                status.textContent = error.message;
            }
        });
        item.append(label, remove);
        return item;
    }));
}

async function syncTelSettings() {
    await renderTelSites();
    const result = await api.runtime.sendMessage({ type: 'syncTelSites' });
    if (!result?.ok) throw new Error('Could not update phone link handling. Reload the extension and try again.');
}

element('configure-tel').addEventListener('submit', async event => {
    event.preventDefault();
    const status = element('tel-status');
    const field = element('tel-site');
    const button = event.submitter;
    button.disabled = true;
    try {
        if (!pbxOrigin) throw new Error('Save your AiPBX portal address first.');
        const origin = parseOrigin(field.value, 'the website');
        if (!await api.permissions.request(hostPermission(origin))) {
            throw new Error('Allow access to this website to handle its phone links.');
        }
        const { telSites = [] } = await api.storage.local.get('telSites');
        await api.storage.local.set({ telSites: [...new Set([...telSites, origin])] });
        await syncTelSettings();
        field.value = '';
        status.textContent = 'Website added. Reload its open pages to use the phone links.';
    } catch (error) {
        status.textContent = error.message;
    } finally {
        button.disabled = false;
    }
});

element('dial').addEventListener('submit', async event => {
    event.preventDefault();
    const status = element('dial-status');
    const origin = pbxOrigin;
    prepare.disabled = true;
    let tabId;
    try {
        const value = parseNumber(number.value);
        if (!origin || !await api.permissions.contains(hostPermission(origin))) {
            element('settings').open = true;
            throw new Error('Save settings to grant access to your AiPBX portal.');
        }
        if (await reusePortalTab(origin, value)) {
            status.textContent = 'Number prepared. Press Enter in the portal dialer when ready.';
            return;
        }
        const tab = await api.tabs.create({ url: origin, active: false });
        tabId = tab.id;
        const loaded = await waitForTab(tabId);
        if (!matchesPortal(loaded, origin)) {
            throw new Error('The portal redirected. Check its address and sign in first.');
        }
        if (!await prepareInTab(tabId, origin, value)) {
            throw new Error('Quick dial is unavailable. Open the portal and sign in, then try again.');
        }
        await api.tabs.update(tabId, { active: true });
        tabId = undefined;
        status.textContent = 'Number prepared. Press Enter in the portal dialer when ready.';
    } catch (error) {
        if (tabId !== undefined) await api.tabs.remove(tabId).catch(() => {});
        status.textContent = error.message;
    } finally {
        prepare.disabled = !pbxOrigin;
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

api.storage.onChanged.addListener((changes, area) => {
    if (area === 'session' && changes.noticeStatus) renderNoticeStatus(changes.noticeStatus.newValue);
});

for (const [id, flag] of [['voicemail', 'voicemailUnread'], ['missed', 'missedUnread']]) {
    element(id).addEventListener('click', () => {
        api.storage.session.set({ [flag]: false }).catch(() => {});
    });
}

async function initialize() {
    const config = await api.storage.local.get(['pbxOrigin', 'selectionMenu', 'voicemailNotices', 'callNotices']);
    if (config.pbxOrigin) {
        setOrigin(parseOrigin(config.pbxOrigin));
        address.value = pbxOrigin;
    } else {
        element('settings').open = true;
    }
    element('selection-menu').checked = !!config.selectionMenu;
    element('voicemail-notices').checked = !!config.voicemailNotices;
    element('call-notices').checked = !!config.callNotices;
    renderNoticeStatus((await api.storage.session.get('noticeStatus')).noticeStatus);
    await renderTelSites();
    const key = location.hash.slice(1);
    if (/^selection-[a-f0-9-]{36}$/.test(key)) {
        history.replaceState(null, '', location.pathname);
        const data = await api.storage.session.get(key);
        await api.storage.session.remove(key);
        const selected = data[key];
        if (!selected) {
            element('dial-status').textContent = 'Select just the phone number and try again.';
        } else {
            number.value = selected;
        }
    }
}

initialize().catch(error => {
    element('settings').open = true;
    element('settings-status').textContent = error.message;
});
