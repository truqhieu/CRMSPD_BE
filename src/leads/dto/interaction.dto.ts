import { IsDateString, IsOptional, IsString, IsUUID, MinLength } from 'class-validator';

export class CreateInteractionDto {
  @IsString()
  @MinLength(2)
  method!: string;

  @IsOptional()
  @IsString()
  diseaseName?: string;

  @IsOptional()
  @IsString()
  tagCode?: string;

  @IsOptional()
  @IsString()
  tagName?: string;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsString()
  conditionName?: string;

  @IsOptional()
  @IsString()
  provinceName?: string;

  @IsOptional()
  @IsString()
  wardName?: string;

  @IsOptional()
  @IsString()
  addressDetail?: string;

  @IsOptional()
  @IsDateString()
  appointmentDate?: string;

  @IsOptional()
  @IsString()
  appointmentTime?: string;
}

export class ConfirmAppointmentDto {
  @IsString()
  status!: string; // SUCCESS | CANCELLED

  @IsOptional()
  @IsString()
  cancelReason?: string;
}

export class PurchaseResultDto {
  @IsString()
  purchaseStatus!: string; // PURCHASED | NOT_PURCHASED

  @IsOptional()
  @IsString()
  noPurchaseReason?: string;
}

export class RescheduleDto {
  @IsDateString()
  appointmentDate!: string;

  @IsOptional()
  @IsString()
  appointmentTime?: string;

  @IsOptional()
  @IsString()
  note?: string;
}
