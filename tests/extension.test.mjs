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

    return {
        AiPbxNumber: context.AiPbxNumber,
        AiPbxScreenPop: context.AiPbxScreenPop,
        AiPbxPageNumbers: context.AiPbxPageNumbers,
    };
}

const { AiPbxNumber, AiPbxScreenPop, AiPbxPageNumbers } = loadExtensionModules();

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
