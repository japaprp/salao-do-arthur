import { calculateCutPlan, emptyCutPlan, exampleCutPlan, parseHundredths } from './cut-planner';

test('reproduces the illustrative figures without guessing missing sales', () => {
  expect(calculateCutPlan(exampleCutPlan)).toEqual({
    status: 'ready', remainingPerCut: 1550, commissionPerCut: 2250, investmentPerMonth: 500000,
    operating: { perMonth: 246, perDay: 10 },
    withOwnerPay: { perMonth: 439, perDay: 17 },
    withInvestment: { perMonth: 762, perDay: 30 },
  });
});

test.each([['0,01', 1], ['45.5', 4550], ['0', 0], [' 45,50 ', 4550]])('parses %s', (raw, result) => {
  expect(parseHundredths(raw)).toBe(result);
});

test.each(['-1', '3.800,00', '3e2', '100,123', 'Infinity', ''])('rejects %s', raw => {
  expect(parseHundredths(raw)).toBeNull();
});

test.each([
  { days: '0' }, { days: '32' }, { days: '2,5' }, { commission: '100,01' },
  { months: '' }, { months: '2.5' }, { fixedCosts: '' }, { price: '0' },
])('rejects invalid scenario settings (%p)', overrides => {
  expect(calculateCutPlan({ ...exampleCutPlan, ...overrides })).toEqual({ status: 'invalid' });
});

test('shows zero goals only if explicit zero costs are supplied', () => {
  expect(calculateCutPlan({ ...emptyCutPlan, price: '45', fixedCosts: '0', days: '26' }))
    .toMatchObject({ status: 'ready', operating: { perMonth: 0, perDay: 0 }, withInvestment: null });
});

test('does not divide by zero or advertise a negative target', () => {
  expect(calculateCutPlan({ ...exampleCutPlan, commission: '100', fees: '', materials: '' }))
    .toEqual({ status: 'no-margin', remainingPerCut: 0 });
  expect(calculateCutPlan({ ...exampleCutPlan, materials: '30' }))
    .toEqual({ status: 'no-margin', remainingPerCut: -1050 });
});

test('rounds commission and investment allocation conservatively to cents', () => {
  expect(calculateCutPlan({ ...exampleCutPlan, price: '1,01', commission: '50', fees: '', materials: '', investment: '0,01', months: '3' }))
    .toMatchObject({ status: 'ready', commissionPerCut: 51, remainingPerCut: 50, investmentPerMonth: 1 });
});
