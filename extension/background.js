'use strict';

if (typeof importScripts === 'function') importScripts('phone-number.js', 'portal-dial.js', 'browser-phone.js', 'screen-pop.js', 'notices.js');

const api = globalThis.browser ?? chrome;

const menuId = 'aipbx-prepare-selection';
const dialSettings = ['pbxOrigin', 'reviewBeforeCalling', 'convertPlus', 'outsidePrefix', 'extensionLength'];
let menuRefresh = Promise.resolve();

async function updateMenu() {
    const { selectionMenu, reviewBeforeCalling } = await api.storage.local.get(['selectionMenu', 'reviewBeforeCalling']);
    await api.contextMenus.removeAll();
    if (selectionMenu) {
        await new Promise((resolve, reject) => {
            chrome.contextMenus.create({
                id: menuId,
                title: reviewBeforeCalling === false ? 'Call selected number in AiPBX' : 'Prepare selected number in AiPBX',
                contexts: ['selection'],
                documentUrlPatterns: ['https://*/*'],
            }, () => {
                const error = chrome.runtime.lastError;
                if (error) reject(new Error(error.message));
                else resolve();
            });
        });
    }
}

function refreshMenu() {
    menuRefresh = menuRefresh.then(updateMenu).catch(error => console.error('AiPBX menu:', error.message));
}

api.runtime.onInstalled.addListener(refreshMenu);
api.runtime.onStartup.addListener(refreshMenu);
api.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.selectionMenu || changes.reviewBeforeCalling)) refreshMenu();
});

async function openReview(number, windowId, message = '') {
    const key = `selection-${crypto.randomUUID()}`;
    await api.storage.session.set({ [key]: { number, message } });
    const url = new URL(api.runtime.getURL('dialer.html'));
    url.hash = key;
    try {
        await api.tabs.create({ url: url.href, windowId });
        return true;
    } catch {
        await api.storage.session.remove(key);
        return false;
    }
}

async function handleNumber(number, config, windowId) {
    number = AiPbxDial.cleanNumber(number);
    if (config.reviewBeforeCalling !== false) return openReview(number, windowId);
    try {
        await AiPbxDial.send(config.pbxOrigin, AiPbxDial.formatNumber(number, config), true, windowId);
        return true;
    } catch (error) {
        return openReview(number, windowId, error.message);
    }
}

api.contextMenus.onClicked.addListener(async (info, tab) => {
    if (info.menuItemId !== menuId) return;
    const config = await api.storage.local.get(['selectionMenu', ...dialSettings]);
    if (!config.selectionMenu) return;
    const selected = info.selectionText || '';
    await handleNumber(selected, config, tab?.windowId);
});

const telScriptId = 'aipbx-tel-links';
let telRegistration = Promise.resolve();

function syncTelSites() {
    const update = telRegistration.catch(() => {}).then(async () => {
        const { pbxOrigin, telMode, telSites = [], detectNumbers, selectionPill } = await api.storage.local.get(['pbxOrigin', 'telMode', 'telSites', 'detectNumbers', 'selectionPill']);
        const matches = [];
        if (pbxOrigin && telMode === 'all' && await api.permissions.contains(AiPbxDial.allWebsites)) {
            matches.push(...AiPbxDial.allWebsites.origins);
        }
        for (const origin of pbxOrigin && telMode === undefined ? telSites : []) {
            let hostname = '';
            try {
                const parsed = new URL(origin);
                if (parsed.protocol === 'https:') hostname = parsed.hostname;
            } catch {
                continue;
            }
            if (!hostname || hostname.includes('*')) continue;
            const pattern = `https://${hostname}/*`;
            if (!matches.includes(pattern) && await api.permissions.contains({ origins: [pattern] })) {
                matches.push(pattern);
            }
        }
        const [existing] = await api.scripting.getRegisteredContentScripts({ ids: [telScriptId] });
        if (matches.length) {
            const scripts = ['phone-number.js', 'tel-links.js'];
            if (selectionPill !== false) scripts.push('selection-pill.js');
            if (detectNumbers) scripts.push('page-numbers.js');
            const settings = { id: telScriptId, matches, js: scripts, runAt: 'document_idle' };
            if (existing) await api.scripting.updateContentScripts([settings]);
            else await api.scripting.registerContentScripts([settings]);
        } else if (existing) {
            await api.scripting.unregisterContentScripts({ ids: [telScriptId] });
        }
    });
    telRegistration = update;
    return update;
}

function restoreTelSites() {
    syncTelSites().catch(error => console.error('AiPBX link settings:', error.message));
}

api.runtime.onInstalled.addListener(restoreTelSites);
api.runtime.onStartup.addListener(restoreTelSites);
api.permissions.onAdded.addListener(restoreTelSites);
api.permissions.onRemoved.addListener(restoreTelSites);
api.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.pbxOrigin || changes.telMode || changes.detectNumbers || changes.selectionPill)) restoreTelSites();
});

let popoutWindowId = null;

async function openPopoutWindow() {
    if (popoutWindowId !== null) {
        try {
            await api.windows.update(popoutWindowId, { focused: true });
            return true;
        } catch {
            popoutWindowId = null;
        }
    }
    const url = api.runtime.getURL('dialer.html?popout=1');
    const created = await api.windows.create({
        url,
        type: 'popup',
        width: 390,
        height: 640,
    });
    popoutWindowId = created?.id ?? null;
    return popoutWindowId !== null;
}

api.windows?.onRemoved?.addListener(windowId => {
    if (windowId === popoutWindowId) popoutWindowId = null;
});

api.commands?.onCommand?.addListener(async command => {
    if (command === 'open-popout') {
        await openPopoutWindow().catch(() => {});
        return;
    }
    if (command !== 'dial-selection') return;
    try {
        const [tab] = await api.tabs.query({ active: true, lastFocusedWindow: true });
        const config = await api.storage.local.get(dialSettings);
        if (!config.pbxOrigin || !tab?.id || !tab.url?.startsWith('https://')) {
            await openPopoutWindow();
            return;
        }
        const origin = new URL(tab.url).origin;
        const allowed = await api.permissions.contains(AiPbxDial.hostPermission(origin)).catch(() => false);
        if (!allowed) {
            await openPopoutWindow();
            return;
        }
        const results = await api.scripting.executeScript({
            target: { tabId: tab.id },
            func: () => (window.getSelection ? String(window.getSelection()) : '').slice(0, 120),
        });
        const selected = AiPbxDial.cleanNumber(results?.[0]?.result || '');
        if (selected && AiPbxNumber.isDialable(selected)) {
            await handleNumber(selected, config, tab.windowId);
        } else {
            await openPopoutWindow();
        }
    } catch {
        await openPopoutWindow().catch(() => {});
    }
});

api.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== api.runtime.id) return false;
    const senderUrl = sender.url?.split(/[?#]/)[0];
    const fromDialer = senderUrl === api.runtime.getURL('dialer.html');
    if (message?.type === 'phoneRequest' && fromDialer) {
        AiPbxPhone.request(message.command, message.data).then(respond, error => respond({ ok: false, error: error.message }));
        return true;
    }
    if (message?.type === 'openPopout' && fromDialer) {
        openPopoutWindow().then(ok => respond({ ok }), error => respond({ ok: false, error: error.message }));
        return true;
    }
    if (message?.type === 'syncTelSites' && senderUrl === api.runtime.getURL('options.html')) {
        syncTelSites().then(() => respond({ ok: true }), () => respond({ ok: false }));
        return true;
    }
    if (message?.type === 'sendNumber' && fromDialer && /^\+?\d{1,20}$/.test(message.number ?? '')) {
        (async () => {
            const config = await api.storage.local.get(dialSettings);
            const direct = config.reviewBeforeCalling === false;
            const number = message.internal === true && /^[0-9]{2,8}$/.test(message.number)
                ? message.number : AiPbxDial.formatNumber(message.number, config);
            await AiPbxDial.send(config.pbxOrigin, number, direct, sender.tab?.windowId);
            return direct;
        })().then(direct => respond({ ok: true, direct }), error => respond({ ok: false, error: error.message }));
        return true;
    }
    if (message?.type !== 'reviewTel' || sender.frameId !== 0 ||
        !sender.tab || !/^\+?\d{1,20}$/.test(message.number ?? '')) return false;

    (async () => {
        let url;
        try {
            url = new URL(sender.url);
        } catch {
            return false;
        }
        if (url.protocol !== 'https:') return false;
        const config = await api.storage.local.get(['telMode', 'telSites', ...dialSettings]);
        if (!config.pbxOrigin) return false;
        const permission = config.telMode === 'all' ? AiPbxDial.allWebsites :
            config.telMode === undefined && config.telSites?.includes(url.origin) ? AiPbxDial.hostPermission(url.origin) : null;
        if (!permission || !await api.permissions.contains(permission)) return false;
        return handleNumber(message.number, config, sender.tab.windowId);
    })().then(ok => respond({ ok }), () => respond({ ok: false }));
    return true;
});
