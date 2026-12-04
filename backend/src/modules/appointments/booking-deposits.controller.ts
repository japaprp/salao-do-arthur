import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles, STAFF_ROLES } from '../auth/guards/roles.guard';
import { AuthenticatedUser } from '../auth/types/authenticated-user.type';
import { BookingDepositsService } from './booking-deposits.service';
import { StartBookingDepositDto } from './dto/start-booking-deposit.dto';

@Controller('booking-deposits')
export class BookingDepositsController {
  constructor(private readonly deposits: BookingDepositsService) {}

  @Get('offer')
  @UseGuards(JwtAuthGuard)
  getOffer(@CurrentUser() user: AuthenticatedUser) {
    return this.deposits.getOffer(user);
  }

  @Get('current')
  @UseGuards(JwtAuthGuard)
  async current(@CurrentUser() user: AuthenticatedUser) {
    return { booking: await this.deposits.getCurrent(user) };
  }

  @Get('staff/today')
  @UseGuards(JwtAuthGuard)
  @Roles(...STAFF_ROLES)
  async today(@CurrentUser() user: AuthenticatedUser) {
    return this.deposits.staffToday(user);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  start(@CurrentUser() user: AuthenticatedUser, @Body() dto: StartBookingDepositDto) {
    return this.deposits.start(user, dto);
  }

  @Post(':id/checkout')
  @UseGuards(JwtAuthGuard)
  resume(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.deposits.resume(user, id);
  }

  @Post('webhook')
  @HttpCode(200)
  webhook(@Body() body: Record<string, unknown>, @Headers() headers: Record<string, string | string[] | undefined>,
    @Query() query: Record<string, string | string[] | undefined>) {
    return this.deposits.receiveWebhook({ body, headers, query });
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  status(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.deposits.getStatus(user, id);
  }
}
