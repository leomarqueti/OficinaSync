import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ClaimScreenDto {
  /** Código que a TV está mostrando (ex.: "K7M 4QX"). Espaço e traço são ignorados. */
  @IsString()
  @MaxLength(20)
  code: string;

  /** Nome pra reconhecer a TV na lista ("TV do pátio", "Monitor da recepção"). */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  name?: string;
}
