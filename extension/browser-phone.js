'use strict';

const AiPbxPhone = (() => {
    const api = globalThis.browser ?? chrome;
    const callActions = ['answer', 'reject', 'hangup', 'mute', 'hold', 'transfer', 'park'];

    async function origin() {
        const { pbxOrigin } = await api.storage.local.get('pbxOrigin');
        let parsed;
        try {
            parsed = pbxOrigin ? new URL(pbxOrigin) : null;
        } catch {
            parsed = null;
        }
        if (!parsed || parsed.protocol !== 'https:' || parsed.origin !== pbxOrigin ||
            !await api.permissions.contains(AiPbxDial.hostPermission(pbxOrigin))) {
            throw new Error('Save your AiPBX portal address in Settings.');
        }
        return pbxOrigin;
    }

    async function serverRead(host, action, q = '') {
        const url = new URL('/api/browser_phone.php', host);
        url.search = new URLSearchParams({ action, q });
        const response = await fetch(url, {
            credentials: 'include', cache: 'no-store', redirect: 'error',
            signal: AbortSignal.timeout(5000),
        });
        if (response.status === 401 || response.status === 403) throw new Error('Sign in to AiPBX with My Phone access.');
        if (response.status === 404) throw new Error('This AiPBX server needs the Browser Phone update.');
        if (!response.ok) throw new Error('AiPBX phone information is unavailable.');
        try {
            return await response.json();
        } catch {
            throw new Error('AiPBX returned an invalid response.');
        }
    }

    async function inPortal(tabId, host, command, data = {}) {
        const [injection] = await api.scripting.executeScript({
            target: { tabId }, world: 'MAIN', func: runPortalCommand, args: [host, command, data],
        });
        return injection?.result;
    }

    async function readCalls(host, data = {}) {
        const tabs = await AiPbxDial.portalTabs(host);
        const states = await Promise.all(tabs.map(async tab => {
            const state = await inPortal(tab.id, host, 'call-state', data).catch(() => null);
            return state?.token ? { ...state, tabId: tab.id } : null;
        }));
        return states.filter(Boolean);
    }

    async function ringingCall(host, extNotices = false) {
        try {
            const ringing = (await readCalls(host, extNotices ? { extNotices: true } : {})).filter(call => call.state === 'incoming');
            if (!ringing.length) return null;
            if (ringing.length === 1) return ringing[0];
            const focused = ringing.some(c => c.focused);
            const peers = [...new Set(ringing.map(c => c.peer).filter(Boolean))];
            return {
                state: 'incoming',
                focused,
                peer: peers.length === 1 ? peers[0] : '',
                token: '',
                tabId: null,
            };
        } catch {
            return null;
        }
    }

    async function setExtNotices(host, enabled) {
        try {
            const parsed = host ? new URL(host) : null;
            if (!parsed || parsed.protocol !== 'https:' || parsed.origin !== host ||
                !await api.permissions.contains(AiPbxDial.hostPermission(host))) return;
            const tabs = await AiPbxDial.portalTabs(host);
            await Promise.all(tabs.map(tab =>
                inPortal(tab.id, host, 'ext-notices', { enabled: !!enabled }).catch(() => null)
            ));
        } catch {}
    }

    async function commandCall(host, command, call, target) {
        if (!callActions.includes(command) || !call?.token || !Number.isInteger(call.tabId)) return { ok: false };
        const tab = await api.tabs.get(call.tabId).catch(() => null);
        if (!tab || tab.discarded || !AiPbxDial.matchesPortal(tab, host)) {
            return { ok: false, error: 'The portal tab changed.' };
        }
        return await inPortal(call.tabId, host, command, { token: call.token, target }).catch(() => null) || { ok: false };
    }

    async function request(command, data = {}) {
        const host = await origin();
        if (command === 'call-state') return { ok: true, call: (await readCalls(host))[0] || null };
        if (command === 'status' || command === 'directory') return { ok: true, ...(await serverRead(host, command, data.q)) };
        if (callActions.includes(command)) {
            return commandCall(host, command, data.call, data.target);
        }
        if (!['queues', 'set-queue', 'pause', 'resume', 'dnd'].includes(command)) return { ok: false };
        const tabs = await AiPbxDial.portalTabs(host);
        if (!tabs.length) throw new Error('Open the signed-in AiPBX portal first.');
        for (const tab of tabs) {
            const out = await inPortal(tab.id, host, command, data).catch(() => null);
            if (out) return out;
        }
        return { ok: false };
    }

    // Serialized into the existing, signed-in AiPBX page. The caller only chooses from the commands below.
    async function runPortalCommand(expectedOrigin, command, data) {
        if (location.origin !== expectedOrigin || typeof headerQuickDialCall !== 'function') return null;
        const failure = (error = 'The call is no longer available in the AiPBX web phone.') => ({ ok: false, error });
        const ccReply = result => result?.success ? { ok: true } : failure(result?.error || 'AiPBX refused the operation.');
        async function phonePost(action, params) {
            const response = await fetch('/api/browser_phone.php?action=' + action, {
                method: 'POST', credentials: 'same-origin', redirect: 'error',
                body: new URLSearchParams({ csrf_token: window.CSRF_TOKEN || '', ...params }),
            });
            const result = await response.json().catch(() => null);
            if (!response.ok || !result?.success) return failure(result?.error || 'AiPBX refused the phone operation.');
            return { ...result, ok: true };
        }

        if (command === 'ext-notices') {
            try {
                delete document.documentElement.dataset.aipbxBrowserExtNotices;
                if (data && data.enabled) {
                    document.documentElement.dataset.aipbxBrowserExtNoticesUntil = String(Date.now() + 60000);
                } else {
                    delete document.documentElement.dataset.aipbxBrowserExtNoticesUntil;
                }
            } catch (_) {}
            return { ok: true };
        }
        if (command === 'dnd') {
            if (typeof data.enabled !== 'boolean') return failure('Choose a Do Not Disturb state.');
            return phonePost('dnd', { enabled: data.enabled ? '1' : '0' });
        }
        if (command === 'queues') {
            if (typeof UIHelper === 'undefined') return failure('Queue access is unavailable for this account.');
            const [memberships, status] = await Promise.all([UIHelper.ccGet('get_queues'), UIHelper.ccGet('get_status')]);
            if (!memberships?.success || !status?.success || !Array.isArray(memberships?.queues)) {
                return failure('Queue access is unavailable for this account.');
            }
            return {
                ok: true,
                queues: memberships.queues.filter(row => row.assigned || row.is_static || row.in_queue)
                    .map(row => ({ name: row.queue_name, title: row.title, joined: row.in_queue, fixed: row.is_static, paused: row.is_paused })),
                paused: !!status.is_paused,
                reasons: Array.isArray(status.reasons) ? status.reasons : [],
            };
        }
        if (command === 'set-queue') {
            if (typeof UIHelper === 'undefined') return failure('Queue access is unavailable for this account.');
            if (!/^[a-zA-Z0-9_-]{1,80}$/.test(data.name ?? '') || typeof data.join !== 'boolean') {
                return failure('Choose a valid queue.');
            }
            return ccReply(await UIHelper.ccPost('toggle_queue', { queue_name: data.name, login: data.join ? '1' : '0' }));
        }
        if (command === 'pause' || command === 'resume') {
            if (typeof UIHelper === 'undefined') return failure('Queue access is unavailable for this account.');
            if (command === 'resume') return ccReply(await UIHelper.ccPost('unpause'));
            const reason = typeof data.reason === 'string' ? data.reason.slice(0, 100) : '';
            return ccReply(await UIHelper.ccPost('pause', { reason }));
        }

        const session = typeof headerJsSipSession === 'undefined' ? null : headerJsSipSession;
        if (!session || session.isEnded()) return command === 'call-state' ? null : failure();
        const active = session.isEstablished();
        const status = active ? 'active' : session.direction === 'incoming' ? 'incoming' : 'outgoing';
        const token = String(session.id || '');
        if (!token) return command === 'call-state' ? null : failure();
        if (command === 'call-state') {
            if (status === 'incoming' && data && data.extNotices) {
                try {
                    delete document.documentElement.dataset.aipbxBrowserExtNotices;
                    document.documentElement.dataset.aipbxBrowserExtNoticesUntil = String(Date.now() + 60000);
                    if (typeof clearDesktopNotification === 'function') clearDesktopNotification();
                } catch (_) {}
            }
            const peer = session.remote_identity;
            return {
                token, state: status, muted: !!session.isMuted().audio, held: !!session.isOnHold().local,
                canHold: active && session._is_confirmed !== false && (session._isReadyToReOffer?.() ?? true),
                focused: !document.hidden && (typeof document.hasFocus === 'function' ? document.hasFocus() : false),
                peer: String(peer?.display_name || peer?.uri?.user || '').slice(0, 100),
            };
        }

        if (token !== data.token) return failure('The call changed. Choose an action for the current call.');
        if (command === 'answer' && status === 'incoming') {
            if (typeof headerPhoneAnswerCall !== 'function') return failure();
            headerPhoneAnswerCall(false);
            return { ok: true };
        }
        if (command === 'reject' && status === 'incoming') {
            if (typeof stopRingtone === 'function') stopRingtone();
            if (typeof clearDesktopNotification === 'function') clearDesktopNotification();
            if (typeof stopTitleBlink === 'function') stopTitleBlink();
            if (typeof hideIncomingCallBanner === 'function') hideIncomingCallBanner();
            session.terminate({ status_code: 486, reason_phrase: 'Busy Here' });
            return { ok: true };
        }
        if (command === 'hangup' && status !== 'incoming') {
            if (typeof stopRingtone === 'function') stopRingtone();
            if (typeof stopRingback === 'function') stopRingback();
            if (typeof clearDesktopNotification === 'function') clearDesktopNotification();
            if (typeof stopTitleBlink === 'function') stopTitleBlink();
            if (typeof hideIncomingCallBanner === 'function') hideIncomingCallBanner();
            session.terminate();
            return { ok: true };
        }
        if (!active) return failure('Wait until the call is connected.');
        if (command === 'mute') {
            if (session.isMuted().audio) session.unmute({ audio: true, video: false });
            else session.mute({ audio: true, video: false });
            return { ok: true };
        }
        if (command === 'hold') {
            const hold = !session.isOnHold().local;
            const changed = hold ? session.hold({ useUpdate: true }) : session.unhold({ useUpdate: true });
            if (!changed) return failure('AiPBX could not change hold. Try again once signaling settles.');
            if (typeof headerIsOnHold !== 'undefined') headerIsOnHold = hold;
            if (typeof updateHoldButtonUI === 'function') updateHoldButtonUI(hold);
            return { ok: true };
        }
        if (command === 'transfer' || command === 'park') {
            if (command === 'transfer' && !/^\+?[0-9]{1,20}$/.test(data.target ?? '')) return failure('Enter a transfer number.');
            const callId = session._request?.call_id;
            if (!callId) return failure();
            return phonePost(command, { call_id: callId, target: data.target || '' });
        }
        return failure();
    }

    return { request, ringingCall, commandCall, setExtNotices };
})();
