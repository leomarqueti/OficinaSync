import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/** Mensagem nova. Vem em JSON (só texto) ou em formulário com a foto no campo `photo`. */
export class SendMessageDto {
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  body?: string;

  /** "Chamar atenção": toca o alarme em quem recebe. No formulário chega como texto. */
  @IsOptional()
  @IsIn([true, false, 'true', 'false', '1', '0'])
  urgent?: boolean | string;
}

export class MarkReadDto {
  @IsInt()
  @Min(1)
  message_id: number;
}

export class PushKeysDto {
  @IsString()
  @MaxLength(200)
  p256dh: string;

  @IsString()
  @MaxLength(100)
  auth: string;
}

/** O que o navegador devolve em `pushManager.subscribe()` (toJSON). */
export class PushSubscribeDto {
  @IsString()
  @MaxLength(1000)
  endpoint: string;

  @ValidateNested()
  @Type(() => PushKeysDto)
  keys: PushKeysDto;
}

export class PushUnsubscribeDto {
  @IsString()
  @MaxLength(1000)
  endpoint: string;
}
