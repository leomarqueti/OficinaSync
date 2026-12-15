import { Type } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { DECISIONS, URGENCIES } from '../recommendation-rules';
import type { Decision, Urgency } from '../recommendation-rules';

export class CreateRecommendationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  mechanic_note?: string;

  @IsIn(URGENCIES)
  urgency: Urgency;
}

export class UpdateRecommendationDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  mechanic_note?: string | null;

  @IsOptional()
  @IsIn(URGENCIES)
  urgency?: Urgency;

  /** Só o escritório. */
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  client_text?: string | null;

  /** Só o escritório. null limpa. */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(10000000)
  price?: number | null;
}

export class AnswerRecommendationDto {
  @IsIn(DECISIONS)
  decision: Decision;
}
