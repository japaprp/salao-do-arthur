import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { AppointmentBookingHold, UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { MercadoPagoCheckoutProvider } from '../payments/mercado-pago.provider';
import { SettingsService } from '../settings/settings.service';
import { AppointmentsService } from './appointments.service';
import { quoteBookingDeposit } from './booking-fee.policy';
import { StartBookingDepositDto } from './dto/start-booking-deposit.dto';
import { AppointmentsRepository } from './repositories/appointments.repository';

const MASTER_FLAG = 'BOOKING_DEPOSITS_ENABLED';
const RESERVATION_MINUTES = 15;
const PRODUCTION_CHECKOUT_HOSTS = ['www.mercadopago.com.br', 'mercadopago.com.br', 'www.mercadopago.com', 'mercadopago.com'];

@Injectable()
export class BookingDepositsService {
  constructor(
    private readonly appointments: AppointmentsService,
    private readonly repository: AppointmentsRepository,
    private readonly settings: SettingsService,
    private readonly provider: MercadoPagoCheckoutProvider,
    private readonly prisma: PrismaService,
  ) {}

  async getOffer(user: AuthenticatedUser) {
    const fee = await this.settings.getBookingFee(user.tenantId);
    return { ...fee, enabled: user.role === UserRole.CLIENT && this.getWebhookUrl() !== null
      && this.usesSalonTimezone(fee.timezone) };
  }

  async start(user: AuthenticatedUser, dto: StartBookingDepositDto) {
    const webhook = this.getWebhookUrl();
    if (!webhook) throw new ServiceUnavailableException('Pagamento de sinal indisponível.');
    if (user.role !== UserRole.CLIENT) throw new BadRequestException('Use uma conta de cliente para agendar.');
    const prepared = await this.appointments.prepareSelfBooking(user.userId, user.tenantId, dto);
    const fee = await this.settings.getBookingFee(user.tenantId);
    if (!this.usesSalonTimezone(fee.timezone)) {
      throw new ServiceUnavailableException('Ajuste o fuso da agenda antes de habilitar pagamentos.');
    }
    const cents = Math.round(prepared.price * 100);
    if (!Number.isSafeInteger(cents) || cents <= 0 || cents > 2147483647) {
      throw new BadRequestException('O serviço não tem preço válido para pagamento no app.');
    }
    const quote = quoteBookingDeposit(cents, fee.depositPercent);
    if (quote.servicePriceInCents !== dto.expectedServicePriceCents || quote.depositInCents !== dto.expectedDepositCents) {
      throw new ConflictException('O preço ou o sinal mudou. Atualize os dados antes de continuar.');
    }

    const now = Date.now();
    const start = prepared.scheduledAt.getTime();
    if (start < now + RESERVATION_MINUTES * 60_000) {
      throw new BadRequestException('Escolha um horário que permita concluir o pagamento do sinal.');
    }

    const hold = await this.repository.beginBookingHold({
      tenantId: user.tenantId, userId: user.userId, clientId: prepared.clientId,
      professionalId: prepared.professionalId, serviceId: prepared.serviceId,
      scheduledAt: prepared.scheduledAt, endAt: new Date(start + prepared.durationMinutes * 60_000),
      durationMinutes: prepared.durationMinutes, servicePriceCents: quote.servicePriceInCents,
      depositCents: quote.depositInCents, lateCancellationMinutes: fee.lateCancellationMinutes,
      expiresAt: new Date(now + RESERVATION_MINUTES * 60_000), notes: prepared.notes,
    });

    return this.ensureCheckout(user, hold, webhook);
  }

  async resume(user: AuthenticatedUser, id: string) {
    const webhook = this.getWebhookUrl();
    if (!webhook) throw new ServiceUnavailableException('Pagamento de sinal indisponível.');
    const hold = await this.repository.findClientBookingHold(user.tenantId, user.userId, id);
    if (!hold) throw new NotFoundException('Reserva não encontrada.');
    if (hold.expiresAt <= new Date() || hold.appointmentId || hold.reviewReason) return this.present(hold);
    return this.ensureCheckout(user, hold, webhook);
  }

  private async ensureCheckout(user: AuthenticatedUser, hold: AppointmentBookingHold, webhook: string) {
    if (hold.checkoutUrl) return this.present(hold);
    const preference = await this.provider.createPreference({
      orderId: `booking-${hold.id}`, orderNumber: hold.id, payerEmail: user.email,
      expiresAt: hold.expiresAt, bookingWebhookUrl: webhook,
      items: [{ id: hold.serviceId, title: 'Sinal do agendamento', quantity: 1,
        unitPrice: hold.depositCents / 100 }],
    });
    const url = this.productionCheckoutUrl(preference.checkoutUrl);
    await this.repository.saveBookingCheckout(user.tenantId, hold.id, url);
    const saved = await this.repository.findClientBookingHold(user.tenantId, user.userId, hold.id);
    if (!saved) throw new NotFoundException('Reserva não encontrada.');
    return this.present(saved);
  }

  async getCurrent(user: AuthenticatedUser) {
    if (process.env[MASTER_FLAG] !== 'true') return null;
    const hold = await this.repository.findClientBookingHold(user.tenantId, user.userId);
    return hold ? this.present(hold) : null;
  }

  async getStatus(user: AuthenticatedUser, id: string) {
    if (process.env[MASTER_FLAG] !== 'true') throw new NotFoundException('Reserva não encontrada.');
    const hold = await this.repository.findClientBookingHold(user.tenantId, user.userId, id);
    if (!hold) throw new NotFoundException('Reserva não encontrada.');
    return this.present(hold);
  }

  async receiveWebhook(input: {
    body: Record<string, unknown>;
    headers: Record<string, string | string[] | undefined>;
    query: Record<string, string | string[] | undefined>;
  }) {
    this.provider.validateWebhookSignature({
      xSignature: input.headers['x-signature'],
      xRequestId: input.headers['x-request-id'],
      dataId: input.query['data.id'],
    });

    const providerId = input.query['data.id'];
    if (input.body.type !== 'payment' || typeof providerId !== 'string' || !/^\d{1,32}$/.test(providerId)) {
      return { received: true };
    }
    const detail = await this.provider.getPayment(providerId);
    if (detail.id !== providerId) return { received: true };
    const match = /^booking-([\da-f-]{36})$/i.exec(detail.externalReference ?? '');
    if (!match) return { received: true };

    const status = ['approved', 'pending', 'rejected', 'cancelled', 'refunded'].find(x => x === detail.status) as
      'approved' | 'pending' | 'rejected' | 'cancelled' | 'refunded' | undefined;
    if (status) {
      const amount = detail.transactionAmount ?? Number.NaN;
      await this.repository.settleBookingHold(match[1], {
        id: detail.id, reference: detail.externalReference!, status,
        currency: typeof detail.raw.currency_id === 'string' ? detail.raw.currency_id : '',
        amountInCents: Math.round(amount * 100),
      }, detail.paymentMethod);
    }
    return { received: true };
  }

  async staffToday(user: AuthenticatedUser, now = new Date()) {
    const settings = await this.settings.getByTenantId(user.tenantId);
    const calendar = new Intl.DateTimeFormat('en-CA', {
      timeZone: settings.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    });
    const time = new Intl.DateTimeFormat('pt-BR', {
      timeZone: settings.timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    const date = calendar.format(now);
    const dayMs = 24 * 60 * 60_000;
    const window = { gte: new Date(now.getTime() - dayMs), lt: new Date(now.getTime() + dayMs) };
    const confirmed = await this.prisma.appointment.findMany({
      where: { tenantId: user.tenantId, scheduledAt: window, deletedAt: null, status: { not: 'CANCELLED' } },
      select: {
        id: true, scheduledAt: true, totalAmount: true,
        client: { select: { user: { select: { name: true } } } },
        service: { select: { name: true } },
        payments: { where: { status: 'PAID', provider: 'mercado_pago', deletedAt: null },
          select: { amount: true } },
      },
    });
    const pending = process.env[MASTER_FLAG] === 'true'
      ? await this.prisma.appointmentBookingHold.findMany({
          where: { tenantId: user.tenantId, scheduledAt: window, expiresAt: { gt: now },
            appointmentId: null, reviewReason: null },
          select: { id: true, scheduledAt: true, servicePriceCents: true, depositCents: true },
        })
      : [];

    const rows = [
      ...confirmed.map(item => {
        const received = item.payments.reduce((sum, entry) => sum + Math.round(Number(entry.amount) * 100), 0);
        return { id: item.id, date: item.scheduledAt, confirmed: true, title: item.client.user.name,
          description: item.service.name, receivedCents: received,
          balanceCents: Math.max(0, Math.round(Number(item.totalAmount) * 100) - received) };
      }),
      ...pending.map(item => ({ id: item.id, date: item.scheduledAt, confirmed: false, title: 'Aguardando sinal',
        description: 'Horário reservado temporariamente', receivedCents: 0, balanceCents: item.servicePriceCents })),
    ];

    return rows.filter(item => calendar.format(item.date) === date).sort((l, r) => l.date.getTime() - r.date.getTime())
      .map(item => ({
        id: item.id, time: time.format(item.date), confirmed: item.confirmed, title: item.title,
        description: item.description, receivedCents: item.receivedCents, balanceCents: item.balanceCents,
      }));
  }

  private present(hold: AppointmentBookingHold) {
    const isExpired = hold.expiresAt <= new Date();
    const status = hold.reviewReason ? 'REVIEW' : hold.appointmentId ? 'CONFIRMED' : isExpired ? 'EXPIRED' : 'WAITING_PAYMENT';
    return {
      id: hold.id, status, scheduledAt: hold.scheduledAt, expiresAt: hold.expiresAt,
      depositCents: hold.depositCents, balanceCents: hold.servicePriceCents - hold.depositCents,
      appointmentId: hold.appointmentId,
      checkoutUrl: status === 'WAITING_PAYMENT' ? hold.checkoutUrl : null,
    };
  }

  private usesSalonTimezone(timezone: string): boolean {
    try {
      return new Intl.DateTimeFormat('pt-BR', { timeZone: timezone }).resolvedOptions().timeZone
        === new Intl.DateTimeFormat('pt-BR').resolvedOptions().timeZone;
    } catch {
      return false;
    }
  }

  private getWebhookUrl(): string | null {
    if (process.env[MASTER_FLAG] !== 'true' || !process.env.MERCADO_PAGO_WEBHOOK_SECRET?.trim()
      || !process.env.MERCADO_PAGO_ACCESS_TOKEN?.startsWith('APP_USR-')) return null;
    try {
      const url = new URL(process.env.MERCADO_PAGO_BOOKING_WEBHOOK_URL ?? '');
      if (url.protocol === 'https:' && url.pathname.endsWith('/booking-deposits/webhook')
        && !url.username && !url.password) return url.href;
    } catch { /* leave checkout disabled */ }
    return null;
  }

  private productionCheckoutUrl(value: string): string {
    try {
      const url = new URL(value);
      if (url.protocol === 'https:' && PRODUCTION_CHECKOUT_HOSTS.includes(url.hostname)
        && !url.username && !url.password && !url.port) return url.href;
    } catch { /* exclude untrusted destinations */ }
    throw new ServiceUnavailableException('Endereço de pagamento de produção indisponível.');
  }
}
