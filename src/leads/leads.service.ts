import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  AppointmentStatus,
  AssignmentApprovalStatus,
  AssignmentKind,
  Prisma,
  PurchaseStatus,
  RoleCode,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUserPayload } from '../auth/types';
import { Permission, userHasPermission, userHasRole } from '../auth/permissions';
import { AssignLeadDto, AssignModeDto, CreateLeadDto, TransferLeadDto } from './dto/lead.dto';
import {
  ConfirmAppointmentDto,
  CreateInteractionDto,
  PurchaseResultDto,
  RescheduleDto,
} from './dto/interaction.dto';
import {
  CANCEL_REASONS,
  CHANNEL_SOURCES,
  DISEASE_OPTIONS,
  LEAD_TAG_OPTIONS,
  NO_PURCHASE_REASONS,
  PRODUCTS,
  PROVINCE_OPTIONS,
} from './lead-catalog';
import { maskPhone, normalizePhone } from './phone.util';

function truncateText(value: string | null | undefined, max: number) {
  if (!value) return value ?? null;
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1)}…`;
}

export type LeadListQuery = {
  search?: string;
  sourceName?: string;
  tagCode?: string;
  cvtvId?: string;
  pageStaffId?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: string;
  pageSize?: string;
  purchaseStatus?: string;
  appointmentStatus?: string;
  unassignedOnly?: string;
  duplicateOnly?: string;
  waitingTbpOnly?: string;
};

/** TTL cache list — DB Supabase ở xa (RTT cao), cache ngắn để lướt trang/reload nhanh */
const LIST_CACHE_TTL_MS = 20_000;
const LIST_CACHE_MAX_ENTRIES = 300;

@Injectable()
export class LeadsService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService) {}

  private filterOptionsCache = new Map<string, { data: any; expiresAt: number }>();
  private listCache = new Map<string, { data: any; expiresAt: number }>();

  onModuleInit() {
    // Warm pool + TLS tới Supabase ngay khi BE start — request đầu không phải chờ mở kết nối
    void Promise.all([
      this.prisma.lead.count({ where: { duplicateOfLeadId: null } }),
      this.prisma.lead.findMany({
        where: { duplicateOfLeadId: null },
        take: 1,
        select: { id: true },
      }),
    ]).catch(() => undefined);
  }

  /** Gọi ở mọi thao tác ghi để list không trả dữ liệu cũ */
  private invalidateListCache() {
    this.listCache.clear();
  }

  async filterOptions(user: AuthUserPayload) {
    const scopeKey = userHasPermission(
      user.roleCode,
      user.extraRoles ?? [],
      Permission.LEADS_VIEW_ALL,
    )
      ? 'all'
      : userHasRole(user.roleCode, user.extraRoles ?? [], RoleCode.CSKH_PAGE)
        ? `page:${user.id}`
        : `cvtv:${user.id}`;

    const now = Date.now();
    const cached = this.filterOptionsCache.get(scopeKey);
    if (cached && cached.expiresAt > now) {
      return cached.data;
    }

    const scope = this.scopeWhere(user);

    const [pageStaffs, distinctSources] = await Promise.all([
      this.prisma.user.findMany({
        where: {
          OR: [
            { roleCode: RoleCode.CSKH_PAGE },
            { extraRoles: { has: RoleCode.CSKH_PAGE } },
          ],
          isActive: true,
        },
        orderBy: { fullName: 'asc' },
        select: { id: true, fullName: true },
        take: 100,
      }),
      this.prisma.lead.groupBy({
        by: ['sourceName'],
        where: { ...scope, sourceName: { not: null }, duplicateOfLeadId: null },
        orderBy: { sourceName: 'asc' },
        take: 50,
      }),
    ]);

    const fromDb = distinctSources
      .map((r) => r.sourceName)
      .filter((s): s is string => Boolean(s));

    const result = {
      sources: Array.from(new Set([...CHANNEL_SOURCES, ...fromDb])),
      pageStaffs,
      tags: LEAD_TAG_OPTIONS.map((t) => ({ code: t.code, name: t.name })),
      purchaseStatuses: [
        { value: PurchaseStatus.UNKNOWN, label: 'Chưa rõ mua' },
        { value: PurchaseStatus.PURCHASED, label: 'Đã mua' },
        { value: PurchaseStatus.NOT_PURCHASED, label: 'Không mua' },
      ],
      appointmentStatuses: [
        { value: 'PENDING', label: 'Chờ hẹn / chưa đến' },
        { value: 'SUCCESS', label: 'Đã đến' },
        { value: 'CANCELLED', label: 'Hủy hẹn' },
      ],
      cancelReasons: [...CANCEL_REASONS],
      noPurchaseReasons: [...NO_PURCHASE_REASONS],
      products: [...PRODUCTS],
      diseases: [...DISEASE_OPTIONS],
      provinces: [...PROVINCE_OPTIONS],
    };

    this.filterOptionsCache.set(scopeKey, { data: result, expiresAt: now + 60_000 });
    return result;
  }

  async list(user: AuthUserPayload, query: LeadListQuery) {
    const cacheKey = `${user.id}:${JSON.stringify(query)}`;
    const cached = this.listCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    const and: Prisma.LeadWhereInput[] = [
      this.scopeWhere(user),
      { duplicateOfLeadId: null },
    ];

    if (query.unassignedOnly === '1' || query.cvtvId === '__unassigned__') {
      and.push({ assignedCvtvId: null, isDuplicate: false });
    } else if (query.cvtvId?.trim()) {
      and.push({ assignedCvtvId: query.cvtvId.trim() });
    }

    if (query.pageStaffId?.trim()) {
      and.push({ pageStaffId: query.pageStaffId.trim() });
    }

    if (query.duplicateOnly === '1') {
      and.push({ isDuplicate: true });
    }

    if (query.waitingTbpOnly === '1') {
      and.push({ pendingTransferToId: { not: null } });
    }

    if (query.sourceName?.trim()) {
      and.push({ sourceName: query.sourceName.trim() });
    }

    if (query.tagCode?.trim()) {
      and.push({ currentTagCode: query.tagCode.trim() });
    }

    if (query.purchaseStatus?.trim()) {
      const status = query.purchaseStatus.trim() as PurchaseStatus;
      if (Object.values(PurchaseStatus).includes(status)) {
        and.push({ purchaseStatus: status });
      }
    }

    if (query.appointmentStatus?.trim()) {
      const status = query.appointmentStatus.trim() as AppointmentStatus;
      if (Object.values(AppointmentStatus).includes(status)) {
        and.push({ appointmentStatus: status });
      }
    }

    const dateFilter: Prisma.DateTimeFilter = {};
    if (query.dateFrom?.trim()) {
      const from = new Date(query.dateFrom.trim());
      if (!Number.isNaN(from.getTime())) {
        from.setHours(0, 0, 0, 0);
        dateFilter.gte = from;
      }
    }
    if (query.dateTo?.trim()) {
      const to = new Date(query.dateTo.trim());
      if (!Number.isNaN(to.getTime())) {
        to.setHours(23, 59, 59, 999);
        dateFilter.lte = to;
      }
    }
    if (Object.keys(dateFilter).length) {
      and.push({ dataDate: dateFilter });
    }

    if (query.search?.trim()) {
      const q = query.search.trim();
      const norm = normalizePhone(q);

      if (norm.length >= 8) {
        // SĐT gần đủ → dùng prefix index (nhanh hơn contains)
        and.push({
          OR: [
            { phones: { some: { normalizedPhone: { startsWith: norm } } } },
            { customerName: { contains: q, mode: 'insensitive' } },
          ],
        });
      } else if (norm.length >= 3) {
        and.push({
          OR: [
            { phones: { some: { normalizedPhone: { contains: norm } } } },
            { customerName: { contains: q, mode: 'insensitive' } },
          ],
        });
      } else {
        and.push({
          OR: [
            { customerName: { contains: q, mode: 'insensitive' } },
            { sourceName: { contains: q, mode: 'insensitive' } },
            { provinceName: { contains: q, mode: 'insensitive' } },
            { diseaseName: { contains: q, mode: 'insensitive' } },
          ],
        });
      }
    }

    const where: Prisma.LeadWhereInput = { AND: and };

    const pageRaw = Number.parseInt(query.page ?? '1', 10);
    const sizeRaw = Number.parseInt(query.pageSize ?? '6', 10);
    const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
    const pageSize = Math.min(
      100,
      Math.max(1, Number.isFinite(sizeRaw) && sizeRaw > 0 ? sizeRaw : 6),
    );
    const skip = (page - 1) * pageSize;

    const [total, rows] = await Promise.all([
      this.prisma.lead.count({ where }),
      this.prisma.lead.findMany({
        where,
        orderBy: [{ dataDate: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: pageSize,
        select: {
          id: true,
          customerName: true,
          countryCode: true,
          gender: true,
          sourceName: true,
          dataDate: true,
          provinceName: true,
          diseaseName: true,
          conditionName: true,
          facebookUrl: true,
          email: true,
          rawNote: true,
          wardName: true,
          addressDetail: true,
          currentTagName: true,
          currentTagCode: true,
          lastConsultNote: true,
          appointmentAt: true,
          appointmentStatus: true,
          purchaseStatus: true,
          isDuplicate: true,
          isTransferred: true,
          pendingTransferToId: true,
          pendingTransferReason: true,
          pageStaff: { select: { id: true, fullName: true } },
          assignedCvtv: { select: { id: true, fullName: true } },
          phones: {
            where: { isPrimary: true },
            take: 1,
            select: { normalizedPhone: true },
          },
        },
      }),
    ]);

    const showFull = userHasPermission(
      user.roleCode,
      user.extraRoles ?? [],
      Permission.PHONE_VIEW_FULL,
    );
    const items = rows.map((r) =>
      this.toListItem(
        {
          ...r,
          districtName: null,
          cancelReason: null,
          noPurchaseReason: null,
          rawNote: truncateText(r.rawNote, 160),
          lastConsultNote: truncateText(r.lastConsultNote, 160),
          assignedCvtv: r.assignedCvtv
            ? { ...r.assignedCvtv, skillLines: [] }
            : null,
        },
        showFull,
      ),
    );

    const result = { items, total, page, pageSize };
    if (this.listCache.size >= LIST_CACHE_MAX_ENTRIES) this.listCache.clear();
    this.listCache.set(cacheKey, {
      data: result,
      expiresAt: Date.now() + LIST_CACHE_TTL_MS,
    });
    return result;
  }

  async getOne(user: AuthUserPayload, id: string) {
    const lead = await this.prisma.lead.findUnique({
      where: { id },
      include: {
        pageStaff: { select: { id: true, fullName: true } },
        assignedCvtv: { select: { id: true, fullName: true, skillLines: true } },
        phones: true,
        assignments: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          include: {
            fromCvtv: { select: { id: true, fullName: true } },
            toCvtv: { select: { id: true, fullName: true } },
            createdBy: { select: { id: true, fullName: true } },
          },
        },
      },
    });
    if (!lead) throw new NotFoundException('Không tìm thấy lead');
    this.assertCanView(user, lead);
    const showFull = userHasPermission(user.roleCode, user.extraRoles ?? [], Permission.PHONE_VIEW_FULL);
    return {
      ...this.toListItem(lead, showFull),
      assignments: lead.assignments,
      phones: lead.phones.map((p) => ({
        id: p.id,
        phone: showFull ? p.normalizedPhone : maskPhone(p.normalizedPhone),
        isPrimary: p.isPrimary,
      })),
    };
  }

  async create(user: AuthUserPayload, dto: CreateLeadDto) {
    const normalized = normalizePhone(dto.phone);
    if (normalized.length < 9) {
      throw new BadRequestException('SĐT không hợp lệ');
    }

    const dup = await this.prisma.leadPhone.findFirst({
      where: { normalizedPhone: normalized },
      include: { lead: true },
    });

    const lead = await this.prisma.lead.create({
      data: {
        pageStaffId: dto.pageStaffId ?? (userHasRole(user.roleCode, user.extraRoles ?? [], RoleCode.CSKH_PAGE) ? user.id : null),
        assignedCvtvId: dto.assignedCvtvId ?? null,
        sourceName: dto.sourceName ?? 'TikTok',
        sourceCode: 'MANUAL',
        dataDate: dto.dataDate ? new Date(dto.dataDate) : new Date(),
        customerName: dto.customerName.trim(),
        countryCode: dto.countryCode ?? '+84',
        gender: dto.gender,
        provinceName: dto.provinceName,
        districtName: dto.districtName,
        wardName: dto.wardName,
        addressDetail: dto.addressDetail,
        diseaseName: dto.diseaseName,
        conditionName: dto.conditionName,
        facebookUrl: dto.facebookUrl,
        email: dto.email,
        rawNote: dto.rawNote,
        currentTagCode: 'POTENTIAL',
        currentTagName: 'Tiềm năng',
        isDuplicate: Boolean(dup),
        duplicateOfLeadId: dup?.leadId ?? null,
        phones: {
          create: {
            rawPhone: dto.phone,
            normalizedPhone: normalized,
            isPrimary: true,
          },
        },
      },
      include: {
        pageStaff: { select: { id: true, fullName: true } },
        assignedCvtv: { select: { id: true, fullName: true, skillLines: true } },
        phones: { where: { isPrimary: true }, take: 1 },
      },
    });

    if (dup) {
      await this.prisma.lead.update({
        where: { id: dup.leadId },
        data: { isDuplicate: true },
      });
    }

    this.invalidateListCache();
    const showFull = userHasPermission(user.roleCode, user.extraRoles ?? [], Permission.PHONE_VIEW_FULL);
    return this.toListItem(lead, showFull);
  }

  async assign(user: AuthUserPayload, leadId: string, dto: AssignLeadDto) {
    // Chạy song song — DB ở xa nên mỗi lượt chờ tuần tự đều đắt
    const [lead, toCvtvId] = await Promise.all([
      this.requireLead(leadId),
      this.resolveAssignTarget(dto),
    ]);
    this.assertCanView(user, lead);
    if (lead.isDuplicate) {
      throw new UnprocessableEntityException('Lead trùng SĐT — cần Admin gộp trước khi phân');
    }
    if (lead.assignedCvtvId) {
      throw new BadRequestException('Lead đã có CVTV — dùng Đổi CVTV');
    }

    await this.prisma.$transaction([
      this.prisma.lead.update({
        where: { id: leadId },
        data: { assignedCvtvId: toCvtvId, isTransferred: false },
      }),
      this.prisma.leadAssignmentLog.create({
        data: {
          leadId,
          kind: AssignmentKind.ASSIGN,
          toCvtvId,
          reason: dto.reason,
          mode: dto.mode,
          approvalStatus: AssignmentApprovalStatus.NONE,
          createdById: user.id,
        },
      }),
    ]);

    this.invalidateListCache();
    // FE chỉ cần biết thành công rồi tự refetch — bỏ getOne để tiết kiệm 1 query nặng
    return { success: true };
  }

  async transfer(user: AuthUserPayload, leadId: string, dto: TransferLeadDto) {
    const [lead, toCvtv] = await Promise.all([
      this.requireLead(leadId),
      this.prisma.user.findFirst({
        where: { id: dto.toCvtvId, roleCode: RoleCode.CVTV, isActive: true },
      }),
    ]);
    this.assertCanView(user, lead);
    if (lead.isDuplicate) {
      throw new UnprocessableEntityException('Lead trùng SĐT — cần Admin gộp trước khi đổi CVTV');
    }
    if (!lead.assignedCvtvId) {
      throw new BadRequestException('Lead chưa có CVTV — dùng Phân CVTV');
    }
    if (lead.assignedCvtvId === dto.toCvtvId) {
      throw new BadRequestException('CVTV mới trùng CVTV hiện tại');
    }
    if (lead.pendingTransferToId) {
      throw new BadRequestException('Đang chờ TBP duyệt đổi CVTV');
    }
    if (!toCvtv) throw new BadRequestException('CVTV không hợp lệ');

    const needsApproval = lead.purchaseStatus === PurchaseStatus.PURCHASED;

    if (needsApproval) {
      await this.prisma.$transaction([
        this.prisma.lead.update({
          where: { id: leadId },
          data: {
            pendingTransferToId: dto.toCvtvId,
            pendingTransferReason: dto.reason,
          },
        }),
        this.prisma.leadAssignmentLog.create({
          data: {
            leadId,
            kind: AssignmentKind.TRANSFER,
            fromCvtvId: lead.assignedCvtvId,
            toCvtvId: dto.toCvtvId,
            reason: dto.reason,
            approvalStatus: AssignmentApprovalStatus.PENDING,
            createdById: user.id,
          },
        }),
      ]);
      this.invalidateListCache();
      return { success: true, pendingApproval: true };
    }

    await this.prisma.$transaction([
      this.prisma.lead.update({
        where: { id: leadId },
        data: {
          assignedCvtvId: dto.toCvtvId,
          isTransferred: true,
          pendingTransferToId: null,
          pendingTransferReason: null,
        },
      }),
      this.prisma.leadAssignmentLog.create({
        data: {
          leadId,
          kind: AssignmentKind.TRANSFER,
          fromCvtvId: lead.assignedCvtvId,
          toCvtvId: dto.toCvtvId,
          reason: dto.reason,
          approvalStatus: AssignmentApprovalStatus.NONE,
          createdById: user.id,
        },
      }),
    ]);

    this.invalidateListCache();
    return { success: true, pendingApproval: false };
  }

  async getDuplicates(user: AuthUserPayload, leadId: string) {
    // Cache chung với list — invalidateListCache() xóa cả hai khi có thao tác ghi
    const cacheKey = `dup:${user.id}:${leadId}`;
    const cached = this.listCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    const [lead, phone] = await Promise.all([
      this.requireLead(leadId),
      this.prisma.leadPhone.findFirst({
        where: { leadId, isPrimary: true },
      }),
    ]);
    this.assertCanView(user, lead);
    if (!phone) return { items: [] };

    const phones = await this.prisma.leadPhone.findMany({
      where: {
        normalizedPhone: phone.normalizedPhone,
        lead: { duplicateOfLeadId: null },
      },
      include: {
        lead: {
          include: {
            assignedCvtv: { select: { id: true, fullName: true } },
            pageStaff: { select: { id: true, fullName: true } },
          },
        },
      },
    });

    const showFull = userHasPermission(user.roleCode, user.extraRoles ?? [], Permission.PHONE_VIEW_FULL);
    const result = {
      normalizedPhone: phone.normalizedPhone,
      items: phones.map((p) => ({
        leadId: p.leadId,
        customerName: p.lead.customerName,
        cvtv: p.lead.assignedCvtv?.fullName ?? null,
        pageStaff: p.lead.pageStaff?.fullName ?? null,
        tag: p.lead.currentTagName,
        isDuplicate: p.lead.isDuplicate,
        purchaseStatus: p.lead.purchaseStatus,
      })),
    };
    this.listCache.set(cacheKey, {
      data: result,
      expiresAt: Date.now() + LIST_CACHE_TTL_MS,
    });
    return result;
  }

  async listPendingTransfers(user: AuthUserPayload) {
    if (
      !userHasPermission(
        user.roleCode,
        user.extraRoles ?? [],
        Permission.LEADS_TRANSFER_APPROVE,
      )
    ) {
      throw new ForbiddenException('Không có quyền duyệt đổi CVTV');
    }

    const rows = await this.prisma.lead.findMany({
      where: {
        pendingTransferToId: { not: null },
        duplicateOfLeadId: null,
      },
      orderBy: { updatedAt: 'desc' },
      take: 50,
      select: {
        id: true,
        customerName: true,
        pendingTransferToId: true,
        pendingTransferReason: true,
        purchaseStatus: true,
        assignedCvtv: { select: { id: true, fullName: true } },
        phones: {
          where: { isPrimary: true },
          take: 1,
          select: { normalizedPhone: true },
        },
      },
    });

    const targetIds = Array.from(
      new Set(rows.map((r) => r.pendingTransferToId).filter(Boolean) as string[]),
    );
    const targets = targetIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: targetIds } },
          select: { id: true, fullName: true },
        })
      : [];
    const targetMap = new Map(targets.map((t) => [t.id, t]));

    const showFull = userHasPermission(
      user.roleCode,
      user.extraRoles ?? [],
      Permission.PHONE_VIEW_FULL,
    );

    return rows.map((r) => {
      const phone = r.phones[0]?.normalizedPhone ?? '';
      const target = r.pendingTransferToId
        ? targetMap.get(r.pendingTransferToId)
        : undefined;
      return {
        id: r.id,
        customerName: r.customerName,
        phone: showFull ? phone : maskPhone(phone),
        currentCvtv: r.assignedCvtv,
        targetCvtv: target ?? null,
        reason: r.pendingTransferReason,
        purchaseStatus: r.purchaseStatus,
      };
    });
  }

  async approveTransfer(user: AuthUserPayload, leadId: string) {
    if (
      !userHasPermission(
        user.roleCode,
        user.extraRoles ?? [],
        Permission.LEADS_TRANSFER_APPROVE,
      )
    ) {
      throw new ForbiddenException('Không có quyền duyệt đổi CVTV');
    }

    const [lead, pendingLog] = await Promise.all([
      this.requireLead(leadId),
      this.prisma.leadAssignmentLog.findFirst({
        where: {
          leadId,
          kind: AssignmentKind.TRANSFER,
          approvalStatus: AssignmentApprovalStatus.PENDING,
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    if (!lead.pendingTransferToId) {
      throw new BadRequestException('Lead không có yêu cầu đổi CVTV đang chờ');
    }

    await this.prisma.$transaction([
      this.prisma.lead.update({
        where: { id: leadId },
        data: {
          assignedCvtvId: lead.pendingTransferToId,
          isTransferred: true,
          pendingTransferToId: null,
          pendingTransferReason: null,
        },
      }),
      ...(pendingLog
        ? [
            this.prisma.leadAssignmentLog.update({
              where: { id: pendingLog.id },
              data: {
                approvalStatus: AssignmentApprovalStatus.APPROVED,
                approvedById: user.id,
                approvedAt: new Date(),
              },
            }),
          ]
        : []),
    ]);

    this.invalidateListCache();
    return { success: true };
  }

  async rejectTransfer(user: AuthUserPayload, leadId: string, reason?: string) {
    if (
      !userHasPermission(
        user.roleCode,
        user.extraRoles ?? [],
        Permission.LEADS_TRANSFER_APPROVE,
      )
    ) {
      throw new ForbiddenException('Không có quyền duyệt đổi CVTV');
    }

    const [lead, pendingLog] = await Promise.all([
      this.requireLead(leadId),
      this.prisma.leadAssignmentLog.findFirst({
        where: {
          leadId,
          kind: AssignmentKind.TRANSFER,
          approvalStatus: AssignmentApprovalStatus.PENDING,
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    if (!lead.pendingTransferToId) {
      throw new BadRequestException('Lead không có yêu cầu đổi CVTV đang chờ');
    }

    await this.prisma.$transaction([
      this.prisma.lead.update({
        where: { id: leadId },
        data: {
          pendingTransferToId: null,
          pendingTransferReason: null,
        },
      }),
      ...(pendingLog
        ? [
            this.prisma.leadAssignmentLog.update({
              where: { id: pendingLog.id },
              data: {
                approvalStatus: AssignmentApprovalStatus.REJECTED,
                approvedById: user.id,
                approvedAt: new Date(),
                reason: reason
                  ? `${pendingLog.reason ?? ''} | Từ chối: ${reason}`.trim()
                  : pendingLog.reason,
              },
            }),
          ]
        : []),
    ]);

    this.invalidateListCache();
    return { success: true };
  }

  async mergeDuplicates(
    user: AuthUserPayload,
    keepLeadId: string,
    dropLeadIds: string[],
  ) {
    if (
      !userHasPermission(
        user.roleCode,
        user.extraRoles ?? [],
        Permission.LEADS_MERGE_DUPLICATE,
      )
    ) {
      throw new ForbiddenException('Không có quyền gộp trùng SĐT');
    }

    const dropIds = Array.from(new Set(dropLeadIds.filter((id) => id !== keepLeadId)));
    if (!dropIds.length) {
      throw new BadRequestException('Thiếu lead cần gộp (drop)');
    }

    // Gom toàn bộ lead + SĐT trong 2 query song song thay vì N+1 query tuần tự
    const allIds = [keepLeadId, ...dropIds];
    const [allLeads, primaryPhones] = await Promise.all([
      this.prisma.lead.findMany({ where: { id: { in: allIds } } }),
      this.prisma.leadPhone.findMany({
        where: { leadId: { in: allIds }, isPrimary: true },
      }),
    ]);

    const keep = allLeads.find((l) => l.id === keepLeadId);
    if (!keep) throw new NotFoundException('Không tìm thấy lead');
    const drops = allLeads.filter((l) => l.id !== keepLeadId);
    if (drops.length !== dropIds.length) {
      throw new NotFoundException('Một số lead không tồn tại');
    }

    const phoneByLead = new Map(primaryPhones.map((p) => [p.leadId, p]));
    const keepPhone = phoneByLead.get(keepLeadId);
    if (!keepPhone) {
      throw new BadRequestException('Lead giữ lại không có SĐT');
    }

    for (const drop of drops) {
      const dropPhone = phoneByLead.get(drop.id);
      if (!dropPhone || dropPhone.normalizedPhone !== keepPhone.normalizedPhone) {
        throw new BadRequestException('Chỉ gộp được lead cùng SĐT');
      }
    }

    await this.prisma.$transaction([
      this.prisma.lead.update({
        where: { id: keepLeadId },
        data: {
          isDuplicate: false,
          duplicateOfLeadId: null,
        },
      }),
      ...drops.map((d) =>
        this.prisma.lead.update({
          where: { id: d.id },
          data: {
            isDuplicate: true,
            duplicateOfLeadId: keepLeadId,
            assignedCvtvId: null,
            pendingTransferToId: null,
            pendingTransferReason: null,
            currentTagCode: 'MERGED',
            currentTagName: 'Đã gộp',
          },
        }),
      ),
    ]);

    this.filterOptionsCache.clear();
    this.invalidateListCache();
    return { success: true };
  }

  async listDuplicateGroups(user: AuthUserPayload) {
    if (
      !userHasPermission(
        user.roleCode,
        user.extraRoles ?? [],
        Permission.LEADS_MERGE_DUPLICATE,
      )
    ) {
      throw new ForbiddenException('Không có quyền xem hàng đợi trùng');
    }

    const dups = await this.prisma.lead.findMany({
      where: {
        isDuplicate: true,
        duplicateOfLeadId: null,
      },
      take: 100,
      select: {
        phones: {
          where: { isPrimary: true },
          take: 1,
          select: { normalizedPhone: true },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const phoneSet = Array.from(
      new Set(
        dups
          .map((d) => d.phones[0]?.normalizedPhone)
          .filter((p): p is string => Boolean(p)),
      ),
    );

    if (!phoneSet.length) return { groups: [] };

    const phones = await this.prisma.leadPhone.findMany({
      where: {
        normalizedPhone: { in: phoneSet },
        isPrimary: true,
      },
      select: {
        normalizedPhone: true,
        lead: {
          select: {
            id: true,
            customerName: true,
            currentTagName: true,
            purchaseStatus: true,
            isDuplicate: true,
            duplicateOfLeadId: true,
            lastConsultNote: true,
            assignedCvtv: { select: { fullName: true } },
            pageStaff: { select: { fullName: true } },
          },
        },
      },
    });

    const byPhone = new Map<string, typeof phones>();
    for (const p of phones) {
      const list = byPhone.get(p.normalizedPhone) ?? [];
      list.push(p);
      byPhone.set(p.normalizedPhone, list);
    }

    const showFull = userHasPermission(
      user.roleCode,
      user.extraRoles ?? [],
      Permission.PHONE_VIEW_FULL,
    );

    const groups = [];
    for (const [normalizedPhone, rows] of byPhone) {
      const items = rows
        .filter((p) => !p.lead.duplicateOfLeadId)
        .map((p) => ({
          leadId: p.lead.id,
          customerName: p.lead.customerName,
          cvtv: p.lead.assignedCvtv?.fullName ?? null,
          pageStaff: p.lead.pageStaff?.fullName ?? null,
          tag: p.lead.currentTagName,
          purchaseStatus: p.lead.purchaseStatus,
          isDuplicate: p.lead.isDuplicate,
          hasConsult: Boolean(p.lead.lastConsultNote),
        }));

      if (items.length < 2) continue;
      groups.push({
        normalizedPhone: maskPhone(normalizedPhone),
        normalizedPhoneFull: showFull ? normalizedPhone : maskPhone(normalizedPhone),
        items,
        seedCount: items.filter((i) => i.isDuplicate).length,
      });
    }

    return { groups };
  }

  /* ─── CVTV Interactions ─── */

  async createInteraction(
    user: AuthUserPayload,
    leadId: string,
    dto: CreateInteractionDto,
  ) {
    const lead = await this.requireLead(leadId);
    this.assertCanView(user, lead);

    const leadUpdate: Prisma.LeadUpdateInput = {
      lastConsultNote: dto.note ?? lead.lastConsultNote,
    };

    // Update lead tag if provided
    if (dto.tagCode) {
      const tag = LEAD_TAG_OPTIONS.find((t) => t.code === dto.tagCode);
      leadUpdate.currentTagCode = dto.tagCode;
      leadUpdate.currentTagName = dto.tagName ?? tag?.name ?? dto.tagCode;
    }

    // Update disease if provided
    if (dto.diseaseName) {
      leadUpdate.diseaseName = dto.diseaseName;
    }

    if (dto.conditionName !== undefined) {
      leadUpdate.conditionName = dto.conditionName;
    }

    if (dto.provinceName !== undefined) {
      leadUpdate.provinceName = dto.provinceName;
    }

    if (dto.wardName !== undefined) {
      leadUpdate.wardName = dto.wardName;
    }

    if (dto.addressDetail !== undefined) {
      leadUpdate.addressDetail = dto.addressDetail;
    }

    // Set appointment if provided
    if (dto.appointmentDate) {
      leadUpdate.appointmentAt = new Date(dto.appointmentDate);
      leadUpdate.appointmentStatus = AppointmentStatus.PENDING;
    }

    const [interaction] = await this.prisma.$transaction([
      this.prisma.interaction.create({
        data: {
          leadId,
          method: dto.method,
          contactUserId: user.id,
          diseaseName: dto.diseaseName,
          tagCode: dto.tagCode,
          tagName: dto.tagName,
          note: dto.note,
          appointmentDate: dto.appointmentDate
            ? new Date(dto.appointmentDate)
            : null,
          appointmentTime: dto.appointmentTime,
        },
        include: {
          contactUser: { select: { id: true, fullName: true } },
        },
      }),
      this.prisma.lead.update({
        where: { id: leadId },
        data: leadUpdate,
      }),
    ]);

    this.invalidateListCache();
    return interaction;
  }

  async listInteractions(user: AuthUserPayload, leadId: string) {
    const lead = await this.requireLead(leadId);
    this.assertCanView(user, lead);

    return this.prisma.interaction.findMany({
      where: { leadId },
      orderBy: { createdAt: 'desc' },
      include: {
        contactUser: { select: { id: true, fullName: true } },
      },
    });
  }

  async confirmAppointment(
    user: AuthUserPayload,
    leadId: string,
    dto: ConfirmAppointmentDto,
  ) {
    const lead = await this.requireLead(leadId);
    this.assertCanView(user, lead);

    const status = dto.status as AppointmentStatus;
    if (!Object.values(AppointmentStatus).includes(status)) {
      throw new BadRequestException('Trạng thái hẹn không hợp lệ');
    }

    const data: Prisma.LeadUpdateInput = {
      appointmentStatus: status,
    };

    if (status === AppointmentStatus.CANCELLED) {
      if (!dto.cancelReason?.trim()) {
        throw new BadRequestException('Hủy lịch bắt buộc chọn lý do');
      }
      data.cancelReason = dto.cancelReason.trim();
    }

    // Auto-update tag based on appointment status
    if (status === AppointmentStatus.SUCCESS) {
      data.currentTagCode = 'APPOINTMENT';
      data.currentTagName = 'Hẹn lịch';
    }

    const updated = await this.prisma.lead.update({
      where: { id: leadId },
      data,
      include: {
        pageStaff: { select: { id: true, fullName: true } },
        assignedCvtv: { select: { id: true, fullName: true, skillLines: true } },
        phones: { where: { isPrimary: true }, take: 1 },
      },
    });

    this.invalidateListCache();
    const showFull = userHasPermission(user.roleCode, user.extraRoles ?? [], Permission.PHONE_VIEW_FULL);
    return this.toListItem(updated, showFull);
  }

  async setPurchaseResult(
    user: AuthUserPayload,
    leadId: string,
    dto: PurchaseResultDto,
  ) {
    const lead = await this.requireLead(leadId);
    this.assertCanView(user, lead);

    const status = dto.purchaseStatus as PurchaseStatus;
    if (!Object.values(PurchaseStatus).includes(status)) {
      throw new BadRequestException('Trạng thái mua không hợp lệ');
    }

    const data: Prisma.LeadUpdateInput = {
      purchaseStatus: status,
    };

    if (status === PurchaseStatus.PURCHASED) {
      data.currentTagCode = 'PURCHASED';
      data.currentTagName = 'Đã mua';
    } else if (status === PurchaseStatus.NOT_PURCHASED) {
      if (!dto.noPurchaseReason?.trim()) {
        throw new BadRequestException('Không mua bắt buộc chọn lý do');
      }
      data.noPurchaseReason = dto.noPurchaseReason.trim();
      data.currentTagCode = 'NO_PURCHASE';
      data.currentTagName = 'Không mua';
    }

    const updated = await this.prisma.lead.update({
      where: { id: leadId },
      data,
      include: {
        pageStaff: { select: { id: true, fullName: true } },
        assignedCvtv: { select: { id: true, fullName: true, skillLines: true } },
        phones: { where: { isPrimary: true }, take: 1 },
      },
    });

    this.invalidateListCache();
    const showFull = userHasPermission(user.roleCode, user.extraRoles ?? [], Permission.PHONE_VIEW_FULL);
    return this.toListItem(updated, showFull);
  }

  async reschedule(
    user: AuthUserPayload,
    leadId: string,
    dto: RescheduleDto,
  ) {
    const lead = await this.requireLead(leadId);
    this.assertCanView(user, lead);

    const [, updated] = await this.prisma.$transaction([
      this.prisma.interaction.create({
        data: {
          leadId,
          method: 'Dời lịch hẹn',
          contactUserId: user.id,
          note: dto.note ?? `Dời lịch hẹn sang ${dto.appointmentDate}`,
          appointmentDate: new Date(dto.appointmentDate),
          appointmentTime: dto.appointmentTime,
        },
      }),
      this.prisma.lead.update({
        where: { id: leadId },
        data: {
          appointmentAt: new Date(dto.appointmentDate),
          appointmentStatus: AppointmentStatus.PENDING,
          cancelReason: null,
        },
        include: {
          pageStaff: { select: { id: true, fullName: true } },
          assignedCvtv: { select: { id: true, fullName: true, skillLines: true } },
          phones: { where: { isPrimary: true }, take: 1 },
        },
      }),
    ]);

    this.invalidateListCache();
    const showFull = userHasPermission(user.roleCode, user.extraRoles ?? [], Permission.PHONE_VIEW_FULL);
    return this.toListItem(updated, showFull);
  }

  private async resolveAssignTarget(dto: AssignLeadDto): Promise<string> {
    if (dto.mode === AssignModeDto.MANUAL) {
      if (!dto.toCvtvId) throw new BadRequestException('Thiếu CVTV');
      await this.assertCvtv(dto.toCvtvId);
      return dto.toCvtvId;
    }

    if (dto.mode === AssignModeDto.EVEN) {
      const cvtvs = await this.prisma.user.findMany({
        where: { roleCode: RoleCode.CVTV, isActive: true },
        include: { _count: { select: { assignedLeads: true } } },
        orderBy: { fullName: 'asc' },
      });
      if (!cvtvs.length) throw new BadRequestException('Không có CVTV hoạt động');
      cvtvs.sort((a, b) => a._count.assignedLeads - b._count.assignedLeads);
      return cvtvs[0].id;
    }

    // skill
    const skill = (dto.skillLine ?? '').trim();
    if (!skill) throw new BadRequestException('Thiếu tuyến bài');
    if (!dto.toCvtvId) throw new BadRequestException('Thiếu CVTV');
    const cvtv = await this.prisma.user.findFirst({
      where: {
        id: dto.toCvtvId,
        roleCode: RoleCode.CVTV,
        isActive: true,
        skillLines: { has: skill },
      },
    });
    if (!cvtv) throw new BadRequestException('CVTV không thuộc tuyến bài đã chọn');
    return cvtv.id;
  }

  private async assertCvtv(id: string) {
    const u = await this.prisma.user.findFirst({
      where: { id, roleCode: RoleCode.CVTV, isActive: true },
    });
    if (!u) throw new BadRequestException('CVTV không hợp lệ');
  }

  private async requireLead(id: string) {
    const lead = await this.prisma.lead.findUnique({ where: { id } });
    if (!lead) throw new NotFoundException('Không tìm thấy lead');
    return lead;
  }

  private scopeWhere(user: AuthUserPayload): Prisma.LeadWhereInput {
    if (
      userHasPermission(user.roleCode, user.extraRoles ?? [], Permission.LEADS_VIEW_ALL) ||
      user.roleCode === RoleCode.ADMIN
    ) {
      return {};
    }

    // CSKH Trực (+ dual PAGE+CALL): chưa gán / mình trực / trùng
    // Dual PAGE+CALL cũng thấy care pool (đã gán CVTV) để ghi tư vấn tổng đài
    if (userHasRole(user.roleCode, user.extraRoles ?? [], RoleCode.CSKH_PAGE)) {
      const pageScope: Prisma.LeadWhereInput[] = [
        { assignedCvtvId: null },
        { pageStaffId: user.id },
        { isDuplicate: true },
      ];
      if (userHasRole(user.roleCode, user.extraRoles ?? [], RoleCode.CSKH_CALL)) {
        pageScope.push({ assignedCvtvId: { not: null } });
      }
      return { OR: pageScope };
    }

    // Tổng đài thuần: care pool — lead đã có CVTV
    if (userHasRole(user.roleCode, user.extraRoles ?? [], RoleCode.CSKH_CALL)) {
      return { assignedCvtvId: { not: null } };
    }

    // CVTV: lead gán cho mình
    return { assignedCvtvId: user.id };
  }

  private assertCanView(
    user: AuthUserPayload,
    lead: { assignedCvtvId: string | null; pageStaffId: string | null; isDuplicate: boolean },
  ) {
    if (userHasPermission(user.roleCode, user.extraRoles ?? [], Permission.LEADS_VIEW_ALL)) return;
    if (userHasRole(user.roleCode, user.extraRoles ?? [], RoleCode.CSKH_PAGE)) {
      if (
        !lead.assignedCvtvId ||
        lead.pageStaffId === user.id ||
        lead.isDuplicate ||
        // Dual PAGE+CALL: được ghi TV / xem lead đã gán (care pool)
        (Boolean(lead.assignedCvtvId) &&
          userHasRole(user.roleCode, user.extraRoles ?? [], RoleCode.CSKH_CALL))
      ) {
        return;
      }
      throw new ForbiddenException('Không được xem lead này');
    }
    if (userHasRole(user.roleCode, user.extraRoles ?? [], RoleCode.CSKH_CALL)) {
      if (lead.assignedCvtvId) return;
      throw new ForbiddenException('Không được xem lead này');
    }
    if (lead.assignedCvtvId === user.id) return;
    throw new ForbiddenException('Không được xem lead này');
  }

  private toListItem(
    lead: {
      id: string;
      customerName: string;
      countryCode?: string | null;
      gender: string | null;
      sourceName: string | null;
      dataDate: Date;
      provinceName: string | null;
      districtName?: string | null;
      wardName?: string | null;
      addressDetail?: string | null;
      diseaseName: string | null;
      conditionName: string | null;
      facebookUrl: string | null;
      email?: string | null;
      rawNote?: string | null;
      currentTagName: string | null;
      currentTagCode?: string | null;
      lastConsultNote: string | null;
      appointmentAt: Date | null;
      appointmentStatus: string;
      purchaseStatus: string;
      cancelReason: string | null;
      noPurchaseReason: string | null;
      isDuplicate: boolean;
      isTransferred: boolean;
      pendingTransferToId: string | null;
      pendingTransferReason: string | null;
      pageStaff: { id: string; fullName: string } | null;
      assignedCvtv: { id: string; fullName: string; skillLines?: string[] } | null;
      phones: Array<{ normalizedPhone: string }>;
    },
    showFullPhone: boolean,
  ) {
    const phone = lead.phones[0]?.normalizedPhone ?? '';
    const month = `${lead.dataDate.getUTCFullYear()}-${String(lead.dataDate.getUTCMonth() + 1).padStart(2, '0')}`;
    return {
      id: lead.id,
      customerName: lead.customerName,
      countryCode: lead.countryCode ?? '+84',
      gender: lead.gender,
      sourceName: lead.sourceName,
      dataDate: lead.dataDate,
      dataMonth: month,
      provinceName: lead.provinceName,
      districtName: lead.districtName,
      wardName: lead.wardName,
      addressDetail: lead.addressDetail,
      diseaseName: lead.diseaseName,
      conditionName: lead.conditionName,
      facebookUrl: lead.facebookUrl,
      email: lead.email ?? null,
      rawNote: lead.rawNote,
      currentTagName: lead.currentTagName,
      currentTagCode: lead.currentTagCode ?? null,
      lastConsultNote: lead.lastConsultNote,
      appointmentAt: lead.appointmentAt,
      appointmentStatus: lead.appointmentStatus,
      purchaseStatus: lead.purchaseStatus,
      cancelReason: lead.cancelReason,
      noPurchaseReason: lead.noPurchaseReason,
      isDuplicate: lead.isDuplicate,
      isTransferred: lead.isTransferred,
      pendingTransferToId: lead.pendingTransferToId,
      pendingTransferReason: lead.pendingTransferReason,
      pageStaff: lead.pageStaff,
      assignedCvtv: lead.assignedCvtv
        ? {
            id: lead.assignedCvtv.id,
            fullName: lead.assignedCvtv.fullName,
            skillLines: lead.assignedCvtv.skillLines ?? [],
          }
        : null,
      phone: showFullPhone ? phone : maskPhone(phone),
      phoneMasked: !showFullPhone,
      canAssign: !lead.assignedCvtv && !lead.isDuplicate,
      canTransfer: Boolean(lead.assignedCvtv) && !lead.isDuplicate && !lead.pendingTransferToId,
      waitingTbp: Boolean(lead.pendingTransferToId),
    };
  }
}
