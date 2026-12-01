'use strict';

const api = globalThis.browser ?? chrome;
const element = id => document.getElementById(id);
const number = element('number');
const prepare = element('prepare');
const status = element('dial-status');
const { cleanNumber, parseNumber, formatNumber } = AiPbxDial;
let config = {};

function isDirectoryExtension(value) {
    return number.dataset.directoryExtension === value && /^[0-9]{2,8}$/.test(value);
}

function updatePreview() {
    const preview = element('dial-preview');
    preview.hidden = true;
    try {
        const cleaned = parseNumber(number.value);
        const formatted = isDirectoryExtension(cleaned) ? cleaned : formatNumber(cleaned, config);
        if (formatted !== cleaned) {
            preview.textContent = `Number to dial: ${formatted}`;
            preview.hidden = false;
        }
    } catch {
        // An empty or partial number can still be edited.
    }
}

function updateConfig(changes) {
    config = { ...config, ...changes };
    const portal = config.pbxOrigin;
    element('portal-links').hidden = !portal;
    prepare.disabled = !portal;
    prepare.textContent = config.reviewBeforeCalling === false ? 'Call in AiPBX' : 'Prepare in AiPBX';
    if (portal) {
        element('portal').href = portal;
        element('missed').href = new URL('/my-phone?tab=history&filter=missed', portal);
        element('voicemail').href = new URL('/my-phone?tab=voicemail', portal);
    } else {
        status.textContent = 'Open Settings to enter your AiPBX portal address.';
    }
    updatePreview();
}

element('open-settings').addEventListener('click', () => api.runtime.openOptionsPage().catch(error => {
    status.textContent = error.message;
}));
number.addEventListener('input', () => {
    const previous = number.value;
    const cleaned = cleanNumber(previous);
    if (previous !== cleaned) {
        const caret = number.selectionStart;
        number.value = cleaned;
        const position = caret === previous.length ? cleaned.length : cleanNumber(previous.slice(0, caret)).length;
        number.setSelectionRange(position, position);
    }
    if (number.dataset.directoryExtension !== number.value) delete number.dataset.directoryExtension;
    updatePreview();
});

element('dial').addEventListener('submit', async event => {
    event.preventDefault();
    prepare.disabled = true;
    try {
        const value = parseNumber(number.value);
        const result = await api.runtime.sendMessage({ type: 'sendNumber', number: value, internal: isDirectoryExtension(value) });
        if (!result?.ok) throw new Error(result?.error || 'AiPBX could not start the quick dial.');
        status.textContent = result.direct
            ? 'Call requested. Check your AiPBX phone.'
            : 'Number prepared. Press Enter in the portal dialer when ready.';
    } catch (error) {
        status.textContent = error.message;
    } finally {
        prepare.disabled = !config.pbxOrigin;
    }
});

const settings = ['pbxOrigin', 'reviewBeforeCalling', 'convertPlus', 'outsidePrefix', 'extensionLength'];
api.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const changed = settings.filter(key => changes[key]);
    if (changed.length) updateConfig(Object.fromEntries(changed.map(key => [key, changes[key].newValue])));
});

for (const [id, flag] of [['voicemail', 'voicemailUnread'], ['missed', 'missedUnread']]) {
    element(id).addEventListener('click', () => {
        api.storage.session.set({ [flag]: false }).catch(() => {});
    });
}

async function initialize() {
    updateConfig(await api.storage.local.get(settings));
    const key = location.hash.slice(1);
    if (!/^selection-[a-f0-9-]{36}$/.test(key)) return;
    history.replaceState(null, '', location.pathname);
    const data = await api.storage.session.get(key);
    await api.storage.session.remove(key);
    const selection = data[key];
    number.value = cleanNumber(typeof selection === 'string' ? selection : selection?.number || '');
    status.textContent = selection?.message ||
        (number.value ? '' : 'Select just the phone number and try again.');
    updatePreview();
}

initialize().catch(error => {
    status.textContent = error.message;
});
