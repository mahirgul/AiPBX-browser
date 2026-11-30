(() => {
    'use strict';

    const api = globalThis.browser ?? chrome;
    let enabled = false;
    const readState = config => {
        enabled = !!config.pbxOrigin && (config.telSites ?? []).includes(location.origin);
    };
    api.storage.local.get(['pbxOrigin', 'telSites']).then(readState);
    api.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || (!changes.telSites && !changes.pbxOrigin)) return;
        enabled = false;
        api.storage.local.get(['pbxOrigin', 'telSites']).then(readState);
    });

    document.addEventListener('click', event => {
        if (!enabled || !event.isTrusted || event.defaultPrevented ||
            event.button !== 0 || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;

        const link = event.composedPath().find(node => node instanceof HTMLAnchorElement);
        if (!link || link.protocol !== 'tel:' || link.hasAttribute('download')) return;
        const href = link.href;

        let number;
        try {
            number = decodeURIComponent(href.slice(4));
        } catch {
            return;
        }
        if (!/^[+0-9 ().-]{1,96}$/.test(number)) return;
        number = number.replace(/[ ().-]/g, '');
        if (!/^\+?\d{1,20}$/.test(number)) return;

        event.preventDefault();
        const fallback = () => { location.href = href; };
        api.runtime.sendMessage({ type: 'reviewTel', number }).then(result => {
            if (!result?.ok) fallback();
        }, fallback);
    });
})();
