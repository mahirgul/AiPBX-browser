(() => {
    'use strict';

    const api = globalThis.browser ?? chrome;
    const alarm = 'aipbx-browser-notices';
    const voicemail = 'aipbx-new-voicemail';
    const missedCall = 'aipbx-missed-call';
    const ringPrefix = 'aipbx-incoming-';
    const ringing = new Map();
    const firefox = typeof api.runtime.getBrowserInfo === 'function';
    let connection;
    let request;
    let retry;
    let failures = 0;
    let generation = 0;
    let lastStatus;
    let activeOrigin = '';
    let activeCallNotices = false;
    let lastExtNoticeRefresh = 0;

    function status(state) {
        if (lastStatus === state) return;
        lastStatus = state;
        return api.storage.session.set({ noticeStatus: state }).catch(() => {});
    }

    async function updateBadge() {
        const unread = await api.storage.session.get(['voicemailUnread', 'missedUnread']);
        const active = unread.voicemailUnread || unread.missedUnread;
        await api.action.setBadgeText({ text: active ? '•' : '' });
        await api.action.setTitle({ title: active ? 'AiPBX Browser — new phone activity' : 'AiPBX Browser' });
    }

    function showNotice(id, title, message, buttons = []) {
        return api.notifications.create(id, {
            type: 'basic',
            iconUrl: api.runtime.getURL('icons/aipbx-128.png'),
            title,
            message,
            ...(buttons.length ? { buttons } : {}),
        }).catch(() => {});
    }

    function notifyVoicemail() {
        api.storage.session.set({ voicemailUnread: true }).catch(() => {});
        showNotice(voicemail, 'AiPBX voicemail', 'You have a new voicemail. Click to open your inbox.');
    }

    function notifyMissedCall() {
        api.storage.session.set({ missedUnread: true }).catch(() => {});
        showNotice(missedCall, 'AiPBX missed call', 'You have a missed call. Click to open call history.');
    }

    function stopRinging(callID) {
        clearTimeout(ringing.get(callID)?.timer);
        ringing.delete(callID);
        api.notifications?.clear(ringPrefix + callID)?.catch(() => {});
    }

    async function showRinging(callID) {
        if (typeof callID !== 'string' || !/^[a-f0-9]{64}$/.test(callID) || ringing.has(callID)) return;
        if (ringing.size >= 10) {
            const oldest = ringing.keys().next().value;
            if (oldest !== undefined) stopRinging(oldest);
        }
        const ring = { timer: setTimeout(() => stopRinging(callID), 45000) };
        ringing.set(callID, ring);
        const { pbxOrigin, crmUrlTemplate, crmAutoPop } = await api.storage.local.get(['pbxOrigin', 'crmUrlTemplate', 'crmAutoPop']);
        if (pbxOrigin) {
            ring.call = await AiPbxPhone.ringingCall(pbxOrigin, true);
            if (!ring.call && ringing.get(callID) === ring) {
                await new Promise(resolve => setTimeout(resolve, 350));
                ring.call = await AiPbxPhone.ringingCall(pbxOrigin, true);
            }
        }
        if (ringing.get(callID) !== ring) return;
        ring.origin = pbxOrigin;
        if (crmAutoPop && crmUrlTemplate && ring.call?.peer && typeof AiPbxScreenPop !== 'undefined') {
            const crmUrl = AiPbxScreenPop.buildUrl(crmUrlTemplate, ring.call.peer);
            if (crmUrl) api.tabs.create({ url: crmUrl }).catch(() => {});
        }
        // If the user is already looking at a focused AiPBX portal tab, the in-page
        // incoming call banner is visible — skip the OS desktop notification.
        if (ring.call?.focused) return;
        const actionable = !!(ring.call?.token && Number.isInteger(ring.call?.tabId));
        const buttons = actionable && api.notifications?.onButtonClicked ? [{ title: 'Answer' }, { title: 'Decline' }] : [];
        const callerText = ring.call?.peer ? `Incoming call from ${ring.call.peer}. Click to open AiPBX.` : 'Your extension is ringing. Click to open the AiPBX portal.';
        await showNotice(ringPrefix + callID, 'AiPBX incoming call', callerText, buttons);
        if (ringing.get(callID) !== ring) api.notifications?.clear(ringPrefix + callID)?.catch(() => {});
    }

    async function pollNotices(origin, ticket, controller, version, config) {
        const response = await fetch(new URL('/chat/api/browser-notices', origin), {
            headers: { Authorization: `Bearer ${ticket}` },
            credentials: 'omit',
            cache: 'no-store',
            redirect: 'error',
            signal: controller.signal,
        });
        if (version !== generation) return;
        if (!response.ok) {
            if (response.status === 401) await api.storage.session.remove('noticeTicket');
            await status('unavailable');
            return;
        }
        const { last_voicemail: voicemailAt, last_missed: missedAt = 0 } = await response.json();
        const { noticeCursor } = await api.storage.session.get('noticeCursor');
        if (version !== generation || ![voicemailAt, missedAt].every(stamp => Number.isSafeInteger(stamp) && stamp >= 0)) return;
        const current = noticeCursor?.origin === origin.origin ? noticeCursor : null;
        const previousVoicemail = current?.voicemail ?? current?.latest ?? 0;
        const previousMissed = current?.missed ?? 0;
        if (current && config.voicemailNotices && voicemailAt > previousVoicemail) notifyVoicemail();
        if (current && config.callNotices && missedAt > previousMissed) notifyMissedCall();
        await api.storage.session.set({
            noticeCursor: { origin: origin.origin, voicemail: Math.max(voicemailAt, previousVoicemail),
                missed: Math.max(missedAt, previousMissed) },
        });
        await status('connected-poll');
    }

    function reconnect(version) {
        const delay = Math.min(1000 * (2 ** Math.min(failures++, 6)), 60000);
        clearTimeout(retry);
        retry = setTimeout(() => {
            if (version === generation) connect();
        }, delay);
    }

    async function connect() {
        if (connection || request) return;
        const version = generation;
        const controller = new AbortController();
        request = controller;
        let guard;
        try {
            const config = await api.storage.local.get(['pbxOrigin', 'voicemailNotices', 'callNotices']);
            const { pbxOrigin, voicemailNotices, callNotices } = config;
            if (version !== generation) return;
            if (!pbxOrigin || (!voicemailNotices && !callNotices) ||
                !await api.permissions.contains({ permissions: ['notifications'] })) {
                if (pbxOrigin) AiPbxPhone.setExtNotices(pbxOrigin, false).catch(() => {});
                await api.alarms.clear(alarm);
                await status('disabled');
                return;
            }
            if (!callNotices) AiPbxPhone.setExtNotices(pbxOrigin, false).catch(() => {});
            if (!await api.alarms.get(alarm)) await api.alarms.create(alarm, { periodInMinutes: 1 });
            const origin = new URL(pbxOrigin);
            if (version !== generation || origin.protocol !== 'https:' || origin.origin !== pbxOrigin) return;
            if (!await api.permissions.contains({ origins: [`https://${origin.hostname}/*`] })) {
                await status('portal-permission');
                return;
            }

            guard = setTimeout(() => controller.abort(), 8000);
            const { noticeTicket } = firefox ? await api.storage.session.get('noticeTicket') : {};
            let ticket = noticeTicket?.origin === origin.origin && noticeTicket.expires > Date.now() + 15000
                ? noticeTicket.value : '';
            if (!ticket) {
                const response = await fetch(new URL('/api/browser_notices.php', origin), {
                    credentials: 'include',
                    cache: 'no-store',
                    redirect: 'error',
                    signal: controller.signal,
                });
                if (version !== generation) return;
                if (!response.ok) {
                    AiPbxPhone.setExtNotices(origin.origin, false).catch(() => {});
                    await status(response.status === 401 ? 'sign-in' : 'unavailable');
                    return;
                }
                const payload = await response.json();
                if (version !== generation) return;
                if (!/^\d+\.\d{2,8}\.\d+\.\d+\.[a-f0-9]{64}$/.test(payload.ticket ?? '')) {
                    AiPbxPhone.setExtNotices(origin.origin, false).catch(() => {});
                    await status('unavailable');
                    return;
                }
                ticket = payload.ticket;
                if (firefox) {
                    // The event page may suspend between polls. Session storage is in memory.
                    await api.storage.session.set({
                        noticeTicket: { origin: origin.origin, value: ticket, expires: Date.now() + 270000 },
                    });
                }
            }
            if (version !== generation) return;
            if (firefox) {
                await pollNotices(origin, ticket, controller, version, config);
                if (version !== generation) return;
                // Also open a live WebSocket while the Firefox event page is awake so incoming calls alert immediately.
            }
            const url = new URL('/chat/ws', origin);
            url.protocol = 'wss:';
            const socket = new WebSocket(url, ['aipbx-browser-notices', ticket]);
            connection = socket;
            let heartbeat = setTimeout(() => socket.close(), 25000);
            socket.onmessage = event => {
                if (connection !== socket || version !== generation) return;
                let message;
                try {
                    message = JSON.parse(event.data);
                } catch {
                    return;
                }
                clearTimeout(heartbeat);
                heartbeat = setTimeout(() => socket.close(), 28000);
                if (message.event === 'ready') {
                    if (failures > 0) failures = 0;
                    status('connected');
                    activeOrigin = origin.origin;
                    activeCallNotices = !!callNotices;
                    lastExtNoticeRefresh = Date.now();
                    AiPbxPhone.setExtNotices(origin.origin, !!callNotices).catch(() => {});
                } else if (message.event === 'voicemail' && voicemailNotices) {
                    notifyVoicemail();
                } else if (message.event === 'missed-call' && callNotices) {
                    notifyMissedCall();
                } else if (message.event === 'call-ringing' && callNotices) {
                    showRinging(message.call_id).catch(() => {});
                } else if (message.event === 'call-ring-ended' && ringing.has(message.call_id)) {
                    stopRinging(message.call_id);
                }
                if (callNotices && Date.now() - lastExtNoticeRefresh >= 30000) {
                    lastExtNoticeRefresh = Date.now();
                    AiPbxPhone.setExtNotices(origin.origin, true).catch(() => {});
                }
            };
            socket.onclose = () => {
                clearTimeout(heartbeat);
                if (connection !== socket) return;
                connection = null;
                activeOrigin = '';
                activeCallNotices = false;
                lastExtNoticeRefresh = 0;
                AiPbxPhone.setExtNotices(origin.origin, false).catch(() => {});
                for (const id of ringing.keys()) stopRinging(id);
                status('reconnecting');
                reconnect(version);
            };
        } catch {
            if (version === generation) await status('unavailable');
        } finally {
            clearTimeout(guard);
            if (request === controller) request = null;
        }
    }

    function restart() {
        generation++;
        clearTimeout(retry);
        request?.abort();
        request = null;
        const socket = connection;
        connection = null;
        const prevOrigin = activeOrigin;
        activeOrigin = '';
        activeCallNotices = false;
        lastExtNoticeRefresh = 0;
        if (prevOrigin) AiPbxPhone.setExtNotices(prevOrigin, false).catch(() => {});
        socket?.close();
        for (const id of ringing.keys()) stopRinging(id);
        failures = 0;
        connect();
    }

    api.runtime.onStartup.addListener(restart);
    api.runtime.onInstalled.addListener(restart);
    api.alarms.onAlarm.addListener(event => {
        if (event.name !== alarm) return;
        if (connection && activeCallNotices && activeOrigin) {
            lastExtNoticeRefresh = Date.now();
            AiPbxPhone.setExtNotices(activeOrigin, true).catch(() => {});
        }
        connect();
    });
    api.permissions.onRemoved.addListener(restart);
    api.storage.onChanged.addListener((changes, area) => {
        if (area === 'session' && (changes.voicemailUnread || changes.missedUnread)) {
            updateBadge().catch(() => {});
            return;
        }
        if (area === 'local' && (changes.voicemailNotices || changes.callNotices || changes.pbxOrigin)) {
            if (changes.pbxOrigin?.oldValue) {
                AiPbxPhone.setExtNotices(changes.pbxOrigin.oldValue, false).catch(() => {});
            }
            api.storage.session.remove(['noticeCursor', 'noticeTicket']).catch(() => {});
            if (changes.pbxOrigin || changes.voicemailNotices?.newValue === false) {
                api.storage.session.set({ voicemailUnread: false }).catch(() => {});
                api.notifications?.clear(voicemail)?.catch(() => {});
            }
            if (changes.pbxOrigin || changes.callNotices?.newValue === false) {
                api.storage.session.set({ missedUnread: false }).catch(() => {});
                api.notifications?.clear(missedCall)?.catch(() => {});
            }
            restart();
        }
    });
    async function openPhoneNotice(id) {
        if (id !== voicemail && id !== missedCall && !id.startsWith(ringPrefix)) return;
        const config = await api.storage.local.get(['pbxOrigin', 'voicemailNotices', 'callNotices']);
        let origin = null;
        if (config.pbxOrigin) {
            try {
                const parsed = new URL(config.pbxOrigin);
                if (parsed.protocol === 'https:' && parsed.origin === config.pbxOrigin) origin = parsed;
            } catch {
                origin = null;
            }
        }
        if (origin) {
            if (id === voicemail && config.voicemailNotices) {
                await api.tabs.create({ url: new URL('/my-phone?tab=voicemail', origin).href });
            } else if (id === missedCall && config.callNotices) {
                await api.tabs.create({ url: new URL('/my-phone?tab=history&filter=missed', origin).href });
            } else if (id.startsWith(ringPrefix) && config.callNotices) {
                await api.tabs.create({ url: new URL('/my-phone', origin).href });
            }
        }
        if (id === voicemail) await api.storage.session.set({ voicemailUnread: false });
        if (id === missedCall) await api.storage.session.set({ missedUnread: false });
        await api.notifications.clear(id);
    }
    async function onCallButton(id, index) {
        if (!id.startsWith(ringPrefix) || (index !== 0 && index !== 1)) return;
        const callID = id.slice(ringPrefix.length);
        const ring = ringing.get(callID);
        if (!ring?.call?.token || !Number.isInteger(ring.call.tabId)) return;
        const result = await AiPbxPhone.commandCall(ring.origin, index === 0 ? 'answer' : 'reject', ring.call).catch(() => null);
        if (index === 0 && result?.ok) {
            await api.tabs.update(ring.call.tabId, { active: true }).catch(() => {});
        }
        stopRinging(callID);
    }

    function registerNotificationActions() {
        api.notifications?.onClicked.addListener(openPhoneNotice);
        api.notifications?.onButtonClicked?.addListener(onCallButton);
    }
    registerNotificationActions();
    api.permissions.onAdded.addListener(event => {
        if ((event.permissions ?? []).includes('notifications')) {
            registerNotificationActions();
            restart();
        }
    });
})();
