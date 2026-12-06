'use strict';

const AiPbxNumber = (() => {
    function cleanNumber(value) {
        let candidate = value.trim();
        if (/^tel:/i.test(candidate)) {
            try {
                candidate = decodeURIComponent(candidate.slice(4));
            } catch {
                return '';
            }
            if (/[;?]/.test(candidate)) return '';
        }
        return candidate.replace(/[^+0-9]/g, '');
    }

    function parseNumber(value) {
        const compact = cleanNumber(value);
        if (!isDialable(compact)) throw new Error('Enter one valid phone number.');
        return compact;
    }

    function isDialable(number) {
        return /^\+?\d{1,20}$/.test(number);
    }

    return { cleanNumber, parseNumber, isDialable };
})();
