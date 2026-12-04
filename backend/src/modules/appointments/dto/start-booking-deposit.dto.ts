import { IsInt, Max, MaxLength, Min } from 'class-validator';
import { CreateSelfAppointmentDto } from './create-self-appointment.dto';

export class StartBookingDepositDto extends CreateSelfAppointmentDto {
  @IsInt()
  @Min(1)
  @Max(2147483647)
  expectedServicePriceCents!: number;

  @IsInt()
  @Min(1)
  @Max(2147483647)
  expectedDepositCents!: number;

  @MaxLength(500)
  declare notes?: string;
}
