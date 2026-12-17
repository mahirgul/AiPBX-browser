import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const extDir = path.resolve(__dirname, '..', 'extension');

function loadExtensionModules() {
    const context = vm.createContext({
        URL,
        RegExp,
        Set,
        Object,
        Error,
        encodeURIComponent,
        decodeURIComponent,
        setTimeout,
        clearTimeout,
        Node: { ELEMENT_NODE: 1, TEXT_NODE: 3 },
        location: { origin: 'https://crm.example.com' },
        document: {
            addEventListener() {},
            getElementById() { return null; },
            body: null,
        },
        window: {
            addEventListener() {},
        },
        chrome: {
            storage: {
                local: { get: async () => ({}) },
                onChanged: { addListener() {} },
            },
            runtime: { sendMessage: async () => ({}) },
        },
    });
    context.globalThis = context;

    const phoneSrc = fs.readFileSync(path.join(extDir, 'phone-number.js'), 'utf8');
    vm.runInContext(`${phoneSrc}\nglobalThis.AiPbxNumber = AiPbxNumber;`, context, {
        filename: 'extension/phone-number.js',
    });

    const screenPopSrc = fs.readFileSync(path.join(extDir, 'screen-pop.js'), 'utf8');
    vm.runInContext(screenPopSrc, context, { filename: 'extension/screen-pop.js' });

    const pageNumbersSrc = fs.readFileSync(path.join(extDir, 'page-numbers.js'), 'utf8');
    vm.runInContext(pageNumbersSrc, context, { filename: 'extension/page-numbers.js' });

    const selectionPillSrc = fs.readFileSync(path.join(extDir, 'selection-pill.js'), 'utf8');
    vm.runInContext(selectionPillSrc, context, { filename: 'extension/selection-pill.js' });

    return {
        AiPbxNumber: context.AiPbxNumber,
        AiPbxScreenPop: context.AiPbxScreenPop,
        AiPbxPageNumbers: context.AiPbxPageNumbers,
        AiPbxSelectionPill: context.AiPbxSelectionPill,
    };
}

const { AiPbxNumber, AiPbxScreenPop, AiPbxPageNumbers, AiPbxSelectionPill } = loadExtensionModules();

test('AiPbxNumber.cleanNumber & parseNumber handle tel: URIs and formatting', () => {
    assert.equal(AiPbxNumber.cleanNumber(' +90 (532) 111-22-33 '), '+905321112233');
    assert.equal(AiPbxNumber.cleanNumber('tel:%2B1-415-555-0199'), '+14155550199');
    assert.equal(AiPbxNumber.cleanNumber('TEL:19000'), '19000');
    // Rejects tel: parameters or query strings
    assert.equal(AiPbxNumber.cleanNumber('tel:+905321112233;ext=100'), '');
    assert.equal(AiPbxNumber.cleanNumber('tel:+905321112233?foo=bar'), '');
    // Rejects malformed percent-encoding
    assert.equal(AiPbxNumber.cleanNumber('tel:%E0%A4%A'), '');

    assert.equal(AiPbxNumber.parseNumber('0 (212) 555 12 34'), '02125551234');
    assert.throws(() => AiPbxNumber.parseNumber('not-a-number'), /valid phone number/i);
    assert.throws(() => AiPbxNumber.parseNumber('123456789012345678901'), /valid phone number/i);
    assert.throws(() => AiPbxNumber.parseNumber('+90+12345'), /valid phone number/i);
});

test('AiPbxScreenPop.validateTemplate enforces HTTPS and blocks XSS/credentials/wildcards', () => {
    assert.equal(AiPbxScreenPop.validateTemplate(''), '');
    assert.equal(
        AiPbxScreenPop.validateTemplate('  https://crm.example.com/search?phone={number}  '),
        'https://crm.example.com/search?phone={number}'
    );

    const invalidTemplates = [
        'http://crm.example.com/search?q={number}',
        'javascript:alert({number})',
        'data:text/html,<script>{number}</script>',
        'https://user:pass@crm.example.com/{number}',
        'https://*.example.com/{number}',
        'https://crm.example.com/no-placeholder',
        'https://crm.example.com/' + 'a'.repeat(500) + '{number}',
    ];
    for (const tpl of invalidTemplates) {
        assert.throws(() => AiPbxScreenPop.validateTemplate(tpl), `Expected rejection for: ${tpl}`);
    }
});

test('AiPbxScreenPop.buildUrl encodes phone numbers and rejects invalid inputs', () => {
    const tpl = 'https://crm.example.com/contact?tel={number}';
    assert.equal(
        AiPbxScreenPop.buildUrl(tpl, '+90 532 111 22 33'),
        'https://crm.example.com/contact?tel=%2B905321112233'
    );
    assert.equal(AiPbxScreenPop.buildUrl(tpl, '1'), '');
    assert.equal(AiPbxScreenPop.buildUrl(tpl, 'abc'), '');
    assert.equal(AiPbxScreenPop.buildUrl('javascript:alert({number})', '+905321112233'), '');
    assert.equal(AiPbxScreenPop.buildUrl('', '+905321112233'), '');
});

test('AiPbxPageNumbers.isLikelyPhone matches real numbers and ignores dates/IPv4/short digits', () => {
    assert.equal(AiPbxPageNumbers.isLikelyPhone('+90 532 111 22 33'), '+905321112233');
    assert.equal(AiPbxPageNumbers.isLikelyPhone('+1 (415) 555-0199'), '+14155550199');
    assert.equal(AiPbxPageNumbers.isLikelyPhone('0212 555 12 34'), '02125551234');

    // Dates, IPv4 addresses, and too-short numbers must not be turned into click-to-call buttons
    assert.equal(AiPbxPageNumbers.isLikelyPhone('2026-12-11'), '');
    assert.equal(AiPbxPageNumbers.isLikelyPhone('11.12.2026'), '');
    assert.equal(AiPbxPageNumbers.isLikelyPhone('10.8.0.14'), '');
    assert.equal(AiPbxPageNumbers.isLikelyPhone('192.168.1.100'), '');
    assert.equal(AiPbxPageNumbers.isLikelyPhone('123 456'), '');
});

test('AiPbxPageNumbers.shouldSkipElement protects interactive and code elements', () => {
    const mkEl = (tagName, opts = {}) => ({
        nodeType: 1,
        tagName,
        isContentEditable: !!opts.editable,
        classList: { contains: c => (opts.classes || []).includes(c) },
        closest: sel => (opts.insideInteractive ? {} : null),
    });

    assert.equal(AiPbxPageNumbers.shouldSkipElement(mkEl('SCRIPT')), true);
    assert.equal(AiPbxPageNumbers.shouldSkipElement(mkEl('INPUT')), true);
    assert.equal(AiPbxPageNumbers.shouldSkipElement(mkEl('A')), true);
    assert.equal(AiPbxPageNumbers.shouldSkipElement(mkEl('CODE')), true);
    assert.equal(AiPbxPageNumbers.shouldSkipElement(mkEl('DIV', { editable: true })), true);
    assert.equal(AiPbxPageNumbers.shouldSkipElement(mkEl('SPAN', { classes: ['aipbx-c2c-wrap'] })), true);
    assert.equal(AiPbxPageNumbers.shouldSkipElement(mkEl('SPAN', { insideInteractive: true })), true);
    assert.equal(AiPbxPageNumbers.shouldSkipElement(mkEl('P')), false);
});

test('AiPbxSelectionPill.extractPhoneNumber accepts phone numbers and rejects prose/dates/IPs/years/decimals/ratios/short-bare', () => {
    assert.equal(AiPbxSelectionPill.extractPhoneNumber('+49 30 1234567'), '+49301234567');
    assert.equal(AiPbxSelectionPill.extractPhoneNumber('0532 123 45 67'), '05321234567');
    assert.equal(AiPbxSelectionPill.extractPhoneNumber('(415) 555-0199'), '4155550199');
    assert.equal(AiPbxSelectionPill.extractPhoneNumber('tel:+905321112233'), '+905321112233');
    assert.equal(AiPbxSelectionPill.extractPhoneNumber('+19000'), '+19000');
    assert.equal(AiPbxSelectionPill.extractPhoneNumber('tel:19000'), '19000');

    // Bare short numbers (<7 digits), decimals, year ranges, slash ratios, dates, IPs, years, prose
    assert.equal(AiPbxSelectionPill.extractPhoneNumber('10001'), '');
    assert.equal(AiPbxSelectionPill.extractPhoneNumber('19000'), '');
    assert.equal(AiPbxSelectionPill.extractPhoneNumber('1234.56'), '');
    assert.equal(AiPbxSelectionPill.extractPhoneNumber('123456.78'), '');
    assert.equal(AiPbxSelectionPill.extractPhoneNumber('2020-2026'), '');
    assert.equal(AiPbxSelectionPill.extractPhoneNumber('2020 - 2026'), '');
    assert.equal(AiPbxSelectionPill.extractPhoneNumber('1999/2000'), '');
    assert.equal(AiPbxSelectionPill.extractPhoneNumber('1920/1080'), '');
    assert.equal(AiPbxSelectionPill.extractPhoneNumber('2026'), '');
    assert.equal(AiPbxSelectionPill.extractPhoneNumber('2026-12-17'), '');
    assert.equal(AiPbxSelectionPill.extractPhoneNumber('10.8.0.1'), '');
    assert.equal(AiPbxSelectionPill.extractPhoneNumber('Hello world 12345'), '');
    assert.equal(AiPbxSelectionPill.extractPhoneNumber('42'), '');
});

test('AiPbxPhone.ringingCall detects focused tab across multiple ringing portal tabs', async () => {
    const loadPhone = tabStates => {
        const ctx = vm.createContext({
            URL,
            URLSearchParams,
            Set,
            Number,
            Promise,
            AbortSignal,
            AiPbxDial: {
                hostPermission: origin => ({ origins: [`https://${new URL(origin).hostname}/*`] }),
                portalTabs: async () => tabStates.map(t => ({ id: t.id })),
                matchesPortal: () => true,
            },
            chrome: {
                scripting: {
                    executeScript: async ({ target }) => {
                        const row = tabStates.find(t => t.id === target.tabId);
                        return [{ result: row?.state ?? null }];
                    },
                },
                permissions: { contains: async () => true },
                storage: { local: { get: async () => ({}) } },
            },
        });
        ctx.globalThis = ctx;
        const src = fs.readFileSync(path.join(extDir, 'browser-phone.js'), 'utf8');
        vm.runInContext(`${src}\nglobalThis.AiPbxPhone = AiPbxPhone;`, ctx, {
            filename: 'extension/browser-phone.js',
        });
        return ctx.AiPbxPhone;
    };

    // Two ringing tabs, one focused -> focused must be true so OS notification is suppressed
    const phoneFocused = loadPhone([
        { id: 1, state: { token: 't1', state: 'incoming', focused: false, peer: '1001' } },
        { id: 2, state: { token: 't2', state: 'incoming', focused: true, peer: '1001' } },
    ]);
    const resFocused = await phoneFocused.ringingCall('https://pbx.example.com', true);
    assert.equal(resFocused.focused, true);
    assert.equal(resFocused.peer, '1001');
    assert.equal(resFocused.tabId, null);

    // Two ringing tabs, neither focused -> focused is false, peer preserved if unanimous, no ambiguous tabId
    const phoneUnfocused = loadPhone([
        { id: 1, state: { token: 't1', state: 'incoming', focused: false, peer: '1002' } },
        { id: 2, state: { token: 't2', state: 'incoming', focused: false, peer: '1002' } },
    ]);
    const resUnfocused = await phoneUnfocused.ringingCall('https://pbx.example.com', true);
    assert.equal(resUnfocused.focused, false);
    assert.equal(resUnfocused.peer, '1002');
    assert.equal(resUnfocused.tabId, null);

    // Single ringing tab -> returns full actionable call with tabId & token
    const phoneSingle = loadPhone([
        { id: 7, state: { token: 'tok7', state: 'incoming', focused: false, peer: '1003' } },
    ]);
    const resSingle = await phoneSingle.ringingCall('https://pbx.example.com', true);
    assert.equal(resSingle.focused, false);
    assert.equal(resSingle.tabId, 7);
    assert.equal(resSingle.token, 'tok7');
});
