'use strict';

if (typeof importScripts === 'function') importScripts('notices.js');

const api = globalThis.browser ?? chrome;

const menuId = 'aipbx-prepare-selection';
let menuRefresh = Promise.resolve();

async function updateMenu() {
    const { selectionMenu } = await api.storage.local.get('selectionMenu');
    await api.contextMenus.removeAll();
    if (selectionMenu) {
        await new Promise((resolve, reject) => {
            chrome.contextMenus.create({
                id: menuId,
                title: 'Prepare selected number in AiPBX',
                contexts: ['selection'],
                documentUrlPatterns: ['https://*/*', 'http://*/*'],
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
    if (area === 'local' && changes.selectionMenu) refreshMenu();
});

async function openReview(number) {
    const key = `selection-${crypto.randomUUID()}`;
    await api.storage.session.set({ [key]: number });
    const url = new URL(api.runtime.getURL('dialer.html'));
    url.hash = key;
    try {
        await api.tabs.create({ url: url.href });
        return true;
    } catch {
        await api.storage.session.remove(key);
        return false;
    }
}

api.contextMenus.onClicked.addListener(async info => {
    if (info.menuItemId !== menuId) return;
    const { selectionMenu } = await api.storage.local.get('selectionMenu');
    if (!selectionMenu) return;
    const selected = info.selectionText || '';
    await openReview(selected.length <= 96 ? selected : '');
});

const telScriptId = 'aipbx-tel-links';
let telRegistration = Promise.resolve();

function syncTelSites() {
    const update = telRegistration.catch(() => {}).then(async () => {
        const { telSites = [] } = await api.storage.local.get('telSites');
        const matches = [];
        for (const origin of telSites) {
            const hostname = new URL(origin).hostname;
            if (!hostname || hostname.includes('*')) continue;
            const pattern = `https://${hostname}/*`;
            if (!matches.includes(pattern) && await api.permissions.contains({ origins: [pattern] })) {
                matches.push(pattern);
            }
        }
        const [existing] = await api.scripting.getRegisteredContentScripts({ ids: [telScriptId] });
        if (matches.length) {
            const settings = { id: telScriptId, matches, js: ['tel-links.js'], runAt: 'document_idle' };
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
api.permissions.onRemoved.addListener(restoreTelSites);

api.runtime.onMessage.addListener((message, sender, respond) => {
    if (message?.type === 'syncTelSites' && sender.url?.split('#')[0] === api.runtime.getURL('dialer.html')) {
        syncTelSites().then(() => respond({ ok: true }), () => respond({ ok: false }));
        return true;
    }
    if (message?.type !== 'reviewTel' || sender.frameId !== 0 ||
        !sender.tab || !/^\+?\d{1,20}$/.test(message.number ?? '')) return false;

    (async () => {
        const origin = new URL(sender.url).origin;
        const { pbxOrigin, telSites = [] } = await api.storage.local.get(['pbxOrigin', 'telSites']);
        if (!pbxOrigin || !telSites.includes(origin)) return false;
        if (!await api.permissions.contains({ origins: [`https://${new URL(origin).hostname}/*`] })) return false;
        return openReview(message.number);
    })().then(ok => respond({ ok }), () => respond({ ok: false }));
    return true;
});
