const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function engine() {
    const script = fs.readFileSync('index.html', 'utf8').match(/<script>\s*(\/\*\*[\s\S]*?)<\/script>/)[1];
    const context = vm.createContext({
        localStorage: { getItem: () => null },
        document: { addEventListener() {} }
    });
    vm.runInContext(script, context);
    return (expression) => JSON.parse(vm.runInContext(`JSON.stringify(${expression})`, context));
}

test('contributions grow in their respective buckets, are fixed nominal amounts, and stop at retirement', () => {
    const run = engine();
    const sim = run(`runSimulation({
        ...getDefaultState(), birthYear: 1985, planToAge: 44, annualSpending: 0,
        expectedReturn: 10, inflationRate: 10,
        taxableAccounts: [{ id: 'tx', name: 'Brokerage', balance: 0, unrealizedGain: 0, annualContribution: 10000 }],
        nonTaxableAccounts: [
            { id: 'nt1', name: 'Roth', preset: 'roth_ira', balance: 0, annualContribution: 2000 },
            { id: 'nt2', name: '401k', preset: 'trad_401k', balance: 0, annualContribution: 3000 }
        ]
    }, 2028)`);
    assert.equal(sim.rows[0].contributions, 15000);
    assert.equal(sim.rows[0].endTaxable, 10000);
    assert.equal(sim.rows[0].endRoth, 2000);
    assert.equal(sim.rows[0].endDeferred, 3000);
    assert.equal(sim.rows[1].contributions, 15000);
    assert.equal(sim.rows[1].endTaxable, 21000);
    assert.equal(sim.rows[1].endRoth, 4200);
    assert.equal(sim.rows[1].endDeferred, 6300);
    assert.equal(sim.portfolioAtRetireNominal, 31500);
    assert.equal(sim.rows[2].contributions, 0);
    assert.ok(Math.abs(sim.rows[2].endTotal - 34650) < 0.001);
});

test('brokerage contributions increase cost basis before retirement withdrawals', () => {
    const run = engine();
    const sim = run(`runSimulation({
        ...getDefaultState(), birthYear: 1966, planToAge: 61, annualSpending: 1500,
        expectedReturn: 0, inflationRate: 0, stateTaxRate: 0,
        taxableAccounts: [{ id: 'tx', name: 'Brokerage', balance: 1000, unrealizedGain: 500, annualContribution: 1000 }],
        nonTaxableAccounts: []
    }, 2027)`);
    assert.equal(sim.rows[0].endTaxable, 2000);
    assert.ok(Math.abs(sim.rows[1].realizedGainLoss - 375) < 0.2);
    assert.equal(sim.rows[1].contributions, 0);
});

test('contributions can change the earliest feasible retirement year', () => {
    const run = engine();
    const results = run(`(() => {
        const cfg = {
            ...getDefaultState(), birthYear: 1964, planToAge: 64, annualSpending: 10000,
            expectedReturn: 0, inflationRate: 0, stateTaxRate: 0,
            taxableAccounts: [{ id: 'tx', name: 'Brokerage', balance: 10000, unrealizedGain: 0, annualContribution: 10000 }],
            nonTaxableAccounts: []
        };
        const withSavings = findEarliestRetirement(cfg);
        cfg.taxableAccounts[0].annualContribution = 0;
        const withoutSavings = findEarliestRetirement(cfg);
        return { withSavings, withoutSavings };
    })()`);
    assert.equal(results.withSavings.achievable, true);
    assert.equal(results.withSavings.sim.retireYear, 2027);
    assert.equal(results.withoutSavings.achievable, true);
    assert.equal(results.withoutSavings.sim.retireYear, 2028);
});
