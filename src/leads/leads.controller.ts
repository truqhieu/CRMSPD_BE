import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { CurrentUser, RequirePermissions } from '../auth/decorators';
import { Permission } from '../auth/permissions';
import type { AuthUserPayload } from '../auth/types';
import {
  AssignLeadDto,
  CreateLeadDto,
  MergeDuplicatesDto,
  RejectTransferDto,
  TransferLeadDto,
} from './dto/lead.dto';
import {
  ConfirmAppointmentDto,
  CreateInteractionDto,
  PurchaseResultDto,
  RescheduleDto,
} from './dto/interaction.dto';
import { LeadsService } from './leads.service';

@Controller('leads')
export class LeadsController {
  constructor(private readonly leadsService: LeadsService) {}

  @Get()
  @RequirePermissions(Permission.LEADS_VIEW_ASSIGNED)
  list(
    @CurrentUser() user: AuthUserPayload,
    @Query('search') search?: string,
    @Query('sourceName') sourceName?: string,
    @Query('tagCode') tagCode?: string,
    @Query('cvtvId') cvtvId?: string,
    @Query('pageStaffId') pageStaffId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('purchaseStatus') purchaseStatus?: string,
    @Query('appointmentStatus') appointmentStatus?: string,
    @Query('unassignedOnly') unassignedOnly?: string,
    @Query('duplicateOnly') duplicateOnly?: string,
    @Query('waitingTbpOnly') waitingTbpOnly?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.leadsService.list(user, {
      search,
      sourceName,
      tagCode,
      cvtvId,
      pageStaffId,
      dateFrom,
      dateTo,
      purchaseStatus,
      appointmentStatus,
      unassignedOnly,
      duplicateOnly,
      waitingTbpOnly,
      page,
      pageSize,
    });
  }

  @Get('filter-options')
  @RequirePermissions(Permission.LEADS_VIEW_ASSIGNED)
  filterOptions(@CurrentUser() user: AuthUserPayload) {
    return this.leadsService.filterOptions(user);
  }

  @Get('pending-transfers')
  @RequirePermissions(Permission.LEADS_TRANSFER_APPROVE)
  pendingTransfers(@CurrentUser() user: AuthUserPayload) {
    return this.leadsService.listPendingTransfers(user);
  }

  @Get('duplicate-groups')
  @RequirePermissions(Permission.LEADS_MERGE_DUPLICATE)
  duplicateGroups(@CurrentUser() user: AuthUserPayload) {
    return this.leadsService.listDuplicateGroups(user);
  }

  @Post('merge-duplicates')
  @RequirePermissions(Permission.LEADS_MERGE_DUPLICATE)
  mergeDuplicates(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: MergeDuplicatesDto,
  ) {
    return this.leadsService.mergeDuplicates(
      user,
      dto.keepLeadId,
      dto.dropLeadIds,
    );
  }

  @Get(':id')
  @RequirePermissions(Permission.LEADS_VIEW_ASSIGNED)
  getOne(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.leadsService.getOne(user, id);
  }

  @Get(':id/duplicates')
  @RequirePermissions(Permission.LEADS_VIEW_ASSIGNED)
  duplicates(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.leadsService.getDuplicates(user, id);
  }

  @Get(':id/interactions')
  @RequirePermissions(Permission.LEADS_VIEW_ASSIGNED)
  listInteractions(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
  ) {
    return this.leadsService.listInteractions(user, id);
  }

  @Post()
  @RequirePermissions(Permission.LEADS_ASSIGN)
  create(@CurrentUser() user: AuthUserPayload, @Body() dto: CreateLeadDto) {
    return this.leadsService.create(user, dto);
  }

  @Post(':id/assign')
  @RequirePermissions(Permission.LEADS_ASSIGN)
  assign(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: AssignLeadDto,
  ) {
    return this.leadsService.assign(user, id, dto);
  }

  @Post(':id/transfer')
  @RequirePermissions(Permission.LEADS_TRANSFER)
  transfer(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: TransferLeadDto,
  ) {
    return this.leadsService.transfer(user, id, dto);
  }

  @Post(':id/transfer/approve')
  @RequirePermissions(Permission.LEADS_TRANSFER_APPROVE)
  approveTransfer(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
  ) {
    return this.leadsService.approveTransfer(user, id);
  }

  @Post(':id/transfer/reject')
  @RequirePermissions(Permission.LEADS_TRANSFER_APPROVE)
  rejectTransfer(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: RejectTransferDto,
  ) {
    return this.leadsService.rejectTransfer(user, id, dto.reason);
  }

  @Post(':id/interactions')
  @RequirePermissions(Permission.INTERACTIONS_WRITE)
  createInteraction(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: CreateInteractionDto,
  ) {
    return this.leadsService.createInteraction(user, id, dto);
  }

  @Post(':id/confirm-appointment')
  @RequirePermissions(Permission.APPOINTMENTS_CONFIRM)
  confirmAppointment(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: ConfirmAppointmentDto,
  ) {
    return this.leadsService.confirmAppointment(user, id, dto);
  }

  @Post(':id/purchase-result')
  @RequirePermissions(Permission.PURCHASE_WRITE)
  purchaseResult(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: PurchaseResultDto,
  ) {
    return this.leadsService.setPurchaseResult(user, id, dto);
  }

  @Post(':id/reschedule')
  @RequirePermissions(Permission.APPOINTMENTS_CONFIRM)
  reschedule(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: RescheduleDto,
  ) {
    return this.leadsService.reschedule(user, id, dto);
  }
}
