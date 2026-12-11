(() => {
    'use strict';

    const api = globalThis.browser ?? chrome;
    const MAX_BUTTONS = 200;
    const SKIP_TAGS = new Set([
        'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA', 'INPUT', 'SELECT',
        'OPTION', 'BUTTON', 'A', 'CODE', 'PRE', 'KBD', 'SAMP', 'SVG', 'CANVAS',
        'IFRAME', 'OBJECT', 'EMBED', 'AUDIO', 'VIDEO', 'TITLE', 'HEAD',
    ]);
    // Matches international (+90 532 111 22 33, +1 (415) 555-0199) or local formatted phone numbers
    // with 7-18 digits while avoiding dates (2026-12-11) and IPv4 addresses (10.8.0.14).
    const PHONE_RE = /(?<![\w./-])(?:\+\d{1,3}[\s.\-()]*)?(?:\(?\d{2,4}\)?[\s.\-]+){1,4}\d{2,6}(?![\w./-])/g;
    const DATE_RE = /^\d{4}[-./]\d{1,2}[-./]\d{1,2}$|^\d{1,2}[-./]\d{1,2}[-./]\d{2,4}$/;
    const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;

    let enabled = false;
    let observer = null;
    let scanTimer = null;
    let injectedCount = 0;

    function injectStyles() {
        if (document.getElementById('aipbx-c2c-style')) return;
        const style = document.createElement('style');
        style.id = 'aipbx-c2c-style';
        style.textContent = [
            '.aipbx-c2c-btn{display:inline-flex;align-items:center;justify-content:center;',
            'margin-inline-start:3px;padding:0 4px;min-height:18px;border:1px solid #3b82f6;',
            'border-radius:4px;background:#eff6ff;color:#1d4ed8;font:600 11px/1.2 system-ui,sans-serif;',
            'cursor:pointer;vertical-align:baseline;text-decoration:none}',
            '.aipbx-c2c-btn:hover{background:#dbeafe;border-color:#2563eb}',
        ].join('');
        (document.head || document.documentElement).appendChild(style);
    }

    function isLikelyPhone(raw) {
        const trimmed = raw.trim();
        if (DATE_RE.test(trimmed) || IPV4_RE.test(trimmed)) return '';
        const cleaned = AiPbxNumber.cleanNumber(trimmed);
        const digits = cleaned.replace(/\D/g, '');
        if (digits.length < 7 || digits.length > 18) return '';
        if (!AiPbxNumber.isDialable(cleaned)) return '';
        return cleaned;
    }

    function shouldSkipElement(el) {
        if (!el || el.nodeType !== Node.ELEMENT_NODE) return true;
        if (SKIP_TAGS.has(el.tagName)) return true;
        if (el.isContentEditable) return true;
        if (el.classList?.contains('aipbx-c2c-wrap') || el.classList?.contains('aipbx-c2c-btn')) return true;
        if (el.closest?.('a,button,input,textarea,select,[contenteditable=""],[contenteditable="true"],.aipbx-c2c-wrap')) return true;
        return false;
    }

    function processTextNode(node) {
        if (injectedCount >= MAX_BUTTONS) return;
        const text = node.nodeValue;
        if (!text || text.length < 7 || text.length > 2000) return;
        if (!/\d{3}/.test(text)) return;

        PHONE_RE.lastIndex = 0;
        const matches = [];
        let match;
        while ((match = PHONE_RE.exec(text)) !== null) {
            const cleaned = isLikelyPhone(match[0]);
            if (cleaned) {
                matches.push({ start: match.index, end: match.index + match[0].length, raw: match[0], cleaned });
            }
        }
        if (!matches.length) return;

        const frag = document.createDocumentFragment();
        let cursor = 0;
        for (const item of matches) {
            if (injectedCount >= MAX_BUTTONS) break;
            if (item.start > cursor) {
                frag.appendChild(document.createTextNode(text.slice(cursor, item.start)));
            }
            const wrap = document.createElement('span');
            wrap.className = 'aipbx-c2c-wrap';
            wrap.appendChild(document.createTextNode(item.raw));

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'aipbx-c2c-btn';
            btn.dataset.aipbxNumber = item.cleaned;
            btn.title = `Call ${item.cleaned} in AiPBX`;
            btn.setAttribute('aria-label', `Call ${item.cleaned} in AiPBX`);
            btn.textContent = '\u260E';
            wrap.appendChild(btn);

            frag.appendChild(wrap);
            cursor = item.end;
            injectedCount++;
        }
        if (cursor < text.length) {
            frag.appendChild(document.createTextNode(text.slice(cursor)));
        }
        node.parentNode?.replaceChild(frag, node);
    }

    function scanRoot(root) {
        if (!enabled || !root || injectedCount >= MAX_BUTTONS) return;
        injectStyles();
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                if (!node.parentElement || shouldSkipElement(node.parentElement)) {
                    return NodeFilter.FILTER_REJECT;
                }
                return NodeFilter.FILTER_ACCEPT;
            },
        });
        const nodes = [];
        let current;
        while ((current = walker.nextNode())) {
            nodes.push(current);
            if (nodes.length >= 1500) break;
        }
        for (const node of nodes) {
            if (injectedCount >= MAX_BUTTONS) break;
            processTextNode(node);
        }
    }

    function scheduleScan() {
        if (!enabled || scanTimer || injectedCount >= MAX_BUTTONS) return;
        scanTimer = setTimeout(() => {
            scanTimer = null;
            if (document.body) scanRoot(document.body);
        }, 400);
    }

    function startObserver() {
        if (observer || !document.body) return;
        observer = new MutationObserver(mutations => {
            if (!enabled || injectedCount >= MAX_BUTTONS) return;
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

    document.addEventListener('click', event => {
        if (!enabled || !event.isTrusted) return;
        const btn = event.target?.closest?.('.aipbx-c2c-btn');
        if (!btn) return;
        const number = btn.dataset.aipbxNumber || '';
        if (!AiPbxNumber.isDialable(number)) return;
        event.preventDefault();
        event.stopPropagation();
        api.runtime.sendMessage({ type: 'reviewTel', number }).catch(() => {});
    });

    const keys = ['pbxOrigin', 'telMode', 'telSites', 'detectNumbers'];
    function applyState(config) {
        const siteAllowed = config.telMode === 'all' ||
            (config.telMode === undefined && config.telSites?.includes(location.origin));
        const shouldRun = !!config.pbxOrigin && !!config.detectNumbers && siteAllowed &&
            location.origin !== config.pbxOrigin;
        enabled = shouldRun;
        if (enabled) {
            if (document.body) {
                scanRoot(document.body);
                startObserver();
            }
        } else {
            stopObserver();
        }
    }

    globalThis.AiPbxPageNumbers = Object.freeze({
        isLikelyPhone,
        shouldSkipElement,
        PHONE_RE,
    });

    api.storage.local.get(keys).then(applyState);
    api.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !keys.some(k => changes[k])) return;
        api.storage.local.get(keys).then(applyState);
    });
})();
