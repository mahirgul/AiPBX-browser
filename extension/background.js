'use strict';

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

api.contextMenus.onClicked.addListener(async info => {
    if (info.menuItemId !== menuId) return;
    const { selectionMenu } = await api.storage.local.get('selectionMenu');
    if (!selectionMenu) return;
    const key = `selection-${crypto.randomUUID()}`;
    const selected = info.selectionText || '';
    await api.storage.session.set({ [key]: selected.length <= 96 ? selected : '' });
    const url = new URL(api.runtime.getURL('dialer.html'));
    url.hash = key;
    try {
        await api.tabs.create({ url: url.href });
    } catch {
        await api.storage.session.remove(key);
    }
});
