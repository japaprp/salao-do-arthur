/* eslint-disable @typescript-eslint/no-unsafe-assignment */
import { NotFoundException } from '@nestjs/common';
import { WaitlistService } from './waitlist.service';

describe('WaitlistService tenant isolation', () => {
  const waitlistRepository = {
    create: jest.fn(),
    findByTenant: jest.fn(),
    findCandidates: jest.fn(),
    findByIdAndTenant: jest.fn(),
    markConverted: jest.fn(),
    cancel: jest.fn(),
  };

  const clientsService = {
    findByIdAndTenant: jest.fn(),
  };

  const professionalsService = {
    findByIdAndTenant: jest.fn(),
    findAllByTenant: jest.fn(),
  };

  const servicesService = {
    findByIdAndTenant: jest.fn(),
  };

  const appointmentsService = {
    create: jest.fn(),
  };

  let service: WaitlistService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new WaitlistService(
      waitlistRepository as never,
      clientsService as never,
      professionalsService as never,
      servicesService as never,
      appointmentsService as never,
    );
    servicesService.findByIdAndTenant.mockResolvedValue({
      id: 'service-1',
      durationMinutes: 30,
      price: '50.00',
    });
  });

  it('does not add a client that is not owned by the tenant', async () => {
    clientsService.findByIdAndTenant.mockRejectedValueOnce(new NotFoundException());

    await expect(
      service.create('tenant-1', {
        clientId: 'client-other-tenant',
        serviceId: 'service-1',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(clientsService.findByIdAndTenant).toHaveBeenCalledWith('client-other-tenant', 'tenant-1');
    expect(waitlistRepository.create).not.toHaveBeenCalled();
  });

  it('creates the waitlist entry scoped to the tenant', async () => {
    clientsService.findByIdAndTenant.mockResolvedValue({ id: 'client-1' });
    waitlistRepository.create.mockResolvedValue({ id: 'waitlist-1' });

    await service.create('tenant-1', {
      clientId: 'client-1',
      serviceId: 'service-1',
      preferredDate: '2026-12-01',
    });

    expect(waitlistRepository.create).toHaveBeenCalledWith(
      'tenant-1',
      expect.objectContaining({
        tenantId: 'tenant-1',
        clientId: 'client-1',
        serviceId: 'service-1',
      }),
    );
  });

  it('refuses to book an entry that does not belong to the tenant', async () => {
    waitlistRepository.findByIdAndTenant.mockResolvedValue(null);

    await expect(
      service.book('waitlist-other-tenant', 'tenant-1', {
        scheduledAt: '2026-12-01T14:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(appointmentsService.create).not.toHaveBeenCalled();
  });

  it('books the freed slot for the single active professional and converts the entry', async () => {
    waitlistRepository.findByIdAndTenant.mockResolvedValue({
      id: 'waitlist-1',
      tenantId: 'tenant-1',
      clientId: 'client-1',
      serviceId: 'service-1',
      preferredProfessionalId: null,
      notes: null,
    });
    professionalsService.findAllByTenant.mockResolvedValue([
      { id: 'professional-artur', active: true },
    ]);
    appointmentsService.create.mockResolvedValue({ id: 'appointment-1' });
    waitlistRepository.markConverted.mockResolvedValue({ id: 'waitlist-1' });

    const result = await service.book('waitlist-1', 'tenant-1', {
      scheduledAt: '2026-12-01T14:00:00.000Z',
    });

    expect(appointmentsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant-1',
        clientId: 'client-1',
        professionalId: 'professional-artur',
        serviceId: 'service-1',
        durationMinutes: 30,
      }),
    );
    expect(waitlistRepository.markConverted).toHaveBeenCalledWith(
      'waitlist-1',
      'tenant-1',
      'appointment-1',
    );
    expect(result).toEqual(
      expect.objectContaining({ waitlistEntryId: 'waitlist-1' }),
    );
  });

  it('searches candidates only inside the tenant', async () => {
    waitlistRepository.findCandidates.mockResolvedValue([]);

    await service.candidates('tenant-1', { date: '2026-12-01', serviceId: 'service-1' });

    expect(waitlistRepository.findCandidates).toHaveBeenCalledWith(
      'tenant-1',
      expect.any(Date),
      'service-1',
    );
  });
});
