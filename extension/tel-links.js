(() => {
    'use strict';

    const api = globalThis.browser ?? chrome;
    const MAX_HIGHLIGHTS = 250;
    let enabled = false;
    let highlightEnabled = false;
    let observer = null;
    let scanTimer = null;
    let highlightedCount = 0;

    function injectStyles() {
        if (document.getElementById('aipbx-tel-style')) return;
        const style = document.createElement('style');
        style.id = 'aipbx-tel-style';
        style.textContent = [
            'a.aipbx-tel-ready{',
            'display:inline-flex;align-items:center;gap:4px;',
            'padding:1px 7px 1px 6px;border-radius:999px;',
            'background:rgba(2,132,199,0.10);',
            'border:1px solid rgba(2,132,199,0.38);',
            'color:inherit;text-decoration:none !important;',
            'transition:background .15s ease,border-color .15s ease,box-shadow .15s ease;}',
            'a.aipbx-tel-ready:hover{',
            'background:rgba(2,132,199,0.18);border-color:#0284c7;',
            'box-shadow:0 0 0 2px rgba(2,132,199,0.16);}',
            'a.aipbx-tel-ready .aipbx-tel-ico{',
            'display:inline-flex;align-items:center;justify-content:center;',
            'width:15px;height:15px;border-radius:999px;flex-shrink:0;',
            'background:#0284c7;color:#fff;}',
            'a.aipbx-tel-ready .aipbx-tel-ico svg{width:9px;height:9px;fill:currentColor;display:block;}',
        ].join('');
        (document.head || document.documentElement).appendChild(style);
    }

    function createPhoneBadge() {
        const span = document.createElement('span');
        span.className = 'aipbx-tel-ico';
        span.setAttribute('aria-hidden', 'true');
        const svgNS = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(svgNS, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        const path = document.createElementNS(svgNS, 'path');
        path.setAttribute('d', 'M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1C10.61 21 3 13.39 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.46.57 3.58a1 1 0 0 1-.25 1.01l-2.2 2.2z');
        svg.appendChild(path);
        span.appendChild(svg);
        return span;
    }

    function enhanceTelLink(link) {
        if (!highlightEnabled || highlightedCount >= MAX_HIGHLIGHTS) return;
        if (!(link instanceof HTMLAnchorElement)) return;
        if (link.protocol !== 'tel:' || link.hasAttribute('download')) return;
        if (link.classList.contains('aipbx-tel-ready')) return;
        const number = AiPbxNumber.cleanNumber(link.href);
        if (!AiPbxNumber.isDialable(number)) return;

        link.classList.add('aipbx-tel-ready');
        if (!link.title) link.title = `Call ${number} in AiPBX`;
        if (!link.querySelector('.aipbx-tel-ico')) {
            link.prepend(createPhoneBadge());
        }
        highlightedCount++;
    }

    function scanTelLinks(root) {
        if (!highlightEnabled || !root || highlightedCount >= MAX_HIGHLIGHTS) return;
        injectStyles();
        const links = root.querySelectorAll ? root.querySelectorAll('a[href^="tel:" i]') : [];
        for (const link of links) {
            if (highlightedCount >= MAX_HIGHLIGHTS) break;
            enhanceTelLink(link);
        }
    }

    function clearHighlights() {
        document.querySelectorAll('a.aipbx-tel-ready').forEach(link => {
            link.classList.remove('aipbx-tel-ready');
            link.querySelector('.aipbx-tel-ico')?.remove();
        });
        document.getElementById('aipbx-tel-style')?.remove();
        highlightedCount = 0;
    }

    function scheduleScan() {
        if (!highlightEnabled || scanTimer || highlightedCount >= MAX_HIGHLIGHTS) return;
        scanTimer = setTimeout(() => {
            scanTimer = null;
            if (document.body) scanTelLinks(document.body);
        }, 300);
    }

    function startObserver() {
        if (observer || !document.body) return;
        observer = new MutationObserver(mutations => {
            if (!highlightEnabled || highlightedCount >= MAX_HIGHLIGHTS) return;
            for (const m of mutations) {
                if (m.addedNodes && m.addedNodes.length) {
                    scheduleScan();
                    return;
                }
            }
        });
        observer.observe(document.body, { childList: true, subtree: true });
    }

    function stopObserver() {
        if (observer) {
            observer.disconnect();
            observer = null;
        }
        clearTimeout(scanTimer);
        scanTimer = null;
    }

    const readState = config => {
        enabled = !!config.pbxOrigin && (config.telMode === 'all' ||
            (config.telMode === undefined && config.telSites?.includes(location.origin)));
        highlightEnabled = enabled && location.origin !== config.pbxOrigin;
        if (highlightEnabled) {
            if (document.body) {
                scanTelLinks(document.body);
                startObserver();
            }
        } else {
            stopObserver();
            clearHighlights();
        }
    };

    const keys = ['pbxOrigin', 'telMode', 'telSites'];
    api.storage.local.get(keys).then(readState);
    api.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !keys.some(key => changes[key])) return;
        enabled = false;
        highlightEnabled = false;
        api.storage.local.get(keys).then(readState);
    });

    document.addEventListener('click', event => {
        if (!enabled || !event.isTrusted || event.defaultPrevented ||
            event.button !== 0 || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;

        const link = event.composedPath().find(node => node instanceof HTMLAnchorElement);
        if (!link || link.protocol !== 'tel:' || link.hasAttribute('download')) return;
        const href = link.href;

        const number = AiPbxNumber.cleanNumber(href);
        if (!AiPbxNumber.isDialable(number)) return;

        event.preventDefault();
        const fallback = () => { location.href = href; };
        api.runtime.sendMessage({ type: 'reviewTel', number }).then(result => {
            if (!result?.ok) fallback();
        }, fallback);
    });
})();
