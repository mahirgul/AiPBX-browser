(() => {
    'use strict';

    function validateTemplate(value) {
        const trimmed = typeof value === 'string' ? value.trim() : '';
        if (!trimmed) return '';
        if (trimmed.length > 500) {
            throw new Error('CRM URL template is too long.');
        }
        if (!trimmed.includes('{number}')) {
            throw new Error('CRM URL template must include {number}.');
        }
        let parsed;
        try {
            parsed = new URL(trimmed.replaceAll('{number}', '1234567890'));
        } catch {
            throw new Error('Enter a valid HTTPS CRM URL template.');
        }
        if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.hostname.includes('*') ||
            parsed.username || parsed.password) {
            throw new Error('CRM URL template must use HTTPS without embedded credentials.');
        }
        return trimmed;
    }

    function buildUrl(template, rawNumber) {
        if (!template || typeof rawNumber !== 'string') return '';
        const cleaned = typeof AiPbxNumber !== 'undefined'
            ? AiPbxNumber.cleanNumber(rawNumber)
            : rawNumber.replace(/[^\d+]/g, '');
        if (!cleaned || !/^\+?\d{2,20}$/.test(cleaned)) return '';
        let validated;
        try {
            validated = validateTemplate(template);
        } catch {
            return '';
        }
        if (!validated) return '';
        const built = validated.replaceAll('{number}', encodeURIComponent(cleaned));
        try {
            const url = new URL(built);
            return url.protocol === 'https:' ? url.href : '';
        } catch {
            return '';
        }
    }

    globalThis.AiPbxScreenPop = Object.freeze({
        validateTemplate,
        buildUrl,
    });
})();
