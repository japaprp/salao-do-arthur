import { IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class QuickCreateClientDto {
  @IsNotEmpty()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  email?: string;
}
