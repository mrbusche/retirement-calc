const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function engine() {
    const html = fs.readFileSync('index.html', 'utf8');
    const script = html.match(/<script>\s*(\/\*\*[\s\S]*?)<\/script>/)[1];
    const context = vm.createContext({
        localStorage: { getItem: () => null },
        document: { addEventListener() {} }
    });
    vm.runInContext(script, context);
    return (expression) => JSON.parse(vm.runInContext(`JSON.stringify(${expression})`, context));
}

test('models federal taxable benefits at both fixed thresholds and the 85% cap', () => {
    const run = engine();
    const tax = (income, benefits, status = 'Single', extra = '') => run(`computeAnnualTaxes({
        ordinaryIncome: ${income}, socialSecurity: ${benefits}, realizedCapGainLoss: 0,
        lossCarryforwardIn: 0, filingStatus: '${status}', inflationFactor: 2,
        stateTaxRate: 0, earlyPenaltyAmount: 0 ${extra}
    })`);
    assert.equal(tax(10000, 24000).taxableSocialSecurity, 0);
    assert.equal(tax(20000, 24000).taxableSocialSecurity, 3500);
    assert.equal(tax(40000, 24000).taxableSocialSecurity, 19800);
    assert.equal(tax(100000, 24000).taxableSocialSecurity, 20400);
    assert.equal(tax(40000, 24000, 'MFJ').taxableSocialSecurity, 12800);
    assert.equal(tax(20000, 24000, 'HoH', ', realizedCapGainLoss: -3000').taxableSocialSecurity, 2000);
    assert.equal(tax(20000, 24000, 'Single', ', realizedCapGainLoss: 10000').taxableSocialSecurity, 11300);
});

test('benefits start at 62 in retirement and reduce withdrawals while preserving taxes', () => {
    const run = engine();
    const sim = run(`runSimulation({
        ...getDefaultState(), birthYear: 1965, planToAge: 64, annualSpending: 50000,
        socialSecurityMonthly: 2000, expectedReturn: 0, inflationRate: 0, stateTaxRate: 0,
        filingStatus: 'Single', taxableAccounts: [],
        nonTaxableAccounts: [{ id: 'nt_1', name: 'IRA', preset: 'trad_ira', balance: 1000000 }]
    }, 2026)`);
    const age61 = sim.rows.find(row => row.age === 61);
    const age62 = sim.rows.find(row => row.age === 62);
    assert.equal(age61.socialSecurity, 0);
    assert.equal(age62.socialSecurity, 24000);
    assert.ok(age62.pulledDeferred < age61.pulledDeferred);
    assert.ok(Math.abs(age62.pulledDeferred + age62.socialSecurity - age62.totalTax - 50000) < 1);
    assert.ok(age62.totalTax > 0);
    assert.equal(age62.effTaxRate, age62.totalTax / (age62.pulledDeferred + 24000) * 100);
});

test('benefits start at the selected age without changing the entered benefit', () => {
    const run = engine();
    const sim = run(`runSimulation({
        ...getDefaultState(), birthYear: 1964, planToAge: 68, annualSpending: 0,
        socialSecurityAge: 67, socialSecurityMonthly: 2000, expectedReturn: 0, inflationRate: 0,
        taxableAccounts: [], nonTaxableAccounts: []
    }, 2026)`);
    assert.equal(sim.rows.find(row => row.age === 66).socialSecurity, 0);
    assert.equal(sim.rows.find(row => row.age === 67).socialSecurity, 24000);
});

test('benefit-only income can cover spending and surplus is saved after tax', () => {
    const run = engine();
    const sim = run(`runSimulation({
        ...getDefaultState(), birthYear: 1964, planToAge: 63, annualSpending: 10000,
        socialSecurityMonthly: 2000, expectedReturn: 0, inflationRate: 0, stateTaxRate: 0,
        taxableAccounts: [], nonTaxableAccounts: []
    }, 2026)`);
    assert.equal(sim.survived, true);
    assert.equal(sim.rows[0].pulledTaxable, 0);
    assert.equal(sim.rows[0].endTaxable, 14000);
    assert.equal(sim.rows[1].endTaxable, 28000);
});

test('benefits are inflation-adjusted and are not modeled during accumulation', () => {
    const run = engine();
    const sim = run(`runSimulation({
        ...getDefaultState(), birthYear: 1964, planToAge: 64, annualSpending: 0,
        socialSecurityMonthly: 1000, expectedReturn: 0, inflationRate: 10, stateTaxRate: 0,
        taxableAccounts: [], nonTaxableAccounts: []
    }, 2027)`);
    assert.equal(sim.rows[0].socialSecurity, 0);
    assert.ok(Math.abs(sim.rows[1].socialSecurity - 13200) < 0.001);
});

test('taxes reduce a benefit surplus and insufficient benefits still cause a shortfall', () => {
    const run = engine();
    const sim = run(`runSimulation({
        ...getDefaultState(), birthYear: 1964, planToAge: 62, annualSpending: 10000,
        socialSecurityMonthly: 5000, expectedReturn: 0, inflationRate: 0, stateTaxRate: 10,
        filingStatus: 'Single', taxableAccounts: [], nonTaxableAccounts: []
    }, 2026)`);
    assert.equal(sim.survived, true);
    assert.equal(sim.rows[0].totalTax, 250);
    assert.equal(sim.rows[0].endTaxable, 49750);
    const shortfall = run(`runSimulation({
        ...getDefaultState(), birthYear: 1964, planToAge: 62, annualSpending: 50000,
        socialSecurityMonthly: 1000, expectedReturn: 0, inflationRate: 0, stateTaxRate: 0,
        taxableAccounts: [], nonTaxableAccounts: []
    }, 2026)`);
    assert.equal(shortfall.survived, false);
    assert.equal(shortfall.rows[0].shortfall, true);
});
