import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService, TenantPrismaClient } from '../../../prisma/prisma.service';
import { Appointment, AppointmentBookingHold, AppointmentStatus, PaymentMethod, PaymentStatus, Prisma, TimeOff, TimeOffStatus } from '@prisma/client';
import { decideBookingFee, VerifiedBookingFeePayment } from '../booking-fee.policy';
import { CreateAppointmentInput } from '../dto/create-appointment.dto';

type CreateAppointmentPayload = CreateAppointmentInput & {
  price: number;
  totalAmount: number;
};

type UpdateAppointmentPayload = Partial<{
  clientId: string;
  professionalId: string;
  serviceId: string;
  status: AppointmentStatus;
  scheduledAt: Date;
  durationMinutes: number;
  price: number;
  discount: number;
  totalAmount: number;
  notes: string;
  checkinAt: Date;
  startedAt: Date;
  finishedAt: Date;
}>;

type CreateTimeOffPayload = {
  tenantId: string;
  professionalId?: string;
  title: string;
  reason?: string;
  startAt: Date;
  endAt: Date;
};

const appointmentInclude = {
  client: { include: { user: true } },
  professional: { include: { user: true } },
  service: true,
} as const;

@Injectable()
export class AppointmentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(createAppointmentDto: CreateAppointmentPayload): Promise<Appointment> {
    return this.prisma.withTenant(createAppointmentDto.tenantId, async transaction => {
      await this.assertScheduleAvailable(transaction, createAppointmentDto);
      return transaction.appointment.create({
        data: {
          tenantId: createAppointmentDto.tenantId,
          clientId: createAppointmentDto.clientId,
          professionalId: createAppointmentDto.professionalId,
          serviceId: createAppointmentDto.serviceId,
          status: createAppointmentDto.status ?? AppointmentStatus.SCHEDULED,
          scheduledAt: createAppointmentDto.scheduledAt,
          durationMinutes: createAppointmentDto.durationMinutes,
          price: createAppointmentDto.price,
          discount: createAppointmentDto.discount ?? 0,
          totalAmount: createAppointmentDto.totalAmount,
          notes: createAppointmentDto.notes,
        },
        include: appointmentInclude,
      });
    });
  }

  async findAllByTenant(tenantId: string): Promise<Appointment[]> {
    return this.prisma.withTenant(tenantId, transaction =>
      transaction.appointment.findMany({
        where: { tenantId },
        include: appointmentInclude,
        orderBy: { scheduledAt: 'desc' },
      }),
    );
  }

  async findByIdAndTenant(id: string, tenantId: string): Promise<Appointment | null> {
    return this.prisma.withTenant(tenantId, transaction =>
      transaction.appointment.findFirst({
        where: { id, tenantId },
        include: appointmentInclude,
      }),
    );
  }

  async findByProfessionalAndDateRange(
    professionalId: string,
    startDate: Date,
    endDate: Date,
    tenantId: string,
  ): Promise<Appointment[]> {
    return this.prisma.withTenant(tenantId, transaction =>
      transaction.appointment.findMany({
        where: {
          professionalId,
          tenantId,
          scheduledAt: {
            gte: startDate,
            lte: endDate,
          },
          status: {
            notIn: [AppointmentStatus.CANCELLED],
          },
        },
        include: {
          client: { include: { user: true } },
          service: true,
        },
        orderBy: { scheduledAt: 'asc' },
      }),
    );
  }

  async findByClientAndTenant(clientId: string, tenantId: string): Promise<Appointment[]> {
    return this.prisma.withTenant(tenantId, transaction =>
      transaction.appointment.findMany({
        where: { clientId, tenantId },
        include: {
          professional: { include: { user: true } },
          service: true,
        },
        orderBy: { scheduledAt: 'desc' },
      }),
    );
  }

  private async lockProfessional(
    transaction: TenantPrismaClient,
    tenantId: string,
    professionalId: string,
  ): Promise<void> {
    const professionals = await transaction.$queryRaw<{ id: string }[]>`
      SELECT id FROM Professional
      WHERE id = ${professionalId} AND tenantId = ${tenantId} AND deletedAt IS NULL
      FOR UPDATE
    `;
    if (!professionals.length) throw new NotFoundException('Profissional não encontrado.');
  }

  private async assertScheduleAvailable(
    transaction: TenantPrismaClient,
    schedule: Pick<Appointment, 'tenantId' | 'professionalId' | 'scheduledAt' | 'durationMinutes'>,
    excludeId = '',
    ownHoldId = '',
  ): Promise<void> {
    const { tenantId, professionalId, scheduledAt, durationMinutes } = schedule;
    await this.lockProfessional(transaction, tenantId, professionalId);
    const endAt = new Date(scheduledAt.getTime() + durationMinutes * 60_000);
    const conflicts = await transaction.$queryRaw<{ id: string }[]>`
      SELECT id FROM Appointment
      WHERE tenantId = ${tenantId} AND professionalId = ${professionalId}
        AND deletedAt IS NULL AND status <> ${AppointmentStatus.CANCELLED} AND id <> ${excludeId}
        AND scheduledAt < ${endAt}
        AND TIMESTAMPADD(MINUTE, durationMinutes, scheduledAt) > ${scheduledAt}
      LIMIT 1
    `;
    if (conflicts.length) throw new ConflictException('Horário não disponível para este profissional.');

    // The rollout flag also preserves compatibility with the pre-migration API.
    if (process.env.BOOKING_DEPOSITS_ENABLED !== 'true' && !ownHoldId) return;
    const activeHold = await transaction.appointmentBookingHold.findFirst({
      where: {
        tenantId, professionalId, id: { not: ownHoldId }, appointmentId: null,
        reviewReason: null, expiresAt: { gt: new Date() },
        scheduledAt: { lt: endAt }, endAt: { gt: scheduledAt },
      },
      select: { id: true },
    });
    if (activeHold) throw new ConflictException('Este horário aguarda pagamento de outra reserva.');
  }

  async beginBookingHold(
    data: Prisma.AppointmentBookingHoldUncheckedCreateInput,
  ): Promise<AppointmentBookingHold> {
    return this.prisma.withTenant(data.tenantId, async transaction => {
      const users = await transaction.$queryRaw<{ id: string }[]>`
        SELECT id FROM User WHERE id = ${data.userId} AND tenantId = ${data.tenantId} AND deletedAt IS NULL FOR UPDATE
      `;
      if (!users.length) throw new NotFoundException('Cliente não encontrado.');
      await this.lockProfessional(transaction, data.tenantId, data.professionalId);
      const reusable = await transaction.appointmentBookingHold.findFirst({
        where: {
          tenantId: data.tenantId, userId: data.userId, professionalId: data.professionalId,
          serviceId: data.serviceId, scheduledAt: data.scheduledAt, appointmentId: null,
          reviewReason: null, expiresAt: { gt: new Date() },
        },
      });
      if (reusable) {
        if (reusable.depositCents !== data.depositCents || reusable.servicePriceCents !== data.servicePriceCents) {
          throw new ConflictException('Já existe uma reserva deste horário com outro valor.');
        }
        return reusable;
      }
      const active = await transaction.appointmentBookingHold.findFirst({
        where: { tenantId: data.tenantId, userId: data.userId, appointmentId: null,
          reviewReason: null, expiresAt: { gt: new Date() } },
        select: { id: true },
      });
      if (active) throw new ConflictException('Conclua o sinal que já está pendente antes de reservar outro horário.');
      await this.assertScheduleAvailable(transaction, {
        tenantId: data.tenantId, professionalId: data.professionalId,
        scheduledAt: new Date(data.scheduledAt), durationMinutes: data.durationMinutes,
      });
      return transaction.appointmentBookingHold.create({ data });
    });
  }

  async findActiveBookingHolds(
    tenantId: string, professionalId: string, startOfDay: Date, endOfDay: Date,
  ) {
    if (process.env.BOOKING_DEPOSITS_ENABLED !== 'true') return [];
    return this.prisma.appointmentBookingHold.findMany({
      where: {
        tenantId, professionalId, appointmentId: null, reviewReason: null,
        expiresAt: { gt: new Date() }, scheduledAt: { lt: endOfDay }, endAt: { gt: startOfDay },
      },
      select: { scheduledAt: true, durationMinutes: true, id: true },
    });
  }

  async findClientBookingHold(tenantId: string, userId: string, id?: string) {
    return this.prisma.appointmentBookingHold.findFirst({
      where: { tenantId, userId, ...(id ? { id } : {
        appointmentId: null, reviewReason: null, expiresAt: { gt: new Date() },
      }) },
      orderBy: { createdAt: 'desc' },
    });
  }

  async saveBookingCheckout(tenantId: string, id: string, checkoutUrl: string) {
    await this.prisma.appointmentBookingHold.updateMany({
      where: { tenantId, id, checkoutUrl: null },
      data: { checkoutUrl },
    });
  }

  async settleBookingHold(
    holdId: string, payment: VerifiedBookingFeePayment, method: PaymentMethod | undefined,
  ) {
    const pointer = await this.prisma.appointmentBookingHold.findUnique({
      where: { id: holdId }, select: { tenantId: true, professionalId: true },
    });
    if (!pointer) return;
    await this.prisma.withTenant(pointer.tenantId, async transaction => {
      await this.lockProfessional(transaction, pointer.tenantId, pointer.professionalId);
      const hold = await transaction.appointmentBookingHold.findFirstOrThrow({
        where: { id: holdId, tenantId: pointer.tenantId },
      });
      const now = new Date();
      const decision = decideBookingFee({
        reference: `booking-${hold.id}`,
        amountInCents: hold.depositCents,
        expiresAt: hold.expiresAt,
        state: hold.appointmentId ? 'CONFIRMED' : hold.reviewReason ? 'EXPIRED' : 'WAITING_PAYMENT',
        paidPaymentId: hold.providerPaymentId ?? undefined,
      }, payment, now);
      if (decision.action === 'REVIEW_PAYMENT' || (decision.action === 'CONFIRM' && !method)) {
        await transaction.appointmentBookingHold.update({
          where: { id: hold.id },
          data: { reviewReason: decision.action === 'REVIEW_PAYMENT' ? decision.reason : 'UNKNOWN_PAYMENT_METHOD' },
        });
        return;
      }
      if (decision.action !== 'CONFIRM' || !method) return;

      try {
        await this.assertScheduleAvailable(transaction, hold, '', hold.id);
      } catch (error) {
        if (!(error instanceof ConflictException)) throw error;
        await transaction.appointmentBookingHold.update({
          where: { id: hold.id }, data: { reviewReason: 'SLOT_UNAVAILABLE' },
        });
        return;
      }

      const blocked = await transaction.timeOff.findFirst({
        where: {
          tenantId: hold.tenantId, deletedAt: null, status: TimeOffStatus.APPROVED,
          OR: [{ professionalId: hold.professionalId }, { professionalId: null }],
          startAt: { lt: hold.endAt }, endAt: { gt: hold.scheduledAt },
        }, select: { id: true },
      });
      if (blocked) {
        await transaction.appointmentBookingHold.update({
          where: { id: hold.id }, data: { reviewReason: 'TIME_OFF' },
        });
        return;
      }

      const appointment = await transaction.appointment.create({
        data: {
          tenantId: hold.tenantId, clientId: hold.clientId, professionalId: hold.professionalId,
          serviceId: hold.serviceId, scheduledAt: hold.scheduledAt, durationMinutes: hold.durationMinutes,
          price: hold.servicePriceCents / 100, totalAmount: hold.servicePriceCents / 100,
          status: AppointmentStatus.SCHEDULED, confirmedAt: now, notes: hold.notes,
        },
      });
      await transaction.payment.create({
        data: {
          tenantId: hold.tenantId, appointmentId: appointment.id, provider: 'mercado_pago',
          providerReference: decision.paymentId, method, status: PaymentStatus.PAID,
          amount: hold.depositCents / 100, currency: 'BRL', paidAt: now, expiresAt: hold.expiresAt,
        },
      });
      await transaction.appointmentBookingHold.update({
        where: { id: hold.id },
        data: { providerPaymentId: decision.paymentId, appointmentId: appointment.id },
      });
    });
  }

  async update(
    id: string,
    tenantId: string,
    updateAppointmentDto: UpdateAppointmentPayload,
  ): Promise<Appointment> {
    return this.prisma.withTenant(tenantId, async transaction => {
      const appointments = await transaction.$queryRaw<
        Pick<Appointment, 'professionalId' | 'scheduledAt' | 'durationMinutes' | 'status'>[]
      >`
        SELECT professionalId, scheduledAt, durationMinutes, status FROM Appointment
        WHERE id = ${id} AND tenantId = ${tenantId} AND deletedAt IS NULL
        FOR UPDATE
      `;
      const [current] = appointments;
      if (!current) {
        throw new NotFoundException('Agendamento não encontrado.');
      }

      if ((updateAppointmentDto.status ?? current.status) !== AppointmentStatus.CANCELLED
          && (updateAppointmentDto.professionalId != null
              || updateAppointmentDto.scheduledAt != null
              || updateAppointmentDto.durationMinutes != null
              || current.status === AppointmentStatus.CANCELLED)) {
        await this.assertScheduleAvailable(transaction, {
          tenantId,
          professionalId: updateAppointmentDto.professionalId ?? current.professionalId,
          scheduledAt: updateAppointmentDto.scheduledAt ?? current.scheduledAt,
          durationMinutes: updateAppointmentDto.durationMinutes ?? current.durationMinutes,
        }, id);
      }

      return transaction.appointment.update({
        where: { id },
        data: updateAppointmentDto,
        include: appointmentInclude,
      });
    });
  }

  async updateStatus(
    id: string,
    tenantId: string,
    status: AppointmentStatus,
  ): Promise<Appointment> {
    return this.prisma.withTenant(tenantId, async transaction => {
      await transaction.appointment.findFirstOrThrow({
        where: { id, tenantId },
        select: { id: true },
      });

      return transaction.appointment.update({
        where: { id },
        data: { status },
        include: appointmentInclude,
      });
    });
  }

  async remove(id: string, tenantId: string): Promise<Appointment> {
    return this.prisma.withTenant(tenantId, async transaction => {
      await transaction.appointment.findFirstOrThrow({
        where: { id, tenantId },
        select: { id: true },
      });

      return transaction.appointment.update({
        where: { id },
        data: { status: AppointmentStatus.CANCELLED },
        include: appointmentInclude,
      });
    });
  }

  async findAllByTenantPaginated(
    tenantId: string,
    offset: number,
    limit: number,
  ): Promise<Appointment[]> {
    return this.prisma.withTenant(tenantId, transaction =>
      transaction.appointment.findMany({
        where: { tenantId },
        include: appointmentInclude,
        orderBy: { scheduledAt: 'desc' },
        skip: offset,
        take: limit,
      }),
    );
  }

  async countByTenant(tenantId: string): Promise<number> {
    return this.prisma.withTenant(tenantId, transaction =>
      transaction.appointment.count({ where: { tenantId } }),
    );
  }

  async findByClientAndTenantPaginated(
    clientId: string,
    tenantId: string,
    offset: number,
    limit: number,
  ): Promise<Appointment[]> {
    return this.prisma.withTenant(tenantId, transaction =>
      transaction.appointment.findMany({
        where: { clientId, tenantId },
        include: {
          professional: { include: { user: true } },
          service: true,
        },
        orderBy: { scheduledAt: 'desc' },
        skip: offset,
        take: limit,
      }),
    );
  }

  async countByClientAndTenant(clientId: string, tenantId: string): Promise<number> {
    return this.prisma.withTenant(tenantId, transaction =>
      transaction.appointment.count({ where: { clientId, tenantId } }),
    );
  }

  async createTimeOff(payload: CreateTimeOffPayload): Promise<TimeOff> {
    return this.prisma.withTenant(payload.tenantId, transaction =>
      transaction.timeOff.create({
        data: {
          tenantId: payload.tenantId,
          professionalId: payload.professionalId,
          title: payload.title,
          reason: payload.reason,
          startAt: payload.startAt,
          endAt: payload.endAt,
        },
      }),
    );
  }

  async findTimeOffsByProfessionalAndDateRange(
    professionalId: string,
    startDate: Date,
    endDate: Date,
    tenantId: string,
  ): Promise<TimeOff[]> {
    return this.prisma.withTenant(tenantId, transaction =>
      transaction.timeOff.findMany({
        where: {
          tenantId,
          OR: [{ professionalId }, { professionalId: null }],
          startAt: { lt: endDate },
          endAt: { gt: startDate },
          deletedAt: null,
        },
        orderBy: { startAt: 'asc' },
      }),
    );
  }

  async findTimeOffsByTenant(tenantId: string): Promise<TimeOff[]> {
    return this.prisma.withTenant(tenantId, transaction =>
      transaction.timeOff.findMany({
        where: { tenantId, deletedAt: null },
        orderBy: { startAt: 'desc' },
      }),
    );
  }

  async removeTimeOff(id: string, tenantId: string): Promise<TimeOff> {
    return this.prisma.withTenant(tenantId, transaction =>
      transaction.timeOff.update({
        where: { id },
        data: { deletedAt: new Date() },
      }),
    );
  }
}
