import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPhoneNumber,
  IsString,
  Length,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/**
 * Pré-OS do escritório: a placa é o único campo obrigatório. O resto (cliente, modelo, o que o
 * cliente pediu) vai se tiver; o mecânico completa a abertura quando digitar a mesma placa.
 */
export class PreOpenServiceOrderDto {
  @IsString()
  @IsNotEmpty()
  @Length(7, 8)
  plate: string;

  /** Carro já cadastrado escolhido na tela (quando a placa aparece repetida). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  car_id?: number;

  /** Só pra carro novo ou cadastro sem modelo (ex.: "Fiesta"). */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  model?: string;

  /** Cliente já cadastrado. Ou então client_name (+ telefone) cria um novo. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  client_id?: number;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  client_name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  @IsPhoneNumber()
  client_phone?: string;

  /** O que o cliente pediu no balcão (vira o relato; o mecânico pode completar). */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  client_request?: string;
}

/** O mecânico completa a pré-OS: relato final + KM de hoje (as fotos vão depois, como sempre). */
export class CompleteOpeningDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  client_complaint: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  mileage_in: number;

  /** Só quando a pré-OS veio sem cliente e o mecânico cadastrou um na hora. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  client_id?: number;
}
