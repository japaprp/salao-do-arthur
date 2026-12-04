import { BookingFeeHold, decideBookingFee, VerifiedBookingFeePayment } from './booking-fee.policy';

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
