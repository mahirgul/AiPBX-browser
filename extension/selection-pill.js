(() => {
    'use strict';

    const api = globalThis.browser ?? chrome;
    const DATE_RE = /^\d{4}[-./]\d{1,2}[-./]\d{1,2}$|^\d{1,2}[-./]\d{1,2}[-./]\d{2,4}$/;
    const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;
    const YEAR_RE = /^(?:19|20)\d{2}$/;
    const YEAR_RANGE_RE = /^(?:19|20)\d{2}\s*[-/]\s*(?:19|20)\d{2}$/;
    const DECIMAL_RE = /^\d+\.\d{1,3}$/;
    const RATIO_RE = /^\d+\/\d+$/;
    const ALLOWED_CHARS_RE = /^(?:tel:\s*)?[+\d\s().\-/]{3,32}$/i;
    const SKIP_SELECTION_SELECTOR = 'a[href^="tel:" i], code, pre';

    let enabled = false;
    let hostEl = null;
    let pillBtn = null;
    let pillLabel = null;
    let currentNumber = '';
    let showTimer = null;

    function extractPhoneNumber(raw) {
        if (typeof raw !== 'string') return '';
        const trimmed = raw.trim();
        if (!trimmed || trimmed.length > 36) return '';
        if (!ALLOWED_CHARS_RE.test(trimmed)) return '';
        if (DATE_RE.test(trimmed) || IPV4_RE.test(trimmed) || YEAR_RE.test(trimmed) ||
            YEAR_RANGE_RE.test(trimmed) || DECIMAL_RE.test(trimmed) || RATIO_RE.test(trimmed)) {
            return '';
        }
        const cleaned = AiPbxNumber.cleanNumber(trimmed);
        if (!AiPbxNumber.isDialable(cleaned)) return '';
        const digits = cleaned.replace(/\D/g, '');
        const hasPlusOrTel = /^\s*(?:tel:|\+)/i.test(trimmed);
        if (digits.length < (hasPlusOrTel ? 3 : 7) || digits.length > 20) return '';
        return cleaned;
    }

    globalThis.AiPbxSelectionPill = Object.freeze({ extractPhoneNumber });

    if (typeof HTMLElement === 'undefined' || !(document.documentElement instanceof HTMLElement)) return;

    function isInsideSkippedNode(node) {
        if (!node) return false;
        const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
        return !!(el && typeof el.closest === 'function' && el.closest(SKIP_SELECTION_SELECTOR));
    }

    function ensurePill() {
        if (!(document.documentElement instanceof HTMLElement)) return;
        if (hostEl && document.contains(hostEl)) return;
        hostEl = document.createElement('div');
        hostEl.id = 'aipbx-selection-pill-host';
        hostEl.style.cssText = 'position:fixed;top:0;left:0;z-index:2147483647;pointer-events:none;display:none;';
        const shadow = hostEl.attachShadow({ mode: 'closed' });

        const style = document.createElement('style');
        style.textContent = [
            ':host{all:initial;}',
            '.pill{pointer-events:auto;display:inline-flex;align-items:center;gap:7px;',
            'padding:6px 12px 6px 9px;border-radius:999px;border:1px solid rgba(255,255,255,0.22);',
            'background:#0284c7;color:#ffffff;font:600 12.5px/1.2 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;',
            'box-shadow:0 8px 22px rgba(2,132,199,0.34),0 2px 6px rgba(0,0,0,0.18);',
            'cursor:pointer;white-space:nowrap;user-select:none;',
            'transition:transform .12s ease,background .12s ease,box-shadow .12s ease;}',
            '.pill:hover{background:#0369a1;transform:translateY(-1px);box-shadow:0 10px 26px rgba(2,132,199,0.42),0 3px 8px rgba(0,0,0,0.22);}',
            '.pill:active{transform:scale(0.97);}',
            '.ico{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:999px;background:rgba(255,255,255,0.2);}',
            '.ico svg{width:11px;height:11px;fill:currentColor;display:block;}',
            '.num{font-variant-numeric:tabular-nums;}',
        ].join('');

        pillBtn = document.createElement('button');
        pillBtn.type = 'button';
        pillBtn.className = 'pill';

        const ico = document.createElement('span');
        ico.className = 'ico';
        ico.setAttribute('aria-hidden', 'true');
        const svgNS = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(svgNS, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        const path = document.createElementNS(svgNS, 'path');
        path.setAttribute('d', 'M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1C10.61 21 3 13.39 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.46.57 3.58a1 1 0 0 1-.25 1.01l-2.2 2.2z');
        svg.appendChild(path);
        ico.appendChild(svg);

        pillLabel = document.createElement('span');
        pillLabel.className = 'num';

        pillBtn.appendChild(ico);
        pillBtn.appendChild(pillLabel);
        pillBtn.addEventListener('mousedown', ev => {
            if (!ev.isTrusted) return;
            ev.preventDefault();
            ev.stopPropagation();
        });
        pillBtn.addEventListener('click', ev => {
            if (!ev.isTrusted) return;
            ev.preventDefault();
            ev.stopPropagation();
            const num = currentNumber;
            hidePill();
            if (num && AiPbxNumber.isDialable(num)) {
                api.runtime.sendMessage({ type: 'reviewTel', number: num }).catch(() => {});
            }
        });

        shadow.appendChild(style);
        shadow.appendChild(pillBtn);
        document.documentElement.appendChild(hostEl);
    }

    function hidePill() {
        currentNumber = '';
        clearTimeout(showTimer);
        showTimer = null;
        if (hostEl) hostEl.style.display = 'none';
    }

    function removePill() {
        hidePill();
        if (hostEl) {
            hostEl.remove();
            hostEl = null;
            pillBtn = null;
            pillLabel = null;
        }
    }

    function showPillAt(number, rect) {
        ensurePill();
        if (!hostEl || !pillBtn || !pillLabel) return;
        currentNumber = number;
        pillLabel.textContent = `Call ${number}`;
        pillBtn.setAttribute('aria-label', `Call ${number} in AiPBX`);
        hostEl.style.display = 'block';

        const pillW = pillBtn.offsetWidth || 150;
        const pillH = pillBtn.offsetHeight || 32;
        const pad = 8;

        let left = rect.left + (rect.width / 2) - (pillW / 2);
        left = Math.max(pad, Math.min(window.innerWidth - pillW - pad, left));

        let top = rect.top - pillH - 8;
        if (top < pad) {
            top = Math.min(window.innerHeight - pillH - pad, rect.bottom + 8);
        }

        hostEl.style.left = `${Math.round(left)}px`;
        hostEl.style.top = `${Math.round(top)}px`;
    }

    function checkSelection() {
        if (!enabled) {
            hidePill();
            return;
        }
        const active = document.activeElement;
        if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) {
            hidePill();
            return;
        }
        const sel = window.getSelection();
        if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
            hidePill();
            return;
        }
        if (isInsideSkippedNode(sel.anchorNode) || isInsideSkippedNode(sel.focusNode)) {
            hidePill();
            return;
        }
        const num = extractPhoneNumber(sel.toString());
        if (!num) {
            hidePill();
            return;
        }
        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        if (!rect || (rect.width === 0 && rect.height === 0)) {
            hidePill();
            return;
        }
        showPillAt(num, rect);
    }

    function scheduleCheck() {
        clearTimeout(showTimer);
        showTimer = setTimeout(checkSelection, 60);
    }

    document.addEventListener('mouseup', ev => {
        if (!ev.isTrusted) return;
        if (hostEl && ev.target === hostEl) return;
        scheduleCheck();
    }, true);
    document.addEventListener('keyup', ev => {
        if (!ev.isTrusted) return;
        if (ev.key === 'Escape') {
            hidePill();
            return;
        }
        if (ev.shiftKey || ev.key === 'Shift') scheduleCheck();
    }, true);
    document.addEventListener('mousedown', ev => {
        if (!ev.isTrusted) return;
        if (hostEl && ev.target !== hostEl) hidePill();
    }, true);
    window.addEventListener('scroll', hidePill, true);

    const keys = ['pbxOrigin', 'telMode', 'telSites', 'selectionPill'];
    function applyState(config) {
        const siteAllowed = config.telMode === 'all' ||
            (config.telMode === undefined && config.telSites?.includes(location.origin));
        const pillOn = config.selectionPill !== false;
        enabled = !!config.pbxOrigin && pillOn && siteAllowed && location.origin !== config.pbxOrigin;
        if (!enabled) removePill();
    }

    api.storage.local.get(keys).then(applyState);
    api.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !keys.some(k => changes[k])) return;
        api.storage.local.get(keys).then(applyState);
    });
})();
