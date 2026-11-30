import { Module } from '@nestjs/common';
import { AppointmentsService } from './appointments.service';
import { AppointmentsController } from './appointments.controller';
import { AppointmentsRepository } from './repositories/appointments.repository';
import { WaitlistRepository } from './repositories/waitlist.repository';
import { WaitlistService } from './waitlist.service';
import { ClientsModule } from '../clients/clients.module';
import { ProfessionalsModule } from '../professionals/professionals.module';
import { ServicesModule } from '../services/services.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { FinanceModule } from '../finance/finance.module';

@Module({
  imports: [ClientsModule, ProfessionalsModule, ServicesModule, NotificationsModule, FinanceModule],
  controllers: [AppointmentsController],
  providers: [AppointmentsService, AppointmentsRepository, WaitlistService, WaitlistRepository],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}
