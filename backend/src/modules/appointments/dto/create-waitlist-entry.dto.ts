import { IsDateString, IsOptional, IsString, MaxLength } from 'class-validator';
import { IsValidUuid } from '../../../common/validators/custom-validators';

export class CreateWaitlistEntryDto {
  @IsValidUuid()
  clientId!: string;

  @IsValidUuid()
  serviceId!: string;

  @IsOptional()
  @IsValidUuid()
  preferredProfessionalId?: string;

  @IsOptional()
  @IsDateString()
  preferredDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5)
  timeWindowStart?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5)
  timeWindowEnd?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  notes?: string;
}

export class BookWaitlistEntryDto {
  @IsDateString()
  scheduledAt!: string;
}
