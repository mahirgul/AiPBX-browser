(() => {
    'use strict';

    const api = globalThis.browser ?? chrome;
    const element = id => document.getElementById(id);
    const callPanel = element('call-panel');
    const callButtons = Array.from(callPanel.querySelectorAll('button[data-call]'));
    const search = element('directory-search');
    const presenceLabels = { available: 'Available', busy: 'On a call', ringing: 'Ringing', dnd: 'Do Not Disturb', offline: 'Offline', unknown: 'Unknown' };
    let portal = '';
    let phone = null;
    let call = null;
    let callReading = false;
    let callBusy = false;
    let agentBusy = false;
    let agent = null;
    let directory = [];
    let favorites = [];
    let crmUrlTemplate = '';
    let searchTimer;
    let searchVersion = 0;

    async function request(command, data = {}) {
        const response = await api.runtime.sendMessage({ type: 'phoneRequest', command, data });
        if (!response?.ok) throw new Error(response?.error || 'AiPBX could not complete the request.');
        return response;
    }

    function renderCall() {
        callPanel.hidden = !call && !element('call-result').textContent;
        const state = call?.state;
        element('call-state').textContent = call
            ? [state === 'incoming' ? 'Incoming call' : state === 'outgoing' ? 'Calling' : call.held ? 'On hold' : 'On a call', call.peer].filter(Boolean).join(' · ')
            : '';
        const controls = state === 'incoming' ? ['answer', 'reject'] : state === 'active'
            ? ['hangup', 'mute', 'hold', ...(phone?.canMoveCall && phone.parkNumber ? ['park'] : [])] : state === 'outgoing' ? ['hangup'] : [];
        for (const button of callButtons) {
            button.hidden = !controls.includes(button.dataset.call);
            button.disabled = callBusy || (['hold', 'park'].includes(button.dataset.call) && !call?.canHold);
        }
        callPanel.querySelector('[data-call=mute]').textContent = call?.muted ? 'Unmute' : 'Mute';
        callPanel.querySelector('[data-call=hold]').textContent = call?.held ? 'Resume' : 'Hold';
        element('transfer-form').hidden = state !== 'active' || !phone?.canMoveCall;
        element('transfer-form').querySelector('button').disabled = callBusy || !call?.canHold;
        const crmBtn = element('open-crm');
        const crmHref = call?.peer && crmUrlTemplate && typeof AiPbxScreenPop !== 'undefined'
            ? AiPbxScreenPop.buildUrl(crmUrlTemplate, call.peer) : '';
        crmBtn.hidden = !crmHref;
        crmBtn.dataset.href = crmHref;
    }

    async function updateCall() {
        if (!portal || document.hidden || callReading || callBusy) return;
        callReading = true;
        try {
            const state = (await request('call-state')).call;
            if (state?.token && state.token !== call?.token) {
                element('call-result').textContent = '';
                element('transfer-target').value = '';
            }
            call = state;
        } catch {
            call = null;
        } finally {
            callReading = false;
            renderCall();
        }
    }

    async function controlCall(command, target) {
        if (!call || callBusy) return;
        callBusy = true;
        const result = element('call-result');
        result.textContent = '';
        renderCall();
        try {
            const response = await request(command, { call, target });
            if (command === 'park') {
                result.textContent = /^[0-9]{1,8}$/.test(response.parkingSlot ?? '')
                    ? `Call parked in slot ${response.parkingSlot}.`
                    : 'Parking requested. Listen for the parking slot in the web phone.';
            }
            if (command === 'transfer') result.textContent = 'Transfer accepted by AiPBX.';
        } catch (error) {
            result.textContent = error.message;
        } finally {
            callBusy = false;
            await updateCall();
        }
    }

    for (const button of callButtons) {
        button.addEventListener('click', () => controlCall(button.dataset.call));
    }
    element('open-crm').addEventListener('click', event => {
        const href = event.currentTarget.dataset.href;
        if (href && href.startsWith('https://')) {
            api.tabs.create({ url: href }).catch(() => {});
        }
    });
    element('transfer-form').addEventListener('submit', event => {
        event.preventDefault();
        try {
            controlCall('transfer', AiPbxDial.parseNumber(element('transfer-target').value));
        } catch (error) {
            element('call-result').textContent = error.message;
        }
    });

    function button(text, action) {
        const control = document.createElement('button');
        control.textContent = text;
        control.type = 'button';
        control.addEventListener('click', action);
        return control;
    }

    function validFavorites(items) {
        if (!Array.isArray(items)) return [];
        return items
            .filter(item => typeof item?.extension === 'string' && /^[0-9]{1,12}$/.test(item.extension))
            .slice(0, 25)
            .map(item => ({
                extension: item.extension,
                name: typeof item.name === 'string' ? item.name.slice(0, 120) : '',
            }));
    }

    async function updateFavorites(contact) {
        const key = portal;
        if (typeof contact?.extension !== 'string' || !/^[0-9]{1,12}$/.test(contact.extension)) return;
        const { phoneFavorites = {} } = await api.storage.local.get('phoneFavorites');
        if (key !== portal || !key) return;
        const list = validFavorites(phoneFavorites?.[key]);
        const exists = list.some(item => item.extension === contact.extension);
        if (!exists && list.length >= 25) {
            element('directory-status').textContent = 'You can pin up to 25 favorites.';
            return;
        }
        const next = exists
            ? list.filter(item => item.extension !== contact.extension)
            : [...list, { extension: contact.extension, name: typeof contact.name === 'string' ? contact.name.slice(0, 120) : '' }];
        await api.storage.local.set({ phoneFavorites: { [key]: next } });
        favorites = next;
        element('directory-status').textContent = '';
        renderDirectory();
    }

    async function dialContact(contact) {
        const { reviewBeforeCalling } = await api.storage.local.get('reviewBeforeCalling');
        const field = element('number');
        field.dataset.directoryExtension = contact.extension;
        field.value = contact.extension;
        field.dispatchEvent(new Event('input'));
        if (reviewBeforeCalling === false) element('dial').requestSubmit();
        else field.focus();
    }

    function contactRow(contact, saved) {
        const item = document.createElement('li');
        const name = document.createElement('span');
        name.textContent = [contact.name, contact.extension, presenceLabels[contact.presence]].filter(Boolean).join(' · ');
        const dial = button('Dial', () => dialContact(contact).catch(error => {
            element('directory-status').textContent = error.message;
        }));
        dial.setAttribute('aria-label', 'Dial ' + (contact.name || contact.extension));
        const pinned = favorites.some(favorite => favorite.extension === contact.extension);
        const pin = button(saved ? 'Remove' : pinned ? 'Unpin' : 'Pin', () => updateFavorites(contact).catch(error => {
            element('directory-status').textContent = error.message;
        }));
        item.append(name, dial, pin);
        return item;
    }

    function renderDirectory() {
        element('directory-results').replaceChildren(...directory.map(contact => contactRow(contact, false)));
        element('favorites-title').hidden = favorites.length === 0;
        element('favorites').replaceChildren(...favorites.map(contact => contactRow(contact, true)));
    }

    search.addEventListener('input', () => {
        clearTimeout(searchTimer);
        const version = ++searchVersion;
        const q = search.value.trim();
        directory = [];
        renderDirectory();
        const feedback = element('directory-status');
        feedback.textContent = '';
        if (!q) return;
        searchTimer = setTimeout(async () => {
            try {
                const response = await request('directory', { q });
                if (version !== searchVersion) return;
                directory = Array.isArray(response.contacts) ? response.contacts : [];
                feedback.textContent = directory.length ? '' : 'No matching extensions.';
                renderDirectory();
            } catch (error) {
                if (version === searchVersion) feedback.textContent = error.message;
            }
        }, 250);
    });

    function renderAgent() {
        const dnd = element('dnd-toggle');
        dnd.hidden = !phone?.canChangeDnd;
        dnd.disabled = agentBusy;
        dnd.textContent = phone?.dnd ? 'Turn off Do Not Disturb' : 'Turn on Do Not Disturb';
        element('queues').replaceChildren(...(agent?.queues || []).map(queue => {
            const row = document.createElement('li');
            const name = document.createElement('span');
            name.textContent = [queue.title || queue.name, queue.joined ? 'Joined' : 'Signed out', queue.paused ? 'Paused' : ''].filter(Boolean).join(' · ');
            const toggle = button(queue.joined ? 'Leave' : 'Join', () => agentAction('set-queue', { name: queue.name, join: !queue.joined }));
            toggle.disabled = agentBusy || queue.fixed;
            if (queue.fixed) toggle.title = 'Permanent queue member';
            row.append(name, toggle);
            return row;
        }));
        element('break-controls').hidden = !agent || !Array.isArray(agent.queues) || !agent.queues.some(queue => queue.joined);
        const reasons = element('break-reason');
        const selected = reasons.value;
        reasons.replaceChildren(...(agent?.reasons?.length ? agent.reasons : ['Break']).map(reason => new Option(reason, reason)));
        if (Array.from(reasons.options).some(option => option.value === selected)) reasons.value = selected;
        reasons.disabled = agentBusy || !!agent?.paused;
        element('break-toggle').textContent = agent?.paused ? 'End break' : 'Start break';
        element('break-toggle').disabled = agentBusy;
        element('refresh-agent').disabled = agentBusy;
    }

    async function refreshAgent() {
        if (agentBusy) return;
        agentBusy = true;
        renderAgent();
        const status = element('agent-status');
        try {
            phone = await request('status');
            agent = phone.canControlQueues ? await request('queues') : null;
            status.textContent = phone.dndPending ? 'Do Not Disturb is waiting for Apply in the portal.'
                : agent && (!Array.isArray(agent.queues) || !agent.queues.length) ? 'No assigned queues.' : '';
        } catch (error) {
            status.textContent = error.message;
        } finally {
            agentBusy = false;
            renderAgent();
            renderCall();
        }
    }

    async function agentAction(command, data) {
        if (agentBusy) return;
        agentBusy = true;
        renderAgent();
        try {
            await request(command, data);
            agentBusy = false;
            await refreshAgent();
        } catch (error) {
            element('agent-status').textContent = error.message;
        } finally {
            agentBusy = false;
            renderAgent();
        }
    }

    element('agent-panel').addEventListener('toggle', () => {
        if (element('agent-panel').open) refreshAgent();
    });
    element('refresh-agent').addEventListener('click', refreshAgent);
    element('dnd-toggle').addEventListener('click', () => agentAction('dnd', { enabled: !phone?.dnd }));
    element('break-toggle').addEventListener('click', () => agentAction(agent?.paused ? 'resume' : 'pause', { reason: element('break-reason').value }));

    async function start(host) {
        portal = host || '';
        const stored = await api.storage.local.get('crmUrlTemplate');
        crmUrlTemplate = typeof stored.crmUrlTemplate === 'string' ? stored.crmUrlTemplate : '';
        const current = portal;
        phone = call = agent = null;
        directory = favorites = [];
        ++searchVersion;
        renderDirectory();
        renderCall();
        if (!portal) return;
        const { phoneFavorites = {} } = await api.storage.local.get('phoneFavorites');
        if (current !== portal) return;
        favorites = validFavorites(phoneFavorites?.[portal]);
        renderDirectory();
        updateCall();
        const data = await request('status').catch(() => null);
        if (current !== portal) return;
        phone = data;
        renderCall();
        renderAgent();
    }
    api.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes.pbxOrigin) start(changes.pbxOrigin.newValue).catch(() => {});
    });
    document.addEventListener('visibilitychange', updateCall);
    setInterval(updateCall, 1000);
    api.storage.local.get('pbxOrigin').then(config => start(config.pbxOrigin)).catch(() => {});
})();
