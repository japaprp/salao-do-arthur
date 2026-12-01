/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import { createHash } from 'node:crypto';
import { OrderStatus, PaymentMethod, PaymentStatus, StockMovementType } from '@prisma/client';
import { PaymentsService } from './payments.service';

describe('PaymentsService', () => {
  const transaction = {
    $queryRaw: jest.fn().mockResolvedValue([{ id: 'payment-1' }]),
    payment: {
      findFirst: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    order: {
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    inventory: {
      update: jest.fn(),
      updateMany: jest.fn(),
      findUnique: jest.fn(),
    },
    stockMovement: {
      create: jest.fn(),
    },
    refund: {
      findUnique: jest.fn(),
      aggregate: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
  };

  const prisma = {
    order: {
      findFirst: jest.fn(),
    },
    payment: {
      findFirst: jest.fn(),
      findFirstOrThrow: jest.fn(),
      findMany: jest.fn(),
    },
    refund: {
      findUnique: jest.fn(),
      aggregate: jest.fn().mockResolvedValue({ _sum: { amount: null } }),
    },
    paymentWebhookEvent: {
      upsert: jest.fn(),
      updateMany: jest.fn(),
      update: jest.fn(),
      findUnique: jest.fn(),
    },
    withTenant: jest.fn((_tenantId: string, operation: (client: typeof transaction) => unknown) =>
      operation(transaction),
    ),
  };

  const mercadoPagoProvider = {
    validateWebhookSignature: jest.fn(),
    getPayment: jest.fn(),
    cancelPayment: jest.fn(),
    refundPayment: jest.fn(),
  };

  const auditService = {
    record: jest.fn(),
  };

  const loyaltyService = {
    awardPaidOrder: jest.fn(),
  };

  let service: PaymentsService;

  beforeEach(() => {
    jest.clearAllMocks();
    transaction.order.updateMany.mockResolvedValue({ count: 1 });
    transaction.payment.updateMany.mockResolvedValue({ count: 1 });
    transaction.payment.findFirst.mockResolvedValue({
      id: 'payment-1',
      status: PaymentStatus.PAID,
      amount: 100,
      providerReference: 'mp-payment-1',
    });
    transaction.refund.findUnique.mockResolvedValue(null);
    transaction.refund.aggregate.mockResolvedValue({ _sum: { amount: null } });
    transaction.refund.create.mockResolvedValue({
      id: 'refund-reservation-1',
      amount: 20,
      status: 'reserved',
      metadata: { requestFingerprint: refundFingerprint(20, 'Solicitação do cliente', false) },
    });
    transaction.refund.updateMany.mockResolvedValue({ count: 1 });
    transaction.inventory.updateMany.mockResolvedValue({ count: 1 });
    transaction.inventory.findUnique.mockResolvedValue({
      id: 'inventory-1',
      reservedQty: 0,
      availableQty: 10,
    });
    service = new PaymentsService(
      prisma as never,
      mercadoPagoProvider as never,
      auditService as never,
      loyaltyService as never,
    );
  });

  it('claims a webhook event before processing and releases the claim after success', async () => {
    prisma.paymentWebhookEvent.upsert.mockResolvedValue({
      id: 'webhook-1',
      processedAt: null,
    });
    prisma.paymentWebhookEvent.updateMany.mockResolvedValue({ count: 1 });
    mercadoPagoProvider.getPayment.mockResolvedValue({
      id: 'mp-payment-1',
      status: 'pending',
      externalReference: 'order-1',
      raw: { id: 'mp-payment-1', status: 'pending' },
    });
    prisma.payment.findFirst.mockResolvedValue(null);

    const result = await service.handleMercadoPagoWebhook({
      body: { id: 'event-1', type: 'payment', data: { id: 'mp-payment-1' } },
      headers: { 'x-signature': 'valid', 'x-request-id': 'request-1' },
      query: {},
    });

    expect(result).toEqual({ received: true });
    expect(prisma.paymentWebhookEvent.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'webhook-1',
          processedAt: null,
          OR: expect.any(Array),
        }),
        data: { processingAt: expect.any(Date) },
      }),
    );
    expect(prisma.paymentWebhookEvent.update).toHaveBeenCalledWith({
      where: { id: 'webhook-1' },
      data: { processedAt: expect.any(Date), processingAt: null },
    });
  });

  it('does not process a webhook already claimed by another worker', async () => {
    prisma.paymentWebhookEvent.upsert.mockResolvedValue({
      id: 'webhook-2',
      processedAt: null,
    });
    prisma.paymentWebhookEvent.updateMany.mockResolvedValue({ count: 0 });
    prisma.paymentWebhookEvent.findUnique.mockResolvedValue({ processedAt: null });

    const result = await service.handleMercadoPagoWebhook({
      body: { id: 'event-2', type: 'payment', data: { id: 'mp-payment-2' } },
      headers: { 'x-signature': 'valid', 'x-request-id': 'request-2' },
      query: {},
    });

    expect(result).toEqual({ received: true, processing: true });
    expect(mercadoPagoProvider.getPayment).not.toHaveBeenCalled();
  });

  it('releases a webhook claim when provider processing fails', async () => {
    prisma.paymentWebhookEvent.upsert.mockResolvedValue({
      id: 'webhook-3',
      processedAt: null,
    });
    prisma.paymentWebhookEvent.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 1 });
    mercadoPagoProvider.getPayment.mockRejectedValue(new Error('provider unavailable'));

    await expect(service.handleMercadoPagoWebhook({
      body: { id: 'event-3', type: 'payment', data: { id: 'mp-payment-3' } },
      headers: { 'x-signature': 'valid', 'x-request-id': 'request-3' },
      query: {},
    })).rejects.toThrow('provider unavailable');

    expect(prisma.paymentWebhookEvent.updateMany).toHaveBeenLastCalledWith({
      where: { id: 'webhook-3', processedAt: null },
      data: { processingAt: null },
    });
  });

  it('uses a stable idempotency key when creating a refund', async () => {
    const payment = buildPaymentFixture();
    payment.status = PaymentStatus.PAID;
    payment.providerReference = 'mp-payment-1';
    payment.amount = 100;
    prisma.payment.findFirst.mockResolvedValue(payment);
    transaction.refund.findUnique.mockResolvedValue(null);
    prisma.payment.findFirstOrThrow.mockResolvedValue({ id: 'payment-1' });
    mercadoPagoProvider.refundPayment.mockResolvedValue({
      id: 'mp-refund-1',
      status: 'approved',
      amount: 20,
      raw: { id: 'mp-refund-1', status: 'approved' },
    });

    await service.refundPayment(
      { userId: 'owner-1', tenantId: 'tenant-1', role: 'OWNER' } as never,
      'payment-1',
      { amount: 20, reason: 'Solicitação do cliente', restockItems: false },
    );

    expect(mercadoPagoProvider.refundPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        providerReference: 'mp-payment-1',
        amount: 20,
        idempotencyKey: expect.stringMatching(/^[a-f0-9]{64}$/),
      }),
    );
    expect(transaction.$queryRaw).toHaveBeenCalled();
    expect(transaction.refund.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          idempotencyKey: expect.stringMatching(/^[a-f0-9]{64}$/),
          amount: 20,
          status: 'reserved',
        }),
      }),
    );
    expect(transaction.refund.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          idempotencyKey: expect.stringMatching(/^[a-f0-9]{64}$/),
          status: 'reserved',
        }),
        data: expect.objectContaining({
          status: 'approved',
          amount: 20,
          metadata: expect.objectContaining({
            requestFingerprint: expect.any(String),
            providerResponse: expect.any(Object),
          }),
        }),
      }),
    );
  });

  it('rejects a partial refund larger than the remaining refundable balance', async () => {
    const payment = buildPaymentFixture();
    payment.status = PaymentStatus.PARTIALLY_REFUNDED;
    payment.providerReference = 'mp-payment-1';
    prisma.payment.findFirst.mockResolvedValue(payment);
    transaction.refund.findUnique.mockResolvedValue(null);
    transaction.refund.aggregate.mockResolvedValue({ _sum: { amount: 80 } });

    await expect(service.refundPayment(
      { userId: 'owner-1', tenantId: 'tenant-1', role: 'OWNER' } as never,
      'payment-1',
      { amount: 30, reason: 'Novo pedido de estorno' },
    )).rejects.toThrow('saldo ainda disponível');

    expect(mercadoPagoProvider.refundPayment).not.toHaveBeenCalled();
  });

  it('rejects reuse of an explicit idempotency key with a different refund payload', async () => {
    const payment = buildPaymentFixture();
    payment.status = PaymentStatus.PAID;
    payment.providerReference = 'mp-payment-1';
    payment.amount = 100;
    prisma.payment.findFirst.mockResolvedValue(payment);
    transaction.refund.findUnique.mockResolvedValue({
      id: 'refund-existing',
      amount: 20,
      status: 'approved',
      metadata: { requestFingerprint: refundFingerprint(20, 'Solicitação do cliente', false) },
    });

    await expect(service.refundPayment(
      { userId: 'owner-1', tenantId: 'tenant-1', role: 'OWNER' } as never,
      'payment-1',
      {
        amount: 30,
        reason: 'Solicitação do cliente',
        restockItems: false,
        idempotencyKey: 'refund-request-123',
      },
    )).rejects.toThrow('Chave de idempotência já utilizada');

    expect(mercadoPagoProvider.refundPayment).not.toHaveBeenCalled();
    expect(transaction.refund.create).not.toHaveBeenCalled();
  });

  it('does not treat a previously rejected refund as a successful idempotent replay', async () => {
    const payment = buildPaymentFixture();
    payment.status = PaymentStatus.PAID;
    payment.providerReference = 'mp-payment-1';
    payment.amount = 100;
    prisma.payment.findFirst.mockResolvedValue(payment);
    transaction.refund.findUnique.mockResolvedValue({
      id: 'refund-rejected',
      amount: 20,
      status: 'rejected',
      metadata: { requestFingerprint: refundFingerprint(20, 'Solicitação do cliente', false) },
    });

    await expect(service.refundPayment(
      { userId: 'owner-1', tenantId: 'tenant-1', role: 'OWNER' } as never,
      'payment-1',
      {
        amount: 20,
        reason: 'Solicitação do cliente',
        restockItems: false,
        idempotencyKey: 'refund-request-rejected',
      },
    )).rejects.toThrow('O estorno anterior foi recusado');

    expect(mercadoPagoProvider.refundPayment).not.toHaveBeenCalled();
    expect(transaction.refund.create).not.toHaveBeenCalled();
  });

  it('does not mark a payment refunded before the provider approves it', async () => {
    const payment = buildPaymentFixture();
    payment.status = PaymentStatus.PAID;
    payment.providerReference = 'mp-payment-1';
    prisma.payment.findFirst.mockResolvedValue(payment);
    transaction.refund.findUnique.mockResolvedValue(null);
    prisma.payment.findFirstOrThrow.mockResolvedValue({ id: 'payment-1' });
    mercadoPagoProvider.refundPayment.mockResolvedValue({
      id: 'mp-refund-pending',
      status: 'in_process',
      amount: 20,
      raw: { id: 'mp-refund-pending', status: 'in_process' },
    });

    await service.refundPayment(
      { userId: 'owner-1', tenantId: 'tenant-1', role: 'OWNER' } as never,
      'payment-1',
      { amount: 20, reason: 'Solicitação do cliente', restockItems: false },
    );

    expect(transaction.refund.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'reserved' }) }));
    expect(transaction.refund.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'in_process' }) }));
    expect(transaction.payment.update).not.toHaveBeenCalled();
    expect(transaction.order.update).not.toHaveBeenCalled();
    expect(transaction.inventory.updateMany).not.toHaveBeenCalled();
  });

  it('retries a reserved refund with the same provider idempotency key', async () => {
    const payment = buildPaymentFixture();
    payment.status = PaymentStatus.PAID;
    payment.providerReference = 'mp-payment-1';
    payment.amount = 100;
    prisma.payment.findFirst.mockResolvedValue(payment);
    transaction.refund.findUnique.mockResolvedValue({
      id: 'refund-reservation-1',
      amount: 20,
      status: 'reserved',
      metadata: { requestFingerprint: refundFingerprint(20, 'Solicitação do cliente', false) },
    });
    mercadoPagoProvider.refundPayment.mockResolvedValue({
      id: 'mp-refund-retried',
      status: 'approved',
      amount: 20,
      raw: { id: 'mp-refund-retried', status: 'approved' },
    });
    prisma.payment.findFirstOrThrow.mockResolvedValue({ id: 'payment-1' });

    await service.refundPayment(
      { userId: 'owner-1', tenantId: 'tenant-1', role: 'OWNER' } as never,
      'payment-1',
      { amount: 20, reason: 'Solicitação do cliente' },
    );

    expect(transaction.refund.create).not.toHaveBeenCalled();
    expect(mercadoPagoProvider.refundPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        providerReference: 'mp-payment-1',
        amount: 20,
        idempotencyKey: expect.stringMatching(/^[a-f0-9]{64}$/),
      }),
    );
  });

  it('rejects restocking all order items for a partial refund', async () => {
    const payment = buildPaymentFixture();
    payment.status = PaymentStatus.PAID;
    payment.providerReference = 'mp-payment-1';
    prisma.payment.findFirst.mockResolvedValue(payment);

    await expect(service.refundPayment(
      { userId: 'owner-1', tenantId: 'tenant-1', role: 'OWNER' } as never,
      'payment-1',
      { amount: 20, reason: 'Solicitação do cliente', restockItems: true },
    )).rejects.toThrow(
      'A reposição integral do estoque só é permitida no primeiro estorno integral.',
    );

    expect(mercadoPagoProvider.refundPayment).not.toHaveBeenCalled();
    expect(transaction.refund.create).not.toHaveBeenCalled();
  });

  it('locks inventory before restocking a first full approved refund', async () => {
    const payment = buildPaymentFixture();
    payment.status = PaymentStatus.PAID;
    payment.providerReference = 'mp-payment-1';
    prisma.payment.findFirst.mockResolvedValue(payment);
    prisma.payment.findFirstOrThrow.mockResolvedValue({ id: 'payment-1' });
    transaction.$queryRaw.mockResolvedValue([
      { id: 'inventory-1', availableQty: 8 },
    ]);
    mercadoPagoProvider.refundPayment.mockResolvedValue({
      id: 'mp-refund-approved',
      status: 'approved',
      amount: 100,
      raw: { id: 'mp-refund-approved', status: 'approved' },
    });

    await service.refundPayment(
      { userId: 'owner-1', tenantId: 'tenant-1', role: 'OWNER' } as never,
      'payment-1',
      { amount: 100, reason: 'Devolução integral', restockItems: true },
    );

    expect(transaction.$queryRaw).toHaveBeenCalled();
    expect(transaction.inventory.update).toHaveBeenCalledWith({
      where: { id: 'inventory-1' },
      data: { availableQty: 10 },
    });
    expect(transaction.stockMovement.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        type: StockMovementType.RETURN,
        previousQty: 8,
        newQty: 10,
      }),
    }));
  });

  it('does not submit an identical refund request twice', async () => {
    const payment = buildPaymentFixture();
    payment.status = PaymentStatus.PAID;
    payment.providerReference = 'mp-payment-1';
    payment.amount = 100;
    prisma.payment.findFirst.mockResolvedValue(payment);
    transaction.refund.findUnique.mockResolvedValue({
      id: 'refund-existing',
      amount: 20,
      status: 'approved',
      metadata: { requestFingerprint: refundFingerprint(20, 'Solicitação do cliente', false) },
    });
    prisma.payment.findFirstOrThrow.mockResolvedValue({ id: 'payment-1' });

    await service.refundPayment(
      { userId: 'owner-1', tenantId: 'tenant-1', role: 'OWNER' } as never,
      'payment-1',
      { amount: 20, reason: 'Solicitação do cliente', restockItems: false },
    );

    expect(mercadoPagoProvider.refundPayment).not.toHaveBeenCalled();
    expect(transaction.refund.create).not.toHaveBeenCalled();
  });

  it('marks an approved Mercado Pago payment as paid and consumes reserved stock', async () => {
    prisma.payment.findFirst.mockResolvedValue(buildPaymentFixture());

    await service.applyProviderPaymentStatus({
      id: 'mp-payment-1',
      status: 'approved',
      externalReference: 'order-1',
      transactionAmount: 100,
      paymentMethod: PaymentMethod.PIX,
      raw: { id: 'mp-payment-1', status: 'approved' },
    });

    expect(transaction.order.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'order-1',
        tenantId: 'tenant-1',
        status: OrderStatus.PENDING_PAYMENT,
      },
      data: { status: OrderStatus.PAID, paidAt: expect.any(Date) },
    });
    expect(transaction.payment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'payment-1',
          tenantId: 'tenant-1',
          status: { in: [PaymentStatus.PENDING, PaymentStatus.AUTHORIZED] },
        },
        data: expect.objectContaining({
          status: PaymentStatus.PAID,
          providerReference: 'mp-payment-1',
        }),
      }),
    );
    expect(transaction.inventory.updateMany).toHaveBeenCalledWith({
      where: {
        productId: 'product-1',
        tenantId: 'tenant-1',
        reservedQty: { gte: 2 },
      },
      data: { reservedQty: { decrement: 2 } },
    });
    expect(transaction.stockMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: StockMovementType.OUT,
          quantity: 2,
          previousQty: 2,
          newQty: 0,
        }),
      }),
    );
    expect(loyaltyService.awardPaidOrder).toHaveBeenCalledWith('tenant-1', 'order-1');
  });

  it('does not locally cancel an order while its checkout preference can still be paid', async () => {
    const payment = {
      ...buildPaymentFixture(),
      metadata: { preferenceId: 'pref-1' },
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    };
    const order = { ...payment.order, payments: [payment] };
    prisma.order.findFirst.mockResolvedValue(order);

    await expect(service.cancelPendingOrder(
      { userId: 'client-1', tenantId: 'tenant-1', role: 'CLIENT' } as never,
      'order-1',
    )).rejects.toThrow('O checkout externo ainda pode ser pago.');

    expect(mercadoPagoProvider.cancelPayment).not.toHaveBeenCalled();
    expect(transaction.order.updateMany).not.toHaveBeenCalled();
    expect(transaction.inventory.updateMany).not.toHaveBeenCalled();
  });

  it('settles the order instead of cancelling it if provider cancellation races with approval', async () => {
    const payment = {
      ...buildPaymentFixture(),
      providerReference: 'mp-payment-1',
    };
    const pendingOrder = { ...payment.order, payments: [payment] };
    const paidOrder = { ...pendingOrder, status: OrderStatus.PAID };
    prisma.order.findFirst
      .mockResolvedValueOnce(pendingOrder)
      .mockResolvedValueOnce(paidOrder);
    prisma.payment.findFirst.mockResolvedValue(payment);
    mercadoPagoProvider.cancelPayment.mockResolvedValue({
      id: 'mp-payment-1',
      status: 'approved',
      externalReference: 'order-1',
      transactionAmount: 100,
      paymentMethod: PaymentMethod.PIX,
      raw: { id: 'mp-payment-1', status: 'approved' },
    });

    const result = await service.cancelPendingOrder(
      { userId: 'client-1', tenantId: 'tenant-1', role: 'CLIENT' } as never,
      'order-1',
    );

    expect(mercadoPagoProvider.cancelPayment).toHaveBeenCalledWith('mp-payment-1');
    expect(transaction.order.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'order-1',
        tenantId: 'tenant-1',
        status: OrderStatus.PENDING_PAYMENT,
      },
      data: { status: OrderStatus.PAID, paidAt: expect.any(Date) },
    });
    expect(result.status).toBe(OrderStatus.PAID);
  });

  it('rejects provider-approved payments whose amount differs from the stored payment', async () => {
    prisma.payment.findFirst.mockResolvedValue(buildPaymentFixture());

    await expect(service.applyProviderPaymentStatus({
      id: 'mp-payment-1',
      status: 'approved',
      externalReference: 'order-1',
      transactionAmount: 99,
      paymentMethod: PaymentMethod.PIX,
      raw: { id: 'mp-payment-1', status: 'approved', transaction_amount: 99 },
    })).rejects.toThrow(
      'Valor confirmado pelo provedor não corresponde ao pagamento registrado.',
    );

    expect(transaction.order.updateMany).not.toHaveBeenCalled();
    expect(transaction.payment.updateMany).not.toHaveBeenCalled();
    expect(transaction.inventory.updateMany).not.toHaveBeenCalled();
    expect(loyaltyService.awardPaidOrder).not.toHaveBeenCalled();
  });

  it('keeps an authorized payment pending capture without fulfilling the order', async () => {
    prisma.payment.findFirst.mockResolvedValue(buildPaymentFixture());
    const raw = { id: 'mp-payment-1', status: 'authorized', status_detail: 'pending_capture' };

    await service.applyProviderPaymentStatus({
      id: 'mp-payment-1',
      status: 'authorized',
      statusDetail: 'pending_capture',
      externalReference: 'order-1',
      transactionAmount: 100,
      paymentMethod: PaymentMethod.PIX,
      raw,
    });

    expect(transaction.payment.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'payment-1',
        tenantId: 'tenant-1',
        status: PaymentStatus.PENDING,
      },
      data: {
        status: PaymentStatus.AUTHORIZED,
        method: PaymentMethod.PIX,
        providerReference: 'mp-payment-1',
        metadata: raw,
      },
    });
    expect(transaction.order.updateMany).not.toHaveBeenCalled();
    expect(transaction.inventory.updateMany).not.toHaveBeenCalled();
    expect(loyaltyService.awardPaidOrder).not.toHaveBeenCalled();
  });

  it('cancels expired authorized provider payments and releases reserved stock', async () => {
    prisma.payment.findMany.mockResolvedValue([
      { ...buildPaymentFixture(), providerReference: 'mp-payment-1' },
    ]);
    prisma.payment.findFirst.mockResolvedValue(buildPaymentFixture());
    mercadoPagoProvider.getPayment.mockResolvedValue({
      id: 'mp-payment-1',
      status: 'authorized',
      externalReference: 'order-1',
      transactionAmount: 100,
      paymentMethod: PaymentMethod.PIX,
      raw: { id: 'mp-payment-1', status: 'authorized' },
    });
    mercadoPagoProvider.cancelPayment.mockResolvedValue({
      id: 'mp-payment-1',
      status: 'cancelled',
      externalReference: 'order-1',
      raw: { id: 'mp-payment-1', status: 'cancelled' },
    });

    await service.reconcileExpiredPendingPayments();

    expect(prisma.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: { in: [PaymentStatus.PENDING, PaymentStatus.AUTHORIZED] },
        }),
      }),
    );
    expect(mercadoPagoProvider.cancelPayment).toHaveBeenCalledWith('mp-payment-1');
    expect(transaction.order.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'order-1',
        tenantId: 'tenant-1',
        status: OrderStatus.PENDING_PAYMENT,
      },
      data: { status: OrderStatus.CANCELLED, cancelledAt: expect.any(Date) },
    });
    expect(transaction.inventory.updateMany).toHaveBeenCalledWith({
      where: {
        productId: 'product-1',
        tenantId: 'tenant-1',
        reservedQty: { gte: 2 },
      },
      data: {
        reservedQty: { decrement: 2 },
        availableQty: { increment: 2 },
      },
    });
  });

  it('does not consume stock or award loyalty when another event already settled the order', async () => {
    prisma.payment.findFirst.mockResolvedValue(buildPaymentFixture());
    transaction.order.updateMany.mockResolvedValue({ count: 0 });

    await service.applyProviderPaymentStatus({
      id: 'mp-payment-1',
      status: 'approved',
      externalReference: 'order-1',
      transactionAmount: 100,
      paymentMethod: PaymentMethod.PIX,
      raw: { id: 'mp-payment-1', status: 'approved' },
    });

    expect(transaction.payment.updateMany).not.toHaveBeenCalled();
    expect(transaction.inventory.updateMany).not.toHaveBeenCalled();
    expect(transaction.stockMovement.create).not.toHaveBeenCalled();
    expect(loyaltyService.awardPaidOrder).not.toHaveBeenCalled();
  });

  it('does not release stock twice when a cancellation event is repeated', async () => {
    prisma.payment.findFirst.mockResolvedValue(buildPaymentFixture());
    transaction.order.updateMany.mockResolvedValue({ count: 0 });

    await service.applyProviderPaymentStatus({
      id: 'mp-payment-1',
      status: 'rejected',
      externalReference: 'order-1',
      raw: { id: 'mp-payment-1', status: 'rejected' },
    });

    expect(transaction.payment.updateMany).not.toHaveBeenCalled();
    expect(transaction.inventory.updateMany).not.toHaveBeenCalled();
    expect(transaction.stockMovement.create).not.toHaveBeenCalled();
  });

  it('records provider reversals without releasing already-consumed stock', async () => {
    const payment = buildPaymentFixture();
    payment.status = PaymentStatus.PAID;
    payment.providerReference = 'mp-payment-1';
    payment.order.status = OrderStatus.PAID;
    prisma.payment.findFirst.mockResolvedValue(payment);

    await service.applyProviderPaymentStatus({
      id: 'mp-payment-1',
      status: 'refunded',
      externalReference: 'order-1',
      raw: { id: 'mp-payment-1', status: 'refunded' },
    });

    expect(transaction.order.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'order-1',
        tenantId: 'tenant-1',
        status: {
          in: [
            OrderStatus.PAID,
            OrderStatus.PREPARING,
            OrderStatus.READY_FOR_PICKUP,
            OrderStatus.SHIPPED,
            OrderStatus.DELIVERED,
          ],
        },
      },
      data: { status: OrderStatus.REFUNDED },
    });
    expect(transaction.refund.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          paymentId: 'payment-1',
          status: 'refunded',
        }),
      }),
    );
    expect(transaction.inventory.updateMany).not.toHaveBeenCalled();
    expect(transaction.stockMovement.create).not.toHaveBeenCalled();
  });

  it('cancels rejected payments and releases reserved stock', async () => {
    prisma.payment.findFirst.mockResolvedValue(buildPaymentFixture());

    await service.applyProviderPaymentStatus({
      id: 'mp-payment-1',
      status: 'rejected',
      statusDetail: 'cc_rejected_other_reason',
      externalReference: 'order-1',
      raw: { id: 'mp-payment-1', status: 'rejected' },
    });

    expect(transaction.order.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'order-1',
        tenantId: 'tenant-1',
        status: OrderStatus.PENDING_PAYMENT,
      },
      data: { status: OrderStatus.CANCELLED, cancelledAt: expect.any(Date) },
    });
    expect(transaction.payment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          orderId: 'order-1',
          tenantId: 'tenant-1',
          status: { in: [PaymentStatus.PENDING, PaymentStatus.AUTHORIZED] },
        },
        data: expect.objectContaining({
          status: PaymentStatus.CANCELLED,
          failureReason: 'cc_rejected_other_reason',
        }),
      }),
    );
    expect(transaction.inventory.updateMany).toHaveBeenCalledWith({
      where: {
        productId: 'product-1',
        tenantId: 'tenant-1',
        reservedQty: { gte: 2 },
      },
      data: {
        reservedQty: { decrement: 2 },
        availableQty: { increment: 2 },
      },
    });
    expect(transaction.stockMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: StockMovementType.RELEASE,
          quantity: 2,
          previousQty: 8,
          newQty: 10,
        }),
      }),
    );
  });
});

function buildPaymentFixture() {
  return {
    id: 'payment-1',
    tenantId: 'tenant-1',
    provider: 'mercado_pago',
    providerReference: null as string | null,
    method: PaymentMethod.PIX,
    status: PaymentStatus.PENDING as PaymentStatus,
    amount: 100,
    order: {
      id: 'order-1',
      tenantId: 'tenant-1',
      totalAmount: 100,
      status: OrderStatus.PENDING_PAYMENT as OrderStatus,
      payments: [],
      items: [
        {
          id: 'item-1',
          productId: 'product-1',
          quantity: 2,
          product: {
            id: 'product-1',
            trackInventory: true,
            inventory: {
              id: 'inventory-1',
              availableQty: 8,
              reservedQty: 2,
            },
          },
        },
      ],
    },
  };
}

function refundFingerprint(amount: number | null, reason: string, restockItems: boolean): string {
  return createHash('sha256')
    .update(JSON.stringify({
      paymentId: 'payment-1',
      amount: amount == null ? null : amount.toFixed(2),
      reason,
      restockItems,
    }))
    .digest('hex');
}
