'use strict';

const AiPbxDial = (() => {
    const api = globalThis.browser ?? chrome;
    const allWebsites = { origins: ['https://*/*'] };

    function hostPermission(origin) {
        return { origins: [`https://${new URL(origin).hostname}/*`] };
    }

    const { cleanNumber, parseNumber, isDialable } = AiPbxNumber;

    function parseOutsidePrefix(value) {
        if (!/^[0-9]{0,6}$/.test(value)) throw new Error('Enter up to six digits for the outside-line prefix.');
        return value;
    }

    function formatNumber(value, config) {
        let number = parseNumber(value);
        const prefix = parseOutsidePrefix(config.outsidePrefix ?? '');
        const extensionLength = config.extensionLength === undefined ? 6 : config.extensionLength;
        const isExtension = !number.startsWith('+') && /^[0-9]+$/.test(number) && number.length <= extensionLength;
        if (number.startsWith('+') && config.convertPlus === true) number = '00' + number.slice(1);
        if (!isExtension && !number.startsWith('+')) number = prefix + number;
        if (!isDialable(number)) throw new Error('The number is too long after applying the dialing settings.');
        return number;
    }

    function matchesPortal(tab, origin) {
        try {
            return new URL(tab.url).origin === origin;
        } catch {
            return false;
        }
    }

    async function sendToTab(tabId, origin, value, direct, tabWindowId) {
        if (direct) {
            if (tabWindowId !== undefined) await api.windows?.update?.(tabWindowId, { focused: true }).catch(() => {});
            await api.tabs.update(tabId, { active: true });
        }
        const injection = api.scripting.executeScript({
            target: { tabId },
            world: direct ? 'MAIN' : 'ISOLATED',
            func: useQuickDial,
            args: [origin, value, direct],
        });
        // Never retry a direct request if its outcome is unknown after injection.
        const [result] = await (direct ? injection : injection.catch(() => []));
        if (result?.result !== true) return false;
        if (!direct) {
            if (tabWindowId !== undefined) await api.windows?.update?.(tabWindowId, { focused: true }).catch(() => {});
            await api.tabs.update(tabId, { active: true });
        }
        return true;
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

    function useQuickDial(origin, value, direct) {
        if (location.origin !== origin || (direct && typeof globalThis.headerQuickDialCall !== 'function')) {
            return false;
        }
        const field = document.getElementById('header-quick-dial-input');
        if (!(field instanceof HTMLInputElement) || field.disabled ||
            field.readOnly || !field.getClientRects().length) return false;
        field.value = value;
        if (direct) globalThis.headerQuickDialCall(false);
        else field.focus();
        return true;
    }

    async function send(origin, value, direct, windowId) {
        let parsed;
        try {
            parsed = origin ? new URL(origin) : null;
        } catch {
            parsed = null;
        }
        if (!parsed || parsed.protocol !== 'https:' || parsed.origin !== origin ||
            !await api.permissions.contains(hostPermission(origin))) {
            throw new Error('Save settings to grant access to your AiPBX portal.');
        }

        const sameWindowTabs = await portalTabs(origin, windowId === undefined ? { currentWindow: true } : { windowId });
        const allWindowTabs = await portalTabs(origin, {});
        const seen = new Set();
        const orderedTabs = [...sameWindowTabs, ...allWindowTabs].filter(tab => {
            if (seen.has(tab.id)) return false;
            seen.add(tab.id);
            return true;
        });
        for (const tab of orderedTabs) {
            if (await sendToTab(tab.id, origin, value, direct, tab.windowId)) return;
        }

        const tab = await api.tabs.create({ url: origin, active: direct, windowId });
        try {
            if (!matchesPortal(await waitForTab(tab.id), origin)) {
                throw new Error('The portal redirected. Check its address and sign in first.');
            }
            if (!await sendToTab(tab.id, origin, value, direct, tab.windowId)) {
                throw new Error('Quick dial is unavailable. Open the portal and sign in, then try again.');
            }
        } catch (error) {
            if (!direct) await api.tabs.remove(tab.id).catch(() => {});
            throw error;
        }
    }

    async function portalTabs(origin, query = {}) {
        const tabs = await api.tabs.query(query);
        const candidates = tabs.filter(tab => !tab.discarded && tab.status === 'complete' && matchesPortal(tab, origin));
        return candidates.sort((a, b) => Number(b.active) - Number(a.active) || (b.lastAccessed || 0) - (a.lastAccessed || 0));
    }

    return { allWebsites, hostPermission, matchesPortal, cleanNumber, parseNumber, parseOutsidePrefix, formatNumber, portalTabs, send };
})();
