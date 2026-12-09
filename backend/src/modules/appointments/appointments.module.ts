import { Module } from '@nestjs/common';
import { AppointmentsService } from './appointments.service';
import { AppointmentsController } from './appointments.controller';
import { AppointmentsRepository } from './repositories/appointments.repository';
import { ClientsModule } from '../clients/clients.module';
import { ProfessionalsModule } from '../professionals/professionals.module';
import { ServicesModule } from '../services/services.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SettingsModule } from '../settings/settings.module';
import { MercadoPagoCheckoutProvider } from '../payments/mercado-pago.provider';
import { BookingDepositsService } from './booking-deposits.service';
import { BookingDepositsController } from './booking-deposits.controller';
import { FinanceModule } from '../finance/finance.module';

@Module({
  imports: [ClientsModule, ProfessionalsModule, ServicesModule, NotificationsModule, FinanceModule, SettingsModule],
  controllers: [AppointmentsController, BookingDepositsController],
  providers: [AppointmentsService, AppointmentsRepository, BookingDepositsService, MercadoPagoCheckoutProvider],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}
