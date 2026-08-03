import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
  ValidateIf,
} from 'class-validator';

export enum AssignModeDto {
  MANUAL = 'manual',
  EVEN = 'even',
  SKILL = 'skill',
}

export class AssignLeadDto {
  @IsEnum(AssignModeDto)
  mode!: AssignModeDto;

  @ValidateIf((o: AssignLeadDto) => o.mode === AssignModeDto.MANUAL || o.mode === AssignModeDto.SKILL)
  @IsUUID()
  toCvtvId?: string;

  @ValidateIf((o: AssignLeadDto) => o.mode === AssignModeDto.SKILL)
  @IsString()
  skillLine?: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class TransferLeadDto {
  @IsUUID()
  toCvtvId!: string;

  @IsString()
  @MinLength(3)
  reason!: string;
}

export class RejectTransferDto {
  @IsOptional()
  @IsString()
  reason?: string;
}

export class MergeDuplicatesDto {
  @IsUUID()
  keepLeadId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  dropLeadIds!: string[];
}

export class CreateLeadDto {
  @IsString()
  @MinLength(2)
  customerName!: string;

  @IsString()
  @MinLength(8)
  phone!: string;

  @IsOptional()
  @IsString()
  sourceName?: string;

  @IsOptional()
  @IsString()
  gender?: string;

  @IsOptional()
  @IsString()
  provinceName?: string;

  @IsOptional()
  @IsString()
  diseaseName?: string;

  @IsOptional()
  @IsString()
  conditionName?: string;

  @IsOptional()
  @IsString()
  facebookUrl?: string;

  @IsOptional()
  @IsString()
  rawNote?: string;

  @IsOptional()
  @IsString()
  countryCode?: string;

  @IsOptional()
  @IsString()
  districtName?: string;

  @IsOptional()
  @IsString()
  wardName?: string;

  @IsOptional()
  @IsString()
  addressDetail?: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsUUID()
  pageStaffId?: string;

  @IsOptional()
  @IsUUID()
  assignedCvtvId?: string;

  @IsOptional()
  @IsString()
  dataDate?: string;
}
