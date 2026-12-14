import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { FinalVerdict } from '../finalVerdict.enum';
import { EXIT_CHECKLIST_KEYS } from '../exit-checklist';

export class ExitChecklistDto {
  /** Chaves dos itens que o mecânico marcou (ver EXIT_CHECKLIST_ITEMS). */
  @IsArray()
  @ArrayMaxSize(50)
  @IsIn(EXIT_CHECKLIST_KEYS, { each: true })
  checked: string[];
}

export class FinishServiceOrderDto {
  @IsOptional()
  @IsString()
  root_cause?: string;

  @IsOptional()
  @IsString()
  conclusion?: string;

  @IsOptional()
  @IsEnum(FinalVerdict)
  final_verdict?: FinalVerdict;

  /** Opcional no formato, obrigatório na regra: sem ele o finalizar volta 409 com o que falta. */
  @IsOptional()
  @ValidateNested()
  @Type(() => ExitChecklistDto)
  exit_checklist?: ExitChecklistDto;
}
