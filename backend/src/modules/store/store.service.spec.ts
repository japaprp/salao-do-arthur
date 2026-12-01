/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import { BadRequestException } from '@nestjs/common';
import { DeliveryMethod, PaymentMethod, StockMovementType } from '@prisma/client';
import { StoreService } from './store.service';

describe('StoreService', () => {
  const transaction = {
    $queryRaw: jest.fn(),
    product: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
    cart: {
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      findFirstOrThrow: jest.fn(),
    },
    cartItem: {
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    order: {
      create: jest.fn(),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
      findMany: jest.fn(),
    },
    payment: {
      updateMany: jest.fn(),
    },
    inventory: {
      update: jest.fn(),
    },
    stockMovement: {
      create: jest.fn(),
    },
    productFavorite: {
      upsert: jest.fn(),
      findMany: jest.fn(),
    },
  };

  const prisma = {
    withTenant: jest.fn((_tenantId: string, operation: (client: typeof transaction) => unknown) =>
      operation(transaction),
    ),
    payment: {
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    cart: {
      update: jest.fn(),
    },
    productFavorite: {
      updateMany: jest.fn(),
    },
  };

  const clientsService = {
    findByUserIdAndTenant: jest.fn(),
  };

  const settingsService = {
    getByTenantId: jest.fn(),
  };

  const providerConfig: Record<string, string> = {
    MERCADO_PAGO_CHECKOUT_READY: 'true',
    MERCADO_PAGO_ACCESS_TOKEN: 'sandbox-access-token',
    MERCADO_PAGO_WEBHOOK_SECRET: 'sandbox-webhook-secret',
    MERCADO_PAGO_WEBHOOK_URL: 'https://api.example.test/api/payments/webhooks/mercado-pago',
  };

  const configService = {
    get: jest.fn((key: string) => providerConfig[key]),
  };

  const mercadoPagoProvider = {
    createPreference: jest.fn(),
  };

  const user = {
    userId: 'user-1',
    email: 'cliente@barbearia.test',
    role: 'CLIENT',
    tenantId: 'tenant-1',
  };

  let service: StoreService;

  beforeEach(() => {
    jest.clearAllMocks();
    clientsService.findByUserIdAndTenant.mockResolvedValue({
      id: 'client-1',
      userId: 'user-1',
    });
    prisma.payment.update.mockResolvedValue({ id: 'payment-1' });
    prisma.cart.update.mockResolvedValue({ id: 'cart-1' });
    transaction.cart.updateMany.mockResolvedValue({ count: 1 });
    transaction.$queryRaw.mockResolvedValue([{ id: 'inventory-1', availableQty: 10, reservedQty: 0 }]);
    transaction.order.updateMany.mockResolvedValue({ count: 1 });
    transaction.payment.updateMany.mockResolvedValue({ count: 1 });
    settingsService.getByTenantId.mockResolvedValue({ enableCheckout: true });
    mercadoPagoProvider.createPreference.mockResolvedValue({
      preferenceId: 'preference-1',
      checkoutUrl: 'https://www.mercadopago.com.br/checkout/v1/redirect',
    });
    service = new StoreService(
      prisma as never,
      clientsService as never,
      mercadoPagoProvider as never,
      settingsService as never,
      configService as never,
    );
  });

  it('rejects checkout when tenant settings keep online checkout disabled', async () => {
    settingsService.getByTenantId.mockResolvedValue({ enableCheckout: false });

    await expect(service.checkout(user as never, {})).rejects.toBeInstanceOf(BadRequestException);

    expect(transaction.cart.findFirst).not.toHaveBeenCalled();
    expect(transaction.order.create).not.toHaveBeenCalled();
    expect(mercadoPagoProvider.createPreference).not.toHaveBeenCalled();
  });

  it('rejects checkout when the server has not released Mercado Pago', async () => {
    providerConfig.MERCADO_PAGO_CHECKOUT_READY = 'false';

    await expect(service.checkout(user as never, {})).rejects.toBeInstanceOf(BadRequestException);

    expect(transaction.cart.findFirst).not.toHaveBeenCalled();
    expect(transaction.order.create).not.toHaveBeenCalled();
    expect(mercadoPagoProvider.createPreference).not.toHaveBeenCalled();
    providerConfig.MERCADO_PAGO_CHECKOUT_READY = 'true';
  });

  it('rejects checkout when Mercado Pago credentials or webhook URL are incomplete', async () => {
    providerConfig.MERCADO_PAGO_WEBHOOK_URL = 'http://insecure.example.test/webhook';

    await expect(service.checkout(user as never, {})).rejects.toBeInstanceOf(BadRequestException);

    expect(transaction.cart.findFirst).not.toHaveBeenCalled();
    expect(mercadoPagoProvider.createPreference).not.toHaveBeenCalled();
    providerConfig.MERCADO_PAGO_WEBHOOK_URL = 'https://api.example.test/api/payments/webhooks/mercado-pago';
  });

  it('rejects a second checkout when another request already claimed the cart', async () => {
    transaction.cart.findFirst.mockResolvedValue({
      id: 'cart-1',
      items: [{ id: 'item-1' }],
    });
    transaction.cart.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.checkout(user as never, {})).rejects.toBeInstanceOf(BadRequestException);

    expect(transaction.order.create).not.toHaveBeenCalled();
    expect(mercadoPagoProvider.createPreference).not.toHaveBeenCalled();
  });

  it('rejects checkout when the cart is empty', async () => {
    transaction.cart.findFirst.mockResolvedValue({
      id: 'cart-1',
      items: [],
    });

    await expect(service.checkout(user as never, {})).rejects.toBeInstanceOf(BadRequestException);
  });

  it('cancels the pending order and releases the reservation when Mercado Pago preference creation fails', async () => {
    transaction.cart.findFirst
      .mockResolvedValueOnce({
        id: 'cart-1',
        items: [
          {
            id: 'item-1',
            productId: 'product-1',
            quantity: 1,
            unitPrice: 50,
            discountAmount: 0,
            totalAmount: 50,
            product: {
              id: 'product-1',
              name: 'Pomada modeladora',
              sku: 'POM-001',
              price: 50,
              trackInventory: false,
              inventory: null,
            },
          },
        ],
      })
      .mockResolvedValueOnce(null);
    transaction.order.create.mockResolvedValue({
      id: 'order-1',
      number: 'LOJA-TESTE',
      items: [],
      payments: [{ id: 'payment-1' }],
    });
    transaction.order.findFirst.mockResolvedValue({
      id: 'order-1',
      items: [],
      payments: [],
    });
    mercadoPagoProvider.createPreference.mockRejectedValue(new Error('Mercado Pago indisponível'));

    await expect(service.checkout(user as never, {
      deliveryMethod: DeliveryMethod.PICKUP,
      paymentMethod: PaymentMethod.PIX,
    })).rejects.toThrow('Mercado Pago indisponível');

    expect(transaction.order.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: 'order-1', status: 'PENDING_PAYMENT' }),
    }));
    expect(transaction.payment.updateMany).toHaveBeenCalled();
    expect(transaction.cart.updateMany).toHaveBeenNthCalledWith(2, {
      where: {
        id: 'cart-1',
        tenantId: 'tenant-1',
        userId: 'user-1',
        active: false,
        checkedOutAt: null,
        deletedAt: null,
      },
      data: { active: true },
    });
    expect(prisma.cart.update).not.toHaveBeenCalled();
  });

  it('rejects checkout when the locked inventory row has less stock than the cart snapshot', async () => {
    transaction.cart.findFirst.mockResolvedValue({
      id: 'cart-1',
      items: [
        {
          id: 'item-1',
          productId: 'product-1',
          quantity: 2,
          unitPrice: 50,
          discountAmount: 0,
          totalAmount: 100,
          product: {
            id: 'product-1',
            name: 'Pomada modeladora',
            sku: 'POM-001',
            price: 50,
            trackInventory: true,
            inventory: {
              id: 'inventory-1',
              availableQty: 10,
              reservedQty: 0,
            },
          },
        },
      ],
    });
    transaction.$queryRaw.mockResolvedValue([
      { id: 'inventory-1', availableQty: 1, reservedQty: 0 },
    ]);

    await expect(service.checkout(user as never, {
      deliveryMethod: DeliveryMethod.PICKUP,
      paymentMethod: PaymentMethod.PIX,
    })).rejects.toBeInstanceOf(BadRequestException);

    // The order create is inside the Prisma transaction and is rolled back on this rejection.
    expect(transaction.inventory.update).not.toHaveBeenCalled();
    expect(mercadoPagoProvider.createPreference).not.toHaveBeenCalled();
  });

  it('creates an order, reserves stock and creates Mercado Pago preference during checkout', async () => {
    transaction.cart.findFirst.mockResolvedValue({
      id: 'cart-1',
      items: [
        {
          id: 'item-1',
          productId: 'product-1',
          quantity: 2,
          unitPrice: 50,
          discountAmount: 0,
          totalAmount: 100,
          product: {
            id: 'product-1',
            name: 'Pomada modeladora',
            sku: 'POM-001',
            price: 50,
            trackInventory: true,
            inventory: {
              id: 'inventory-1',
              availableQty: 10,
              reservedQty: 0,
            },
          },
        },
      ],
    });
    transaction.order.create.mockResolvedValue({
      id: 'order-1',
      number: 'LOJA-TESTE',
      items: [],
      payments: [{ id: 'payment-1' }],
    });

    const result = await service.checkout(user as never, {
      deliveryMethod: DeliveryMethod.PICKUP,
      paymentMethod: PaymentMethod.PIX,
    });

    expect(transaction.cart.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'cart-1',
        tenantId: 'tenant-1',
        userId: 'user-1',
        active: true,
        checkedOutAt: null,
        deletedAt: null,
      },
      data: { active: false },
    });
    expect(transaction.order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId: 'tenant-1',
          userId: 'user-1',
          clientId: 'client-1',
          subtotalAmount: 100,
          totalAmount: 100,
          payments: expect.objectContaining({
            create: expect.objectContaining({
              method: PaymentMethod.PIX,
              amount: 100,
              provider: 'mercado_pago',
            }),
          }),
        }),
      }),
    );
    expect(transaction.$queryRaw).toHaveBeenCalled();
    expect(transaction.inventory.update).toHaveBeenCalledWith({
      where: { id: 'inventory-1' },
      data: { availableQty: 8, reservedQty: 2 },
    });
    expect(transaction.stockMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: StockMovementType.RESERVE,
          quantity: 2,
          previousQty: 10,
          newQty: 8,
        }),
      }),
    );
    expect(mercadoPagoProvider.createPreference).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 'order-1',
        orderNumber: 'LOJA-TESTE',
      }),
    );
    expect(prisma.cart.update).toHaveBeenCalledWith({
      where: { id: 'cart-1', tenantId: 'tenant-1' },
      data: { active: false, checkedOutAt: expect.any(Date) },
    });
    expect(result).toEqual(
      expect.objectContaining({
        order: expect.objectContaining({ id: 'order-1' }),
        checkout: expect.objectContaining({ preferenceId: 'preference-1' }),
      }),
    );
  });
});
