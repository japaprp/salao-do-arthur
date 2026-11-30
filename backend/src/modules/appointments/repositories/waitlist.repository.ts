import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';

const waitlistInclude = {
  client: { include: { user: true } },
  service: true,
} as const;

@Injectable()
export class WaitlistRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(tenantId: string, data: Prisma.WaitlistUncheckedCreateInput) {
    return this.prisma.withTenant(tenantId, transaction =>
      transaction.waitlist.create({
        data,
        include: waitlistInclude,
      }),
    );
  }

  async findByTenant(tenantId: string) {
    return this.prisma.withTenant(tenantId, transaction =>
      transaction.waitlist.findMany({
        where: {
          tenantId,
          deletedAt: null,
          status: { in: ['WAITING', 'OFFERED'] },
        },
        include: waitlistInclude,
        orderBy: { createdAt: 'asc' },
      }),
    );
  }

  async findCandidates(tenantId: string, date: Date, serviceId?: string) {
    const dayStart = new Date(date);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);

    return this.prisma.withTenant(tenantId, transaction =>
      transaction.waitlist.findMany({
        where: {
          tenantId,
          status: 'WAITING',
          deletedAt: null,
          ...(serviceId ? { serviceId } : {}),
          OR: [
            { preferredDate: null },
            { preferredDate: { gte: dayStart, lt: dayEnd } },
          ],
        },
        include: waitlistInclude,
        orderBy: { createdAt: 'asc' },
        take: 10,
      }),
    );
  }

  async findByIdAndTenant(id: string, tenantId: string) {
    return this.prisma.withTenant(tenantId, transaction =>
      transaction.waitlist.findFirst({
        where: { id, tenantId, deletedAt: null },
        include: waitlistInclude,
      }),
    );
  }

  async cancel(id: string, tenantId: string) {
    return this.prisma.withTenant(tenantId, async transaction => {
      await transaction.waitlist.findFirstOrThrow({
        where: { id, tenantId, deletedAt: null },
        select: { id: true },
      });

      return transaction.waitlist.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          deletedAt: new Date(),
        },
        include: waitlistInclude,
      });
    });
  }

  async markConverted(id: string, tenantId: string, appointmentId: string) {
    return this.prisma.withTenant(tenantId, async transaction => {
      await transaction.waitlist.findFirstOrThrow({
        where: { id, tenantId, deletedAt: null },
        select: { id: true },
      });

      return transaction.waitlist.update({
        where: { id },
        data: {
          status: 'CONVERTED',
          convertedAppointmentId: appointmentId,
          respondedAt: new Date(),
        },
        include: waitlistInclude,
      });
    });
  }
}
