import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppointmentsRepository } from './appointments.repository';

describe('AppointmentsRepository tenant isolation', () => {
  const transaction = {
    appointment: { findMany: jest.fn() },
    timeOff: {
      findMany: jest.fn(),
      update: jest.fn(),
    },
  };
  const prisma = {
    withTenant: jest.fn((_tenantId: string, operation: (client: typeof transaction) => unknown) =>
      operation(transaction),
    ),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('reads bookings and time off sequentially in one tenant transaction', async () => {
    const start = new Date('2026-12-21T03:00:00Z');
    const end = new Date('2026-12-22T02:59:59.999Z');
    const events: string[] = [];
    transaction.appointment.findMany.mockImplementation(async () => {
      await Promise.resolve();
      events.push('bookings read');
      return [{ id: 'booking' }];
    });
    transaction.timeOff.findMany.mockImplementation(async () => {
      events.push('time off read');
      return [{ id: 'block' }];
    });
    const repository = new AppointmentsRepository(prisma as never);

    await expect(repository.findAvailabilityWindows('pro', start, end, 'tenant-A'))
      .resolves.toEqual({ appointments: [{ id: 'booking' }], timeOffs: [{ id: 'block' }] });
    expect(prisma.withTenant).toHaveBeenCalledTimes(1);
    expect(prisma.withTenant).toHaveBeenCalledWith('tenant-A', expect.any(Function));
    expect(events).toEqual(['bookings read', 'time off read']);
    expect(transaction.appointment.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ tenantId: 'tenant-A', professionalId: 'pro', deletedAt: null }),
    }));
    expect(transaction.timeOff.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        tenantId: 'tenant-A',
        OR: [{ professionalId: 'pro' }, { professionalId: null }],
        deletedAt: null,
      }),
    }));
  });

  it('does not delete a time-off record owned by another tenant', async () => {
    transaction.timeOff.update.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('not found', { code: 'P2025', clientVersion: 'test' }),
    );
    const repository = new AppointmentsRepository(prisma as never);

    await expect(repository.removeTimeOff('timeoff-other-tenant', 'tenant-1'))
      .rejects.toBeInstanceOf(NotFoundException);

    expect(transaction.timeOff.update).toHaveBeenCalledWith({
      where: { id: 'timeoff-other-tenant', tenantId: 'tenant-1', deletedAt: null },
      data: { deletedAt: expect.any(Date) },
    });
  });

  it('deletes a time-off record only after tenant ownership is confirmed', async () => {
    transaction.timeOff.update.mockResolvedValue({ id: 'timeoff-1' });
    const repository = new AppointmentsRepository(prisma as never);

    await repository.removeTimeOff('timeoff-1', 'tenant-1');

    expect(transaction.timeOff.update).toHaveBeenCalledWith({
      where: { id: 'timeoff-1', tenantId: 'tenant-1', deletedAt: null },
      data: { deletedAt: expect.any(Date) },
    });
  });
});
