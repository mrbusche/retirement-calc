const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function createApp(initialUrl = 'https://example.test/calculator?theme=dark#results', savedProfile) {
    const html = fs.readFileSync('index.html', 'utf8');
    const script = html.match(/<script>\s*(\/\*\*[\s\S]*?)<\/script>/)[1];
    const elements = new Map();
    const downloads = [];
    const storage = new Map(savedProfile ? [['retirement_tax_calc_v3', JSON.stringify(savedProfile)]] : []);
    let blob;
    let onReady;
    const window = {
        location: { href: initialUrl },
        history: { state: null, replaceState(state, unused, url) { window.location.href = url; } }
    };
    class MockURL extends URL {
        static createObjectURL(value) { blob = value; return 'blob:profile'; }
        static revokeObjectURL() {}
    }
    function element(id) {
        if (!elements.has(id)) {
            elements.set(id, {
                listeners: {},
                classList: { remove() {} },
                focus() {},
                select() {},
                addEventListener(type, handler) { this.listeners[type] = handler; },
                click() { if (this.listeners.click) this.listeners.click({ target: this }); }
            });
        }
        return elements.get(id);
    }
    const context = vm.createContext({
        Blob,
        URL: MockURL,
        window,
        localStorage: {
            getItem(key) { return storage.get(key) || null; },
            setItem(key, value) { storage.set(key, value); }
        },
        document: {
            getElementById: element,
            addEventListener(type, handler) { if (type === 'DOMContentLoaded') onReady = handler; },
            createElement() { return { click() { downloads.push(this.download); } }; },
            body: { appendChild() {}, removeChild() {} }
        },
        setTimeout() {},
        clearTimeout() {}
    });
    vm.runInContext(script, context);
    vm.runInContext(`
        globalThis.realRecalculate = recalculateAndRender;
        syncStaticInputs = () => { globalThis.synced = true; };
        renderTaxableAccounts = () => { globalThis.taxableRendered = true; };
        renderNonTaxableAccounts = () => { globalThis.nonTaxableRendered = true; };
        recalculateAndRender = () => { saveState(); globalThis.recalculated = true; };
        showToast = (message, isError) => { globalThis.toast = { message, isError }; };
        bindEvents();
    `, context);
    return {
        context, element, downloads, storage, window,
        boot() { onReady(); },
        get blob() { return blob; },
        state() { return JSON.parse(vm.runInContext('JSON.stringify(state)', context)); }
    };
}

test('exports and restores current inputs, accounts and display mode', async () => {
    const app = createApp();
    vm.runInContext(`
        state.birthYear = 1978;
        state.displayMode = 'nominal';
        state.socialSecurityMonthly = 2345;
        state.socialSecurityAge = 67;
        state.taxableAccounts = [{ id: 'tx_1', name: 'Savings & investments', balance: 12345, unrealizedGain: -500, annualContribution: 4567 }];
        state.nonTaxableAccounts = [];
    `, app.context);
    const original = app.state();
    app.element('btn-export-profile').click();
    assert.deepEqual(app.downloads, ['retirement-profile.json']);
    const exported = await app.blob.text();
    assert.equal(JSON.parse(exported).version, 1);
    vm.runInContext('state = getDefaultState()', app.context);
    const input = app.element('input-import-profile');
    input.files = [{ text: async () => exported }];
    input.value = 'profile.json';
    await input.listeners.change({ target: input });
    assert.deepEqual(app.state(), original);
    assert.equal(input.value, '');
    assert.equal(app.context.synced, true);
    assert.equal(app.context.taxableRendered, true);
    assert.equal(app.context.nonTaxableRendered, true);
    assert.equal(app.context.recalculated, true);
    assert.deepEqual(JSON.parse(app.storage.get('retirement_tax_calc_v3')), original);
    assert.equal(new URL(app.window.location.href).searchParams.get('displayMode'), 'nominal');
    assert.equal(new URL(app.window.location.href).searchParams.get('socialSecurityMonthly'), '2345');
    assert.equal(new URL(app.window.location.href).searchParams.get('socialSecurityAge'), '67');
    assert.equal(new URL(app.window.location.href).searchParams.get('taxable.0.annualContribution'), '4567');
    assert.equal(new URL(app.window.location.href).searchParams.get('nonTaxableCount'), '0');
});

test('keeps the address and displayed link current and restores the profile on reload', () => {
    const app = createApp();
    app.boot();
    const birthYear = app.element('input-birth-year');
    birthYear.value = '1978';
    birthYear.listeners.input();
    const socialSecurity = app.element('input-social-security');
    socialSecurity.value = '2100';
    socialSecurity.listeners.input();
    const socialSecurityAge = app.element('input-social-security-age');
    assert.equal(app.state().socialSecurityAge, 62);
    socialSecurityAge.value = '67';
    socialSecurityAge.listeners.input();
    app.element('taxable-accounts-list').listeners.input({
        target: {
            value: '3500',
            classList: { contains: () => true },
            closest: () => ({ getAttribute: () => 'tx_1', querySelector: () => null }),
            getAttribute: () => 'annualContribution'
        }
    });
    app.element('btn-add-nontaxable').click();
    const accountList = app.element('nontaxable-accounts-list');
    const lastId = app.state().nonTaxableAccounts.at(-1).id;
    accountList.listeners.input({
        target: {
            value: 'Roth & savings',
            classList: { contains: () => true },
            closest: () => ({ getAttribute: () => lastId }),
            getAttribute: () => 'name'
        }
    });
    accountList.listeners.input({
        target: {
            value: '8000',
            classList: { contains: () => true },
            closest: () => ({ getAttribute: () => lastId }),
            getAttribute: () => 'annualContribution'
        }
    });
    app.element('btn-create-profile-link').click();
    const link = app.element('profile-link').value;
    assert.equal(link, app.window.location.href);
    const url = new URL(link);
    assert.equal(url.searchParams.get('theme'), 'dark');
    assert.equal(url.hash, '#results');
    assert.equal(url.searchParams.get('birthYear'), '1978');
    assert.equal(url.searchParams.get('socialSecurityMonthly'), '2100');
    assert.equal(url.searchParams.get('socialSecurityAge'), '67');
    assert.equal(url.searchParams.get('taxable.0.annualContribution'), '3500');
    assert.equal(url.searchParams.get('nonTaxable.3.name'), 'Roth & savings');
    assert.equal(url.searchParams.get('nonTaxable.3.annualContribution'), '8000');
    birthYear.value = '1979';
    birthYear.listeners.input();
    assert.equal(new URL(app.window.location.href).searchParams.get('birthYear'), '1979');
    assert.equal(app.element('profile-link').value, app.window.location.href);
    const reloaded = createApp(app.window.location.href);
    reloaded.boot();
    assert.deepEqual(reloaded.state(), app.state());
    assert.deepEqual(JSON.parse(reloaded.storage.get('retirement_tax_calc_v3')), app.state());
    assert.equal(reloaded.context.toast.message, 'Profile loaded from link');
    reloaded.element('btn-mode-real').click();
    reloaded.element('btn-reset').click();
    assert.equal(new URL(reloaded.window.location.href).searchParams.get('birthYear'), '1985');
});

test('invalid links leave the saved profile intact without rewriting the URL', () => {
    const url = 'https://example.test/?profileVersion=1&birthYear=1978';
    const app = createApp(url);
    const original = app.state();
    app.boot();
    assert.deepEqual(app.state(), original);
    assert.equal(app.window.location.href, url);
    assert.equal(app.context.toast.isError, true);
    app.element('btn-create-profile-link').click();
    assert.equal(new URL(app.window.location.href).searchParams.get('birthYear'), String(original.birthYear));
});

test('older JSON profiles and links without Social Security retain zero benefits', async () => {
    const app = createApp();
    app.boot();
    const oldUrl = new URL(app.window.location.href);
    oldUrl.searchParams.delete('socialSecurityMonthly');
    oldUrl.searchParams.delete('socialSecurityAge');
    for (const key of [...oldUrl.searchParams.keys()]) {
        if (key.endsWith('.annualContribution')) oldUrl.searchParams.delete(key);
    }
    const reloaded = createApp(oldUrl.href);
    reloaded.boot();
    assert.equal(reloaded.state().socialSecurityMonthly, 0);
    assert.equal(reloaded.state().socialSecurityAge, 62);
    assert.equal(reloaded.state().taxableAccounts[0].annualContribution, 0);
    assert.equal(reloaded.state().nonTaxableAccounts[0].annualContribution, 0);
    const profile = reloaded.state();
    delete profile.socialSecurityMonthly;
    delete profile.socialSecurityAge;
    for (const account of [...profile.taxableAccounts, ...profile.nonTaxableAccounts]) delete account.annualContribution;
    const input = app.element('input-import-profile');
    input.files = [{ text: async () => JSON.stringify({ version: 1, profile }) }];
    await input.listeners.change({ target: input });
    assert.equal(app.state().socialSecurityMonthly, 0);
    assert.equal(app.state().socialSecurityAge, 62);
    assert.equal(app.state().taxableAccounts[0].annualContribution, 0);
    const stored = createApp('https://example.test/', profile);
    stored.boot();
    assert.equal(stored.state().socialSecurityAge, 62);
    assert.equal(stored.state().taxableAccounts[0].annualContribution, 0);
    assert.equal(new URL(stored.window.location.href).searchParams.get('nonTaxable.0.annualContribution'), '0');
});

test('cleared numeric inputs update state and survive profile link reloads', () => {
    const app = createApp();
    app.boot();
    for (const [id, key] of [
        ['input-birth-year', 'birthYear'], ['input-spending', 'annualSpending'],
        ['input-social-security', 'socialSecurityMonthly'], ['input-social-security-age', 'socialSecurityAge'],
        ['input-return', 'expectedReturn'], ['input-inflation', 'inflationRate'],
        ['input-plan-age', 'planToAge'], ['input-state-tax', 'stateTaxRate']
    ]) {
        const input = app.element(id);
        input.value = '';
        input.listeners.input();
        assert.equal(app.state()[key], 0, key);
        assert.equal(new URL(app.window.location.href).searchParams.get(key), '0');
        input.listeners.blur();
        assert.equal(input.value, '0', key);
    }
    for (const [list, id, fields] of [
        ['taxable-accounts-list', 'tx_1', ['balance', 'unrealizedGain', 'annualContribution']],
        ['nontaxable-accounts-list', 'nt_1', ['balance', 'annualContribution']]
    ]) {
        for (const field of fields) {
            const event = {
                target: {
                    type: 'number',
                    value: '',
                    classList: { contains: () => true },
                    closest: () => ({ getAttribute: () => id, querySelector: () => null }),
                    getAttribute: () => field
                }
            };
            app.element(list).listeners.input(event);
            app.element(list).listeners.focusout(event);
            assert.equal(event.target.value, '0', `${list}.${field}`);
        }
    }
    const reloaded = createApp(app.window.location.href);
    reloaded.boot();
    assert.deepEqual(reloaded.state(), app.state());
    assert.equal(reloaded.state().taxableAccounts[0].balance, 0);
    assert.equal(reloaded.state().taxableAccounts[0].unrealizedGain, 0);
    assert.equal(reloaded.state().nonTaxableAccounts[0].balance, 0);
});

test('clearing Social Security immediately removes benefits from the simulation', () => {
    const app = createApp();
    app.boot();
    vm.runInContext(`
        state.birthYear = CURRENT_YEAR - 62;
        state.planToAge = 63;
        state.socialSecurityAge = 62;
        state.socialSecurityMonthly = 2000;
        state.annualSpending = 0;
        state.expectedReturn = 0;
        state.inflationRate = 0;
        state.taxableAccounts = [];
        state.nonTaxableAccounts = [];
        recalculateAndRender = realRecalculate;
        renderPortfolioChart = () => {};
        renderWithdrawalChart = () => {};
        renderSimulationTable = () => {};
    `, app.context);
    vm.runInContext('recalculateAndRender()', app.context);
    const benefit = () => vm.runInContext('lastSimulation.sim.rows[0].socialSecurity', app.context);
    assert.equal(benefit(), 24000);
    const input = app.element('input-social-security');
    input.value = '';
    input.listeners.input();
    assert.equal(benefit(), 0);
    assert.equal(JSON.parse(app.storage.get('retirement_tax_calc_v3')).socialSecurityMonthly, 0);
    input.listeners.blur();
    assert.equal(input.value, '0');
    input.value = '1500';
    input.listeners.input();
    assert.equal(benefit(), 18000);
});

test('rejects invalid files without replacing or saving the current profile', async () => {
    const app = createApp();
    const original = app.state();
    const input = app.element('input-import-profile');
    for (const text of [
        '{',
        JSON.stringify({ version: 2, profile: original }),
        JSON.stringify({ version: 1, profile: { ...original, filingStatus: 'invalid' } }),
        JSON.stringify({ version: 1, profile: { ...original, expectedReturn: null } }),
        JSON.stringify({ version: 1, profile: { ...original, socialSecurityMonthly: -1 } }),
        JSON.stringify({ version: 1, profile: { ...original, taxableAccounts: [{ ...original.taxableAccounts[0], annualContribution: -1 }] } }),
        JSON.stringify({ version: 1, profile: { ...original, nonTaxableAccounts: [{ ...original.nonTaxableAccounts[0], annualContribution: null }] } }),
        JSON.stringify({ version: 1, profile: { ...original, taxableAccounts: [original.taxableAccounts[0], original.taxableAccounts[0]] } }),
        JSON.stringify({ version: 1, profile: { ...original, taxableAccounts: [{ id: '" onmouseover="bad', name: 'x', balance: 1, unrealizedGain: 0 }] } }),
        JSON.stringify({ version: 1, profile: { ...original, nonTaxableAccounts: [{ id: 'nt_1', name: 'x', balance: 1, preset: 'unknown' }] } })
    ]) {
        input.files = [{ text: async () => text }];
        input.value = 'profile.json';
        await input.listeners.change({ target: input });
        assert.deepEqual(app.state(), original);
        assert.equal(input.value, '');
        assert.equal(app.context.toast.isError, true);
        assert.equal(app.storage.size, 0);
    }
    input.files = [{ text: async () => { throw new Error('Read failed'); } }];
    await input.listeners.change({ target: input });
    assert.deepEqual(app.state(), original);
    assert.equal(app.context.toast.isError, true);
    assert.match(app.context.toast.message, /Read failed/);
});
