import { ServiceUnavailableException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { BookingDepositsService } from './booking-deposits.service';

const user = { userId: 'cliente', tenantId: 'barbearia', email: 'qa@example.invalid', role: UserRole.CLIENT };

describe('Reserva com sinal', () => {
  it('não cria reserva nem pagamento se a integração não estiver ligada', async () => {
    const flag = process.env.BOOKING_DEPOSITS_ENABLED;
    delete process.env.BOOKING_DEPOSITS_ENABLED;
    const appointments = { prepareSelfBooking: jest.fn() };
    const provider = { createPreference: jest.fn() };
    const service = new BookingDepositsService(
      appointments as never, {} as never, {} as never, provider as never, {} as never,
    );
    try {
      await expect(service.start(user, {
        serviceId: 'corte', professionalId: 'arthur', scheduledAt: new Date().toISOString(),
        expectedServicePriceCents: 4000, expectedDepositCents: 2000,
      })).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(appointments.prepareSelfBooking).not.toHaveBeenCalled();
      expect(provider.createPreference).not.toHaveBeenCalled();
    } finally {
      if (flag === undefined) delete process.env.BOOKING_DEPOSITS_ENABLED;
      else process.env.BOOKING_DEPOSITS_ENABLED = flag;
    }
  });

  it('encaminha para a própria reserva apenas o pagamento consultado no provedor', async () => {
    const id = '8dd73741-0170-464a-b25a-2f4b69a8986c';
    const repository = { settleBookingHold: jest.fn() };
    const provider = {
      validateWebhookSignature: jest.fn(),
      getPayment: jest.fn().mockResolvedValue({
        id: '123', status: 'approved', externalReference: `booking-${id}`,
        transactionAmount: 20, raw: { currency_id: 'BRL' }, paymentMethod: 'PIX',
      }),
    };
    const service = new BookingDepositsService(
      {} as never, repository as never, {} as never, provider as never, {} as never,
    );
    await service.receiveWebhook({
      body: { type: 'payment' }, query: { 'data.id': '123' }, headers: {},
    });
    expect(provider.validateWebhookSignature).toHaveBeenCalled();
    expect(provider.getPayment).toHaveBeenCalledWith('123');
    expect(repository.settleBookingHold).toHaveBeenCalledTimes(1);
    expect(repository.settleBookingHold).toHaveBeenCalledWith(id, {
      id: '123', status: 'approved', reference: `booking-${id}`, amountInCents: 2000, currency: 'BRL',
    }, 'PIX');
  });
});
