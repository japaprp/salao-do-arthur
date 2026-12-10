export const emptyCutPlan = {
  price: '', commission: '', materials: '', fees: '', fixedCosts: '',
  ownerPay: '', days: '', investment: '', months: '',
};

export type CutPlanInput = typeof emptyCutPlan;

export const exampleCutPlan: CutPlanInput = {
  price: '45,00', commission: '50', materials: '4,00', fees: '3,00',
  fixedCosts: '3800,00', ownerPay: '3000,00', days: '26',
  investment: '60000,00', months: '12',
};

// Parse ungrouped decimals directly into hundredths without floating-point arithmetic.
export function parseHundredths(input: string): number | null {
  const match = /^(\d{1,9})(?:[,.](\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

function optionalAmount(value: string) {
  return value.trim() === '' ? 0 : parseHundredths(value);
}

function boundedInteger(input: string, max: number) {
  const clean = input.trim();
  const value = /^\d{1,3}$/.test(clean) ? Number(clean) : 0;
  return value >= 1 && value <= max ? value : null;
}

export function calculateCutPlan(input: CutPlanInput) {
  const price = parseHundredths(input.price);
  const fixedCosts = parseHundredths(input.fixedCosts);
  const commission = optionalAmount(input.commission);
  const materials = optionalAmount(input.materials);
  const fees = optionalAmount(input.fees);
  const ownerPay = optionalAmount(input.ownerPay);
  const investment = optionalAmount(input.investment);
  const days = boundedInteger(input.days, 31);
  const months = input.months.trim() === '' ? null : boundedInteger(input.months, 999);

  if (
    price === null || price <= 0 || fixedCosts === null || commission === null ||
    commission > 10000 || materials === null || fees === null || ownerPay === null ||
    investment === null || days === null ||
    (months === null && (investment > 0 || input.months.trim() !== ''))
  ) return { status: 'invalid' } as const;

  const commissionPerCut = Math.floor((price * commission + 5000) / 10000);
  const remainingPerCut = price - commissionPerCut - materials - fees;
  if (remainingPerCut <= 0) return { status: 'no-margin', remainingPerCut } as const;

  const target = (monthlyCost: number) => {
    const perMonth = Math.ceil(monthlyCost / remainingPerCut);
    return { perMonth, perDay: Math.ceil(perMonth / days) };
  };
  const investmentPerMonth = months === null ? 0 : Math.ceil(investment / months);

  return {
    status: 'ready', remainingPerCut, commissionPerCut, investmentPerMonth,
    operating: target(fixedCosts),
    withOwnerPay: target(fixedCosts + ownerPay),
    withInvestment: investment > 0 ? target(fixedCosts + ownerPay + investmentPerMonth) : null,
  } as const;
}
