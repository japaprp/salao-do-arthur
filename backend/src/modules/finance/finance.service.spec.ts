import { FinanceService } from './finance.service';

type AggregateResult = {
  _sum: { totalAmount?: number | null; amount?: number | null };
  _count?: { id: number };
};

describe('FinanceService', () => {
  const transaction = {
    appointment: {
      findFirst: jest.fn(),
      aggregate: jest.fn<Promise<AggregateResult>, []>().mockResolvedValue({
        _sum: { totalAmount: 100 },
        _count: { id: 1 },
      }),
    },
    order: {
      aggregate: jest.fn().mockResolvedValue({
        _sum: { totalAmount: 0 },
        _count: { id: 0 },
      }),
    },
    refund: {
      aggregate: jest.fn().mockResolvedValue({ _sum: { amount: 0 } }),
    },
    transaction: {
      aggregate: jest.fn<Promise<AggregateResult>, []>()
        .mockResolvedValueOnce({ _sum: { amount: 50 } })
        .mockResolvedValueOnce({ _sum: { amount: 0 }, _count: { id: 0 } }),
      findMany: jest.fn().mockResolvedValue([]),
      createMany: jest.fn(),
    },
    commission: {
      createMany: jest.fn(),
      aggregate: jest.fn().mockResolvedValue({
        _sum: { amount: 0 },
        _count: { id: 0 },
      }),
    },
  };

  const prisma = {
    withTenant: jest.fn((_tenantId: string, operation: (client: typeof transaction) => unknown) =>
      operation(transaction),
    ),
  };
  const auditService = { record: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    transaction.appointment.aggregate.mockResolvedValue({
      _sum: { totalAmount: 100 },
      _count: { id: 1 },
    });
    transaction.order.aggregate.mockResolvedValue({
      _sum: { totalAmount: 0 },
      _count: { id: 0 },
    });
    transaction.refund.aggregate.mockResolvedValue({ _sum: { amount: 0 } });
    transaction.transaction.aggregate
      .mockResolvedValueOnce({ _sum: { amount: 50 } })
      .mockResolvedValueOnce({ _sum: { amount: 0 }, _count: { id: 0 } });
    transaction.commission.aggregate.mockResolvedValue({
      _sum: { amount: 0 },
      _count: { id: 0 },
    });
    transaction.transaction.findMany.mockResolvedValue([]);
  });

  it('writes appointment revenue and commission with duplicate-safe inserts', async () => {
    transaction.appointment.findFirst.mockResolvedValue({
      id: 'appointment-1',
      tenantId: 'tenant-1',
      totalAmount: 100,
      finishedAt: new Date('2026-11-27T12:00:00.000Z'),
      professional: { commissionPercent: 40 },
    });
    transaction.commission.createMany.mockResolvedValue({ count: 1 });
    transaction.transaction.createMany.mockResolvedValue({ count: 1 });
    const service = new FinanceService(prisma as never, auditService as never);

    await service.recordAppointmentCompletion('tenant-1', 'appointment-1');

    expect(transaction.commission.createMany).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true }),
    );
    expect(transaction.transaction.createMany).toHaveBeenCalledWith(
      expect.objectContaining({ skipDuplicates: true }),
    );
  });

  it('subtracts approved refunds from gross revenue and net profit', async () => {
    transaction.appointment.aggregate.mockResolvedValue({
      _sum: { totalAmount: 100 },
      _count: { id: 1 },
    });
    transaction.order.aggregate.mockResolvedValue({
      _sum: { totalAmount: 200 },
      _count: { id: 2 },
    });
    transaction.refund.aggregate.mockResolvedValue({ _sum: { amount: 40 } });
    transaction.transaction.aggregate.mockReset()
      .mockResolvedValueOnce({ _sum: { amount: 50 } })
      .mockResolvedValueOnce({ _sum: { amount: 10 }, _count: { id: 1 } });

    const service = new FinanceService(prisma as never, auditService as never);
    const result = await service.getOverview('tenant-1', 'monthly');

    expect(result.summary.revenue).toBe(350);
    expect(result.summary.refunds).toBe(40);
    expect(result.summary.netRevenue).toBe(310);
    expect(result.summary.netProfit).toBe(300);
    const refundAggregateCall = transaction.refund.aggregate.mock.calls[0]?.[0] as unknown as {
      where: {
        status: string;
        updatedAt: { gte: Date; lt: Date };
      };
    };
    expect(refundAggregateCall.where.status).toBe('approved');
    expect(refundAggregateCall.where.updatedAt.gte).toBeInstanceOf(Date);
    expect(refundAggregateCall.where.updatedAt.lt).toBeInstanceOf(Date);
  });

  it('excludes appointment-linked income from the manual income total', async () => {
    const service = new FinanceService(prisma as never, auditService as never);

    const result = await service.getOverview('tenant-1', 'monthly');

    const aggregateCalls = transaction.transaction.aggregate.mock.calls as unknown as Array<[
      { where: Record<string, unknown> },
    ]>;
    const manualIncomeWhere = aggregateCalls[0][0].where;
    expect(manualIncomeWhere).toMatchObject({
      tenantId: 'tenant-1',
      appointmentId: null,
      type: 'INCOME',
      status: 'CONFIRMED',
      deletedAt: null,
    });
    const recordedAt = manualIncomeWhere.recordedAt as { gte: Date; lt: Date };
    expect(recordedAt.gte).toBeInstanceOf(Date);
    expect(recordedAt.lt).toBeInstanceOf(Date);
    expect(result.summary.revenue).toBe(150);
    expect(result.summary.refunds).toBe(0);
    expect(result.summary.netRevenue).toBe(150);
    expect(result.summary.netProfit).toBe(150);
  });
});
