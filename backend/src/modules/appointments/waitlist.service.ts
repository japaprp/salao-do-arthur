import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { WaitlistStatus } from '@prisma/client';
import { ClientsService } from '../clients/clients.service';
import { ProfessionalsService } from '../professionals/professionals.service';
import { ServicesService } from '../services/services.service';
import { AppointmentsService } from './appointments.service';
import { WaitlistRepository } from './repositories/waitlist.repository';
import { BookWaitlistEntryDto, CreateWaitlistEntryDto } from './dto/create-waitlist-entry.dto';

@Injectable()
export class WaitlistService {
  constructor(
    private readonly waitlistRepository: WaitlistRepository,
    private readonly clientsService: ClientsService,
    private readonly professionalsService: ProfessionalsService,
    private readonly servicesService: ServicesService,
    private readonly appointmentsService: AppointmentsService,
  ) {}

  async create(tenantId: string, dto: CreateWaitlistEntryDto) {
    await this.clientsService.findByIdAndTenant(dto.clientId, tenantId);
    await this.servicesService.findByIdAndTenant(dto.serviceId, tenantId);

    if (dto.preferredProfessionalId) {
      await this.professionalsService.findByIdAndTenant(dto.preferredProfessionalId, tenantId);
    }

    const preferredDate = dto.preferredDate ? new Date(dto.preferredDate) : undefined;
    if (preferredDate && !Number.isFinite(preferredDate.getTime())) {
      throw new BadRequestException('Data de preferência inválida.');
    }

    return this.waitlistRepository.create(tenantId, {
      tenantId,
      clientId: dto.clientId,
      serviceId: dto.serviceId,
      preferredProfessionalId: dto.preferredProfessionalId,
      preferredDate,
      timeWindowStart: dto.timeWindowStart,
      timeWindowEnd: dto.timeWindowEnd,
      notes: dto.notes,
      status: WaitlistStatus.WAITING,
    });
  }

  async list(tenantId: string) {
    return this.waitlistRepository.findByTenant(tenantId);
  }

  async candidates(tenantId: string, query: { date?: string; serviceId?: string }) {
    const date = query.date ? new Date(query.date) : new Date();
    if (!Number.isFinite(date.getTime())) {
      throw new BadRequestException('Data inválida para buscar a lista de espera.');
    }

    return this.waitlistRepository.findCandidates(tenantId, date, query.serviceId);
  }

  async remove(id: string, tenantId: string) {
    return this.waitlistRepository.cancel(id, tenantId);
  }

  async book(id: string, tenantId: string, dto: BookWaitlistEntryDto) {
    const entry = await this.waitlistRepository.findByIdAndTenant(id, tenantId);
    if (!entry) {
      throw new NotFoundException('Interessado da lista de espera não encontrado.');
    }

    const service = await this.servicesService.findByIdAndTenant(entry.serviceId, tenantId);
    const professionalId =
      entry.preferredProfessionalId ?? (await this.resolveSingleProfessionalId(tenantId));

    const appointment = await this.appointmentsService.create({
      tenantId,
      clientId: entry.clientId,
      professionalId,
      serviceId: entry.serviceId,
      scheduledAt: new Date(dto.scheduledAt),
      durationMinutes: service.durationMinutes,
      price: Number(service.price),
      notes: entry.notes ?? undefined,
    });

    await this.waitlistRepository.markConverted(entry.id, tenantId, appointment.id);

    return { appointment, waitlistEntryId: entry.id };
  }

  private async resolveSingleProfessionalId(tenantId: string): Promise<string> {
    const professionals = await this.professionalsService.findAllByTenant(tenantId);
    const activeProfessional = professionals.find(professional => professional.active);

    if (!activeProfessional) {
      throw new BadRequestException(
        'Cadastre o profissional da barbearia antes de reservar pela lista de espera.',
      );
    }

    return activeProfessional.id;
  }
}
