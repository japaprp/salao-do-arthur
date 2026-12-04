import { BookingFeeHold, decideBookingFee, VerifiedBookingFeePayment, quoteBookingDeposit, classifyCustomerCancellation } from './booking-fee.policy';

const observedAt = new Date('2030-05-01T12:00:00Z');
// Quantia fictícia para QA; preço comercial será configurado pela barbearia.
const hold: BookingFeeHold = {
  reference: 'reserva-ficticia', amountInCents: 1234, state: 'WAITING_PAYMENT',
  expiresAt: new Date('2030-05-01T12:10:00Z'),
};
const approved: VerifiedBookingFeePayment = {
  id: 'pagamento-ficticio', reference: hold.reference, amountInCents: hold.amountInCents,
  currency: 'BRL', status: 'approved',
};

describe('Política de confirmação da taxa de agendamento', () => {
  it('confirma apenas para uma aprovação correspondente e com retenção ativa', () => {
    expect(decideBookingFee(hold, approved, observedAt)).toEqual({ action: 'CONFIRM', paymentId: approved.id });
    expect(decideBookingFee(hold, { ...approved, status: 'pending' }, observedAt))
      .toEqual({ action: 'KEEP_CURRENT_STATE' });
    expect(decideBookingFee(hold, { ...approved, reference: 'outra-reserva' }, observedAt))
      .toEqual({ action: 'IGNORE_UNRELATED_PAYMENT' });
  });

  it('não libera horário com valor ou moeda divergentes', () => {
    for (const actual of [{ ...approved, amountInCents: 1235 }, { ...approved, currency: 'USD' }]) {
      expect(decideBookingFee(hold, actual, observedAt))
        .toEqual({ action: 'REVIEW_PAYMENT', reason: 'PAYMENT_MISMATCH' });
    }
  });

  it('não confirma um pagamento depois do prazo ou do cancelamento', () => {
    expect(decideBookingFee(hold, approved, hold.expiresAt))
      .toEqual({ action: 'REVIEW_PAYMENT', reason: 'HOLD_CLOSED' });
    expect(decideBookingFee({ ...hold, state: 'CANCELLED' }, approved, observedAt))
      .toEqual({ action: 'REVIEW_PAYMENT', reason: 'HOLD_CLOSED' });
  });

  it('mantém a confirmação em notificações repetidas e sinaliza pagamentos distintos ou estornos', () => {
    const confirmed: BookingFeeHold = { ...hold, state: 'CONFIRMED', paidPaymentId: approved.id };
    expect(decideBookingFee(confirmed, approved, observedAt)).toEqual({ action: 'KEEP_CURRENT_STATE' });
    expect(decideBookingFee(confirmed, { ...approved, id: 'segunda-cobranca' }, observedAt))
      .toEqual({ action: 'REVIEW_PAYMENT', reason: 'SECOND_PAYMENT' });
    expect(decideBookingFee(confirmed, { ...approved, status: 'refunded' }, observedAt))
      .toEqual({ action: 'REVIEW_PAYMENT', reason: 'PAYMENT_REVERSED' });
  });
});

describe('Sinal abatido e prazo de cancelamento', () => {
  it('divide o corte de R$ 40 em R$ 20 de sinal e R$ 20 no atendimento', () => {
    expect(quoteBookingDeposit(4000)).toEqual({
      servicePriceInCents: 4000, depositInCents: 2000, balanceInCents: 2000,
    });
    expect(quoteBookingDeposit(6000).depositInCents).toBe(3000);
    expect(quoteBookingDeposit(4000, 25).balanceInCents).toBe(3000);
    expect(quoteBookingDeposit(4001)).toEqual({
      servicePriceInCents: 4001, depositInCents: 2001, balanceInCents: 2000,
    });
    expect(() => quoteBookingDeposit(4000, 101)).toThrow();
  });

  it('considera duas horas exatas ou menos como cancelamento tardio', () => {
    const scheduled = new Date('2030-05-01T14:00:00Z');
    expect(classifyCustomerCancellation(scheduled, new Date('2030-05-01T11:59:59Z'))).toBe('IN_ADVANCE');
    expect(classifyCustomerCancellation(scheduled, new Date('2030-05-01T12:00:00Z'))).toBe('LATE');
    expect(classifyCustomerCancellation(scheduled, new Date('2030-05-01T13:59:00Z'))).toBe('LATE');
    expect(classifyCustomerCancellation(scheduled, new Date('2030-05-01T14:01:00Z'))).toBe('REVIEW');
    expect(classifyCustomerCancellation(scheduled, new Date('2030-05-01T12:59:00Z'), 60)).toBe('IN_ADVANCE');
    expect(classifyCustomerCancellation(scheduled, new Date('2030-05-01T13:00:00Z'), 60)).toBe('LATE');
  });
});
