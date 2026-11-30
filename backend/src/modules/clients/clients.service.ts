import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { randomUUID } from 'crypto';
import * as bcrypt from 'bcryptjs';
import { ClientsRepository } from './repositories/clients.repository';
import { UsersService } from '../users/users.service';
import { ProfessionalsService } from '../professionals/professionals.service';
import { CreateClientInput } from './dto/create-client.dto';
import { QuickCreateClientDto } from './dto/quick-create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';

@Injectable()
export class ClientsService {
  constructor(
    private readonly clientsRepository: ClientsRepository,
    private readonly usersService: UsersService,
    private readonly professionalsService: ProfessionalsService,
  ) {}

  async create(createClientDto: CreateClientInput) {
    // Verificar se o usuário existe e é do mesmo tenant
    await this.usersService.findByIdAndTenant(createClientDto.userId, createClientDto.tenantId);

    // Verificar se já existe cliente para este usuário
    const existingClient = await this.clientsRepository.findByUserIdAndTenant(
      createClientDto.userId,
      createClientDto.tenantId,
    );
    if (existingClient) {
      throw new ConflictException('Já existe um cliente cadastrado para este usuário.');
    }

    // Se foi informado profissional favorito, verificar se existe no tenant
    if (createClientDto.favoriteProfessionalId) {
      await this.professionalsService.findByIdAndTenant(
        createClientDto.favoriteProfessionalId,
        createClientDto.tenantId,
      );
    }

    return this.clientsRepository.create(createClientDto);
  }

  async quickCreate(quickCreateClientDto: QuickCreateClientDto, tenantId: string) {
    const name = quickCreateClientDto.name.trim();
    if (!name) {
      throw new BadRequestException('Informe o nome do cliente.');
    }

    const phone = quickCreateClientDto.phone?.trim() || undefined;

    if (phone) {
      const existingUser = await this.usersService.findByPhoneAndTenant(phone, tenantId);
      if (existingUser) {
        const existingClient = await this.clientsRepository.findByUserIdAndTenant(
          existingUser.id,
          tenantId,
        );
        if (existingClient) {
          return existingClient;
        }

        return this.clientsRepository.create({ userId: existingUser.id, tenantId });
      }
    }

    const email = quickCreateClientDto.email?.trim() || `cliente-${randomUUID()}@barbeariadoartur.app`;
    const emailInUse = await this.usersService.findByEmailAndTenant(email, tenantId);
    if (emailInUse) {
      throw new ConflictException('Já existe um cadastro com este e-mail.');
    }

    const user = await this.usersService.createUser({
      email,
      phone,
      name,
      role: UserRole.CLIENT,
      tenantId,
      passwordHash: await bcrypt.hash(randomUUID(), 10),
    });

    return this.clientsRepository.create({ userId: user.id, tenantId });
  }

  async findAllByTenant(tenantId: string) {
    return this.clientsRepository.findAllByTenant(tenantId);
  }

  async findByIdAndTenant(id: string, tenantId: string) {
    const client = await this.clientsRepository.findByIdAndTenant(id, tenantId);
    if (!client) {
      throw new NotFoundException('Cliente não encontrado.');
    }
    return client;
  }

  async findByUserId(userId: string) {
    const client = await this.clientsRepository.findByUserId(userId);
    if (!client) {
      throw new NotFoundException('Cliente não encontrado.');
    }
    return client;
  }

  async findByUserIdAndTenant(userId: string, tenantId: string) {
    const client = await this.clientsRepository.findByUserIdAndTenant(userId, tenantId);
    if (!client) {
      throw new NotFoundException('Cliente não encontrado.');
    }
    return client;
  }

  async update(id: string, updateClientDto: UpdateClientDto, tenantId: string) {
    // Verificar se o cliente existe no tenant
    await this.findByIdAndTenant(id, tenantId);

    // Se foi informado profissional favorito, verificar se existe no tenant
    if (updateClientDto.favoriteProfessionalId) {
      await this.professionalsService.findByIdAndTenant(
        updateClientDto.favoriteProfessionalId,
        tenantId,
      );
    }

    return this.clientsRepository.update(id, tenantId, updateClientDto);
  }

  async updateLoyaltyPoints(id: string, points: number, tenantId: string) {
    // Verificar se o cliente existe no tenant
    await this.findByIdAndTenant(id, tenantId);

    return this.clientsRepository.updateLoyaltyPoints(id, tenantId, points);
  }

  async updateLifetimeValue(id: string, value: number, tenantId: string) {
    // Verificar se o cliente existe no tenant
    await this.findByIdAndTenant(id, tenantId);

    return this.clientsRepository.updateLifetimeValue(id, tenantId, value);
  }

  async remove(id: string, tenantId: string) {
    // Verificar se o cliente existe no tenant
    await this.findByIdAndTenant(id, tenantId);

    return this.clientsRepository.remove(id, tenantId);
  }
}
