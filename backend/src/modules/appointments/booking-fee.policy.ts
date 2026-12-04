export type BookingFeeState = 'WAITING_PAYMENT' | 'CONFIRMED' | 'EXPIRED' | 'CANCELLED';

export type BookingFeeHold = Readonly<{
  reference: string;
  amountInCents: number;
  expiresAt: Date;
  state: BookingFeeState;
  paidPaymentId?: string;
}>;

// Receber apenas dados consultados pelo servidor no provedor, nunca dados da URL de retorno do app.
export type VerifiedBookingFeePayment = Readonly<{
  id: string;
  reference: string;
  amountInCents: number;
  currency: string;
  status: 'approved' | 'pending' | 'rejected' | 'cancelled' | 'refunded';
}>;

export type BookingFeeDecision =
  | { action: 'KEEP_CURRENT_STATE' | 'IGNORE_UNRELATED_PAYMENT' }
  | { action: 'CONFIRM'; paymentId: string }
  | { action: 'REVIEW_PAYMENT'; reason: 'PAYMENT_MISMATCH' | 'HOLD_CLOSED' | 'SECOND_PAYMENT' | 'PAYMENT_REVERSED' };

export function decideBookingFee(
  hold: BookingFeeHold,
  payment: VerifiedBookingFeePayment,
  observedAt: Date,
): BookingFeeDecision {
  if (!hold.reference || payment.reference !== hold.reference) {
    return { action: 'IGNORE_UNRELATED_PAYMENT' };
  }

  if (payment.status !== 'approved') {
    if (hold.state === 'CONFIRMED' && hold.paidPaymentId === payment.id
      && (payment.status === 'refunded' || payment.status === 'cancelled')) {
      return { action: 'REVIEW_PAYMENT', reason: 'PAYMENT_REVERSED' };
    }
    return { action: 'KEEP_CURRENT_STATE' };
  }

  if (!payment.id || payment.currency !== 'BRL'
    || !Number.isSafeInteger(hold.amountInCents) || hold.amountInCents <= 0
    || !Number.isSafeInteger(payment.amountInCents) || payment.amountInCents !== hold.amountInCents) {
    return { action: 'REVIEW_PAYMENT', reason: 'PAYMENT_MISMATCH' };
  }

  if (hold.state === 'CONFIRMED') {
    return hold.paidPaymentId === payment.id ? { action: 'KEEP_CURRENT_STATE' }
      : { action: 'REVIEW_PAYMENT', reason: 'SECOND_PAYMENT' };
  }

  if (hold.state !== 'WAITING_PAYMENT' || !Number.isFinite(observedAt.getTime())
    || !Number.isFinite(hold.expiresAt.getTime()) || observedAt >= hold.expiresAt) {
    return { action: 'REVIEW_PAYMENT', reason: 'HOLD_CLOSED' };
  }

  return { action: 'CONFIRM', paymentId: payment.id };
}

export const DEFAULT_BOOKING_DEPOSIT_PERCENT = 50;
export const LATE_CANCELLATION_WINDOW_MINUTES = 120;

export function quoteBookingDeposit(
  servicePriceInCents: number,
  depositPercent = DEFAULT_BOOKING_DEPOSIT_PERCENT,
) {
  if (!Number.isSafeInteger(servicePriceInCents) || servicePriceInCents <= 0
    || !Number.isInteger(depositPercent) || depositPercent < 1 || depositPercent > 100) {
    throw new RangeError('Preço ou percentual de sinal inválido.');
  }
  const whole = Math.floor(servicePriceInCents / 100) * depositPercent;
  const fraction = Math.round(((servicePriceInCents % 100) * depositPercent) / 100);
  const depositInCents = whole + fraction;
  if (depositInCents === 0) throw new RangeError('Sinal é inferior a um centavo.');
  return { servicePriceInCents, depositInCents, balanceInCents: servicePriceInCents - depositInCents };
}

export function classifyCustomerCancellation(
  scheduledAt: Date,
  cancelledAt: Date,
  lateCancellationMinutes = LATE_CANCELLATION_WINDOW_MINUTES,
) {
  if (!Number.isInteger(lateCancellationMinutes) || lateCancellationMinutes < 0) {
    return 'REVIEW' as const;
  }
  const minutesRemaining = (scheduledAt.getTime() - cancelledAt.getTime()) / 60000;
  if (!Number.isFinite(minutesRemaining) || minutesRemaining < 0) return 'REVIEW' as const;
  // Classificação para aviso/conciliação; não decide ou executa estorno.
  return minutesRemaining <= lateCancellationMinutes ? 'LATE' as const : 'IN_ADVANCE' as const;
}
