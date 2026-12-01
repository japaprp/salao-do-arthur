import { UserRole } from '@prisma/client';
import { PrismaService } from './prisma.service';

type QueryArgs = Record<string, unknown>;
type QueryHook = (input: {
  model: string;
  operation: string;
  args: QueryArgs;
  query: (args: QueryArgs) => Promise<unknown>;
}) => Promise<unknown>;

function createServiceHarness() {
  const service = Object.create(PrismaService.prototype) as PrismaService;
  let hook: QueryHook;
  const runQuery = (model: string, operation: string) =>
    jest.fn((args: QueryArgs) =>
      hook({
        model,
        operation,
        args,
        query: async scopedArgs => scopedArgs,
      }),
    );

  const fakeTransaction = {
    user: {
      findMany: runQuery('User', 'findMany'),
      create: runQuery('User', 'create'),
    },
    order: {
      create: runQuery('Order', 'create'),
    },
    inventory: {
      updateMany: runQuery('Inventory', 'updateMany'),
    },
    loyaltyWallet: {
      upsert: runQuery('LoyaltyWallet', 'upsert'),
    },
  };
  const extendedClient = {
    $transaction: jest.fn(async (callback: (transaction: unknown) => Promise<unknown>) =>
      callback(fakeTransaction),
    ),
  };

  Object.defineProperty(service, '$extends', {
    configurable: true,
    value: jest.fn((configuration: unknown) => {
      const config = configuration as {
        query: { $allModels: { $allOperations: QueryHook } };
      };
      hook = config.query.$allModels.$allOperations;
      return extendedClient;
    }),
  });

  return { service, fakeTransaction, extendedClient };
}

describe('PrismaService.withTenant', () => {
  it('automatically scopes reads to the active tenant', async () => {
    const { service, fakeTransaction } = createServiceHarness();

    const result = await service.withTenant('tenant-1', client =>
      client.user.findMany({ where: { isActive: true } }) as unknown as Promise<unknown>,
    );

    expect(result).toEqual({ where: { isActive: true, tenantId: 'tenant-1' } });
    expect(fakeTransaction.user.findMany).toHaveBeenCalled();
  });

  it('rejects attempts to query another tenant', async () => {
    const { service, fakeTransaction } = createServiceHarness();

    await expect(service.withTenant('tenant-1', client =>
      client.user.findMany({ where: { tenantId: 'tenant-2' } }) as unknown as Promise<unknown>,
    )).rejects.toThrow('Tenant context mismatch');

    expect(fakeTransaction.user.findMany).toHaveBeenCalled();
  });

  it('injects the tenant into create operations', async () => {
    const { service, fakeTransaction } = createServiceHarness();

    const result = await service.withTenant('tenant-1', client =>
      client.user.create({ data: { email: 'client@example.test', name: 'Cliente', passwordHash: 'hash', role: UserRole.CLIENT, preferences: { tenantId: 'json-value', theme: 'dark' }, createdAt: new Date('2026-11-27T12:00:00.000Z') } as never }) as unknown as Promise<unknown>,
    );

    expect(result).toEqual({
      data: { email: 'client@example.test', name: 'Cliente', passwordHash: 'hash', role: UserRole.CLIENT, preferences: { tenantId: 'json-value', theme: 'dark' }, createdAt: new Date('2026-11-27T12:00:00.000Z'), tenantId: 'tenant-1' },
    });
    expect(fakeTransaction.user.create).toHaveBeenCalled();
  });

  it('preserves nested relation envelopes and validates explicit child tenant IDs', async () => {
    const { service, fakeTransaction } = createServiceHarness();
    const data = {
      number: 'ORDER-1',
      items: {
        create: [{ tenantId: 'tenant-1', productName: 'Produto', quantity: 1 }],
      },
      payments: {
        create: { tenantId: 'tenant-1', amount: 100 },
      },
    };

    const result = await service.withTenant('tenant-1', client =>
      client.order.create({ data } as never) as unknown as Promise<unknown>,
    );

    expect(result).toEqual({
      data: { ...data, tenantId: 'tenant-1' },
    });
    expect(fakeTransaction.order.create).toHaveBeenCalled();
  });

  it('preserves Prisma atomic increment and decrement operators in updateMany', async () => {
    const { service, fakeTransaction } = createServiceHarness();
    const data = {
      reservedQty: { decrement: 2 },
      availableQty: { increment: 2 },
    };

    const result = await service.withTenant('tenant-1', client =>
      client.inventory.updateMany({
        where: { productId: 'product-1', reservedQty: { gte: 2 } },
        data,
      } as never) as unknown as Promise<unknown>,
    );

    expect(result).toEqual({
      where: { productId: 'product-1', reservedQty: { gte: 2 }, tenantId: 'tenant-1' },
      data: { ...data, tenantId: 'tenant-1' },
    });
    expect(fakeTransaction.inventory.updateMany).toHaveBeenCalled();
  });

  it('scopes both upsert write branches without modifying scalar operators', async () => {
    const { service, fakeTransaction } = createServiceHarness();
    const result = await service.withTenant('tenant-1', client =>
      client.loyaltyWallet.upsert({
        where: { tenantId: 'tenant-1', clientId: 'client-1' },
        create: { tenantId: 'tenant-1', clientId: 'client-1' },
        update: { pointsBalance: { increment: 10 } },
      } as never) as unknown as Promise<unknown>,
    );

    expect(result).toEqual({
      where: { tenantId: 'tenant-1', clientId: 'client-1' },
      create: { tenantId: 'tenant-1', clientId: 'client-1' },
      update: { pointsBalance: { increment: 10 }, tenantId: 'tenant-1' },
    });
    expect(fakeTransaction.loyaltyWallet.upsert).toHaveBeenCalled();
  });

  it('rejects a nested write that explicitly targets another tenant', async () => {
    const { service, fakeTransaction } = createServiceHarness();

    await expect(service.withTenant('tenant-1', client =>
      client.order.create({
        data: {
          items: { create: [{ tenantId: 'tenant-2', productName: 'Produto' }] },
        },
      } as never) as unknown as Promise<unknown>,
    )).rejects.toThrow('Tenant context mismatch in write operation.');

    expect(fakeTransaction.order.create).not.toHaveBeenCalled();
  });

  it('rejects transactions without a tenant context', async () => {
    const { service, extendedClient } = createServiceHarness();

    await expect(service.withTenant(' ', async () => undefined)).rejects.toThrow(
      'Tenant context is required',
    );
    expect(extendedClient.$transaction).not.toHaveBeenCalled();
  });
});
