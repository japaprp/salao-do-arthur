import { IsEmail, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class GoogleLoginDto {
  @IsString()
  @MaxLength(100)
  @Matches(/^[a-z0-9][a-z0-9-]*$/)
  tenantSubdomain!: string;

  @IsString()
  @MaxLength(8192)
  @Matches(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/)
  accessToken!: string;
}

export class LinkGoogleLoginDto extends GoogleLoginDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;
}
