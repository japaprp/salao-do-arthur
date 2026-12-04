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
