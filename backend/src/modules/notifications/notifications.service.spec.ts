/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import { ConflictException } from '@nestjs/common';
import { NotificationsService } from './notifications.service';

describe('NotificationsService tenant isolation', () => {
  const transaction = {
    deviceToken: {
      findUnique: jest.fn<Promise<{ id: string; tenantId: string } | null>, [unknown]>(),
      upsert: jest.fn<Promise<{ id: string }>, [unknown]>(),
    },
  };

  const prisma = {
    withTenant: jest.fn((_tenantId: string, operation: (client: typeof transaction) => unknown) =>
      operation(transaction),
    ),
  };

  const configService = {
    get: jest.fn(),
  };

  const user = {
    userId: 'user-1',
    email: 'cliente@barbearia.test',
    role: 'CLIENT',
    tenantId: 'tenant-1',
  };

  let service: NotificationsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new NotificationsService(prisma as never, configService as never);
  });

  it('does not reassign a device token that belongs to another tenant', async () => {
    transaction.deviceToken.findUnique.mockResolvedValue({
      id: 'token-1',
      tenantId: 'tenant-2',
    });

    await expect(
      service.registerDeviceToken(user as never, {
        token: 'fcm-token-1',
        platform: 'ANDROID',
      } as never),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(transaction.deviceToken.upsert).not.toHaveBeenCalled();
  });

  it('registers a device token only inside the authenticated tenant', async () => {
    transaction.deviceToken.findUnique.mockResolvedValue(null);
    transaction.deviceToken.upsert.mockResolvedValue({ id: 'token-1' });

    await service.registerDeviceToken(user as never, {
      token: 'fcm-token-1',
      platform: 'ANDROID',
    } as never);

    expect(prisma.withTenant).toHaveBeenCalledWith('tenant-1', expect.any(Function));
    expect(transaction.deviceToken.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ tenantId: 'tenant-1', userId: 'user-1' }),
        update: expect.objectContaining({ tenantId: 'tenant-1', userId: 'user-1' }),
      }),
    );
  });

  it('allows the same device to move between users of the same tenant', async () => {
    transaction.deviceToken.findUnique.mockResolvedValue({
      id: 'token-1',
      tenantId: 'tenant-1',
    });
    transaction.deviceToken.upsert.mockResolvedValue({ id: 'token-1' });

    await service.registerDeviceToken(user as never, {
      token: 'fcm-token-1',
      platform: 'ANDROID',
    } as never);

    expect(transaction.deviceToken.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ tenantId: 'tenant-1', userId: 'user-1' }),
      }),
    );
  });
});
