import {
  PrismaClient,
  RoleCode,
  PurchaseStatus,
  AppointmentStatus,
  AssignmentKind,
  AssignmentApprovalStatus,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();
const DEMO_PASSWORD = 'Admin@123';
/** Khớp AuthService.BCRYPT_COST — login nhanh hơn cost 10 */
const BCRYPT_COST = 8;

/** CSKH thật: vừa Trực page vừa Tổng đài */
const CSKH_STAFF = [
  {
    email: 'quynhanh@spd.local',
    fullName: 'Nguyễn T.Quỳnh Anh',
  },
  {
    email: 'nhung@spd.local',
    fullName: 'Nguyễn Hồng Nhung',
  },
  {
    email: 'hieu@spd.local',
    fullName: 'Nguyễn Hiếu',
  },
] as const;

type SeedLead = {
  customerName: string
  phone: string
  sourceName: string
  gender: string
  provinceName: string
  wardName?: string
  addressDetail?: string
  diseaseName: string
  conditionName?: string
  pageStaffKey: 0 | 1 | 2
  assignedCvtv?: 'linhChi' | 'kimNgoc' | 'linhSale' | null
  tag: { code: string; name: string }
  note?: string | null
  daysAgo: number
  purchaseStatus: PurchaseStatus
  appointmentStatus: AppointmentStatus
  appointmentDaysFromNow?: number | null
  facebookUrl?: string | null
  email?: string | null
  /** pending TBP transfer → CVTV key */
  pendingTransferTo?: 'linhChi' | 'kimNgoc' | 'linhSale'
  pendingTransferReason?: string
}

async function main() {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, BCRYPT_COST);

  const systemUsers = [
    {
      email: 'admin@spd.local',
      fullName: 'Admin SPĐ',
      roleCode: RoleCode.ADMIN,
      extraRoles: [] as RoleCode[],
      department: 'IT',
      skillLines: [] as string[],
    },
    {
      email: 'mkt@spd.local',
      fullName: 'Trưởng Marketing',
      roleCode: RoleCode.MKT_MANAGER,
      extraRoles: [],
      department: 'Marketing',
      skillLines: [],
    },
    {
      email: 'tbp@spd.local',
      fullName: 'Trưởng bộ phận Sales',
      roleCode: RoleCode.SALES_MANAGER,
      extraRoles: [],
      department: 'Sales',
      skillLines: [],
    },
    {
      email: 'cvtv@spd.local',
      fullName: 'Nguyễn Linh Chi',
      roleCode: RoleCode.CVTV,
      extraRoles: [],
      department: 'Sales',
      skillLines: ['lung', 'neck'],
    },
    {
      email: 'cvtv2@spd.local',
      fullName: 'Bùi Kim Ngọc',
      roleCode: RoleCode.CVTV,
      extraRoles: [],
      department: 'Sales',
      skillLines: ['joint', 'neck'],
    },
    {
      email: 'cvtv3@spd.local',
      fullName: 'Nguyễn Thị Linh Sale',
      roleCode: RoleCode.CVTV,
      extraRoles: [],
      department: 'Sales',
      skillLines: ['lung', 'joint'],
    },
  ];

  const byEmail: Record<string, string> = {};

  for (const u of systemUsers) {
    const row = await prisma.user.upsert({
      where: { email: u.email },
      update: {
        passwordHash,
        fullName: u.fullName,
        roleCode: u.roleCode,
        extraRoles: u.extraRoles,
        department: u.department,
        skillLines: u.skillLines,
        isActive: true,
      },
      create: {
        email: u.email,
        passwordHash,
        fullName: u.fullName,
        roleCode: u.roleCode,
        extraRoles: u.extraRoles,
        department: u.department,
        skillLines: u.skillLines,
        isActive: true,
      },
    });
    byEmail[u.email] = row.id;
  }

  for (const s of CSKH_STAFF) {
    const row = await prisma.user.upsert({
      where: { email: s.email },
      update: {
        passwordHash,
        fullName: s.fullName,
        roleCode: RoleCode.CSKH_PAGE,
        extraRoles: [RoleCode.CSKH_CALL],
        department: 'CSKH',
        skillLines: [],
        isActive: true,
      },
      create: {
        email: s.email,
        passwordHash,
        fullName: s.fullName,
        roleCode: RoleCode.CSKH_PAGE,
        extraRoles: [RoleCode.CSKH_CALL],
        department: 'CSKH',
        skillLines: [],
        isActive: true,
      },
    });
    byEmail[s.email] = row.id;
  }

  await prisma.user.updateMany({
    where: { email: { in: ['cskh@spd.local', 'tongdai@spd.local'] } },
    data: { isActive: false },
  });

  // Xóa data lead cũ (giữ user)
  await prisma.interaction.deleteMany({});
  await prisma.leadAssignmentLog.deleteMany({});
  await prisma.leadPhone.deleteMany({});
  await prisma.lead.deleteMany({});

  const cskhIds = CSKH_STAFF.map((s) => byEmail[s.email]);
  const cvtv = {
    linhChi: byEmail['cvtv@spd.local'],
    kimNgoc: byEmail['cvtv2@spd.local'],
    linhSale: byEmail['cvtv3@spd.local'],
  };
  const quynhanhId = byEmail['quynhanh@spd.local'];

  const today = new Date();
  const daysAgo = (n: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() - n);
    d.setHours(9, 0, 0, 0);
    return d;
  };
  const daysFromNow = (n: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() + n);
    d.setHours(9, 30, 0, 0);
    return d;
  };

  const samples: SeedLead[] = [
    // ── Chưa phân CVTV (CSKH Phân data) ──
    {
      customerName: 'Nguyễn Văn A',
      phone: '0912345678',
      sourceName: 'FB BS BẢO',
      gender: 'Nam',
      provinceName: 'Hà Nội',
      wardName: 'Hoàn Kiếm',
      addressDetail: 'Số 12 Lý Thái Tổ',
      diseaseName: 'Đau cổ vai gáy',
      conditionName: 'Mới inbox hỏi giá',
      pageStaffKey: 0,
      assignedCvtv: null,
      tag: { code: 'POTENTIAL', name: 'Tiềm năng' },
      note: null,
      daysAgo: 0,
      purchaseStatus: PurchaseStatus.UNKNOWN,
      appointmentStatus: AppointmentStatus.PENDING,
      facebookUrl: 'fb.com/nguyenvana',
    },
    {
      customerName: 'Đặng Mỹ Linh',
      phone: '0938111222',
      sourceName: 'TIKTOK BS BẢO',
      gender: 'Nữ',
      provinceName: 'TP.HCM',
      diseaseName: 'Đau lưng',
      conditionName: 'Đau khi cúi người',
      pageStaffKey: 1,
      assignedCvtv: null,
      tag: { code: 'POTENTIAL', name: 'Tiềm năng' },
      daysAgo: 0,
      purchaseStatus: PurchaseStatus.UNKNOWN,
      appointmentStatus: AppointmentStatus.PENDING,
    },
    {
      customerName: 'Võ Thành Công',
      phone: '0977001122',
      sourceName: 'FB VMSPD',
      gender: 'Nam',
      provinceName: 'Bắc Ninh',
      diseaseName: 'Xương khớp',
      pageStaffKey: 2,
      assignedCvtv: null,
      tag: { code: 'POTENTIAL', name: 'Tiềm năng' },
      daysAgo: 1,
      purchaseStatus: PurchaseStatus.UNKNOWN,
      appointmentStatus: AppointmentStatus.PENDING,
    },
    {
      customerName: 'Mai Anh Thư',
      phone: '0966554433',
      sourceName: 'FB BS TUẤN',
      gender: 'Nữ',
      provinceName: 'Hà Nội',
      diseaseName: 'Thoát vị đĩa đệm',
      pageStaffKey: 0,
      assignedCvtv: null,
      tag: { code: 'POTENTIAL', name: 'Tiềm năng' },
      daysAgo: 2,
      purchaseStatus: PurchaseStatus.UNKNOWN,
      appointmentStatus: AppointmentStatus.PENDING,
    },

    // ── Đã gán — đang tư vấn (Ghi TV / Tổng đài) ──
    {
      customerName: 'Trần Thị B',
      phone: '0987654321',
      sourceName: 'TIKTOK BS BẢO',
      gender: 'Nữ',
      provinceName: 'Hải Phòng',
      wardName: 'Ngô Quyền',
      diseaseName: 'Thoái hóa khớp',
      conditionName: 'Hỏi gói 10 buổi',
      pageStaffKey: 1,
      assignedCvtv: 'linhChi',
      tag: { code: 'POTENTIAL', name: 'Tiềm năng' },
      note: 'Gọi · hỏi giá gói 10 buổi · hôm qua',
      daysAgo: 1,
      purchaseStatus: PurchaseStatus.UNKNOWN,
      appointmentStatus: AppointmentStatus.PENDING,
      facebookUrl: 'fb.com/tranthib',
    },
    {
      customerName: 'Lê Văn C',
      phone: '0901112233',
      sourceName: 'FB VMSPD',
      gender: 'Nam',
      provinceName: 'Hà Nội',
      diseaseName: 'Đau lưng',
      pageStaffKey: 2,
      assignedCvtv: 'linhSale',
      tag: { code: 'POTENTIAL', name: 'Tiềm năng' },
      note: 'Chờ CVTV liên hệ lần 1',
      daysAgo: 2,
      purchaseStatus: PurchaseStatus.UNKNOWN,
      appointmentStatus: AppointmentStatus.PENDING,
    },
    {
      customerName: 'Phạm Quang Dũng',
      phone: '0918887766',
      sourceName: 'FB BS BẢO',
      gender: 'Nam',
      provinceName: 'Hưng Yên',
      diseaseName: 'Đau cổ vai gáy',
      pageStaffKey: 0,
      assignedCvtv: 'kimNgoc',
      tag: { code: 'POTENTIAL', name: 'Tiềm năng' },
      note: 'Zalo · gửi bảng giá · 2 ngày trước',
      daysAgo: 3,
      purchaseStatus: PurchaseStatus.UNKNOWN,
      appointmentStatus: AppointmentStatus.PENDING,
    },

    // ── Hẹn lịch (sắp tới) ──
    {
      customerName: 'Bùi Thu Hà',
      phone: '0944556677',
      sourceName: 'FB BS TUẤN',
      gender: 'Nữ',
      provinceName: 'Nam Định',
      diseaseName: 'Đau cổ vai gáy',
      pageStaffKey: 1,
      assignedCvtv: 'linhChi',
      tag: { code: 'APPOINTMENT', name: 'Hẹn lịch' },
      note: 'Gọi · chốt hẹn 09:30',
      daysAgo: 2,
      purchaseStatus: PurchaseStatus.UNKNOWN,
      appointmentStatus: AppointmentStatus.PENDING,
      appointmentDaysFromNow: 3,
    },
    {
      customerName: 'Hoàng Minh Đức',
      phone: '0933221100',
      sourceName: 'TIKTOK BS BẢO',
      gender: 'Nam',
      provinceName: 'Đà Nẵng',
      diseaseName: 'Đau lưng',
      pageStaffKey: 2,
      assignedCvtv: 'linhSale',
      tag: { code: 'APPOINTMENT', name: 'Hẹn lịch' },
      note: 'Nhắn · xác nhận giờ hẹn',
      daysAgo: 1,
      purchaseStatus: PurchaseStatus.UNKNOWN,
      appointmentStatus: AppointmentStatus.PENDING,
      appointmentDaysFromNow: 1,
    },

    // ── Quá hạn hẹn ──
    {
      customerName: 'Ngô Thị Lan',
      phone: '0922334455',
      sourceName: 'FB BS BẢO',
      gender: 'Nữ',
      provinceName: 'Hà Nội',
      diseaseName: 'Xương khớp',
      pageStaffKey: 0,
      assignedCvtv: 'linhChi',
      tag: { code: 'APPOINTMENT', name: 'Hẹn lịch' },
      note: 'Quá hạn — chưa xác nhận đến',
      daysAgo: 5,
      purchaseStatus: PurchaseStatus.UNKNOWN,
      appointmentStatus: AppointmentStatus.PENDING,
      appointmentDaysFromNow: -2,
    },

    // ── Đã đến — chờ mua ──
    {
      customerName: 'Hoàng Minh E',
      phone: '0909988776',
      sourceName: 'FB BS TUẤN',
      gender: 'Nam',
      provinceName: 'Đà Nẵng',
      diseaseName: 'Đau lưng',
      pageStaffKey: 0,
      assignedCvtv: 'kimNgoc',
      tag: { code: 'APPOINTMENT', name: 'Hẹn lịch' },
      note: 'Offline · đã đến phòng · chờ chốt gói',
      daysAgo: 3,
      purchaseStatus: PurchaseStatus.UNKNOWN,
      appointmentStatus: AppointmentStatus.SUCCESS,
      appointmentDaysFromNow: -1,
    },

    // ── Hủy lịch ──
    {
      customerName: 'Trịnh Văn Hùng',
      phone: '0955667788',
      sourceName: 'FB VMSPD',
      gender: 'Nam',
      provinceName: 'Hải Phòng',
      diseaseName: 'Thoát vị đĩa đệm',
      pageStaffKey: 1,
      assignedCvtv: 'linhSale',
      tag: { code: 'NO_NEED', name: 'Không nhu cầu' },
      note: 'KH bận việc gia đình — hủy lịch',
      daysAgo: 4,
      purchaseStatus: PurchaseStatus.UNKNOWN,
      appointmentStatus: AppointmentStatus.CANCELLED,
      appointmentDaysFromNow: -1,
    },

    // ── Đã mua ──
    {
      customerName: 'Ngô Thị F',
      phone: '0911223344',
      sourceName: 'FB BS BẢO',
      gender: 'Nữ',
      provinceName: 'Hưng Yên',
      wardName: 'Văn Giang',
      addressDetail: 'Thôn 3',
      diseaseName: 'Đau cổ vai gáy',
      pageStaffKey: 1,
      assignedCvtv: 'linhChi',
      tag: { code: 'PURCHASED', name: 'Đã mua' },
      note: 'Offline · chốt gói 10 buổi',
      daysAgo: 5,
      purchaseStatus: PurchaseStatus.PURCHASED,
      appointmentStatus: AppointmentStatus.SUCCESS,
      appointmentDaysFromNow: -4,
    },
    {
      customerName: 'Lý Minh Tuấn',
      phone: '0988001122',
      sourceName: 'TIKTOK BS BẢO',
      gender: 'Nam',
      provinceName: 'Hà Nội',
      diseaseName: 'Đau lưng',
      pageStaffKey: 2,
      assignedCvtv: 'kimNgoc',
      tag: { code: 'PURCHASED', name: 'Đã mua' },
      note: 'Mua gói 20 buổi',
      daysAgo: 8,
      purchaseStatus: PurchaseStatus.PURCHASED,
      appointmentStatus: AppointmentStatus.SUCCESS,
      appointmentDaysFromNow: -7,
    },

    // ── Không mua ──
    {
      customerName: 'Đỗ Thị Hạnh',
      phone: '0977112233',
      sourceName: 'FB BS TUẤN',
      gender: 'Nữ',
      provinceName: 'Bắc Ninh',
      diseaseName: 'Xương khớp',
      pageStaffKey: 0,
      assignedCvtv: 'linhSale',
      tag: { code: 'NO_NEED', name: 'Không nhu cầu' },
      note: 'Đến · không mua — giá cao',
      daysAgo: 6,
      purchaseStatus: PurchaseStatus.NOT_PURCHASED,
      appointmentStatus: AppointmentStatus.SUCCESS,
      appointmentDaysFromNow: -5,
    },

    // ── Thuê bao ──
    {
      customerName: 'Cao Văn Sơn',
      phone: '0900123456',
      sourceName: 'FB VMSPD',
      gender: 'Nam',
      provinceName: 'Hà Nội',
      diseaseName: 'Đau cổ vai gáy',
      pageStaffKey: 1,
      assignedCvtv: 'linhChi',
      tag: { code: 'SUBSCRIBED', name: 'Thuê bao' },
      note: 'SĐT thuê bao — gọi không được',
      daysAgo: 2,
      purchaseStatus: PurchaseStatus.UNKNOWN,
      appointmentStatus: AppointmentStatus.PENDING,
    },

    // ── Trùng SĐT nhóm 1 (với Nguyễn Văn A) ──
    {
      customerName: 'Phạm Thị D (trùng A)',
      phone: '0912345678',
      sourceName: 'FB VMSPD',
      gender: 'Nữ',
      provinceName: 'Nam Định',
      diseaseName: 'Đau cổ vai gáy',
      pageStaffKey: 2,
      assignedCvtv: null,
      tag: { code: 'POTENTIAL', name: 'Tiềm năng' },
      note: 'Trùng SĐT với Nguyễn Văn A',
      daysAgo: 1,
      purchaseStatus: PurchaseStatus.UNKNOWN,
      appointmentStatus: AppointmentStatus.PENDING,
    },

    // ── Trùng SĐT nhóm 2 (2 lead cùng SĐT, 1 đã tư vấn) ──
    {
      customerName: 'Nguyễn Thị Hoa (seed trùng)',
      phone: '0901678456',
      sourceName: 'FB BS BẢO',
      gender: 'Nữ',
      provinceName: 'Hà Nội',
      diseaseName: 'Đau lưng',
      pageStaffKey: 0,
      assignedCvtv: null,
      tag: { code: 'POTENTIAL', name: 'Tiềm năng' },
      daysAgo: 0,
      purchaseStatus: PurchaseStatus.UNKNOWN,
      appointmentStatus: AppointmentStatus.PENDING,
    },
    {
      customerName: 'Nguyễn Thị Hoa (đã TV)',
      phone: '0901678456',
      sourceName: 'TIKTOK BS BẢO',
      gender: 'Nữ',
      provinceName: 'Hà Nội',
      diseaseName: 'Đau lưng',
      pageStaffKey: 1,
      assignedCvtv: 'kimNgoc',
      tag: { code: 'POTENTIAL', name: 'Tiềm năng' },
      note: 'Gọi · hỏi gói · có SĐT trùng',
      daysAgo: 3,
      purchaseStatus: PurchaseStatus.UNKNOWN,
      appointmentStatus: AppointmentStatus.PENDING,
    },

    // ── Đã mua + chờ TBP duyệt đổi CVTV ──
    {
      customerName: 'Phạm Thu Hà (chờ TBP)',
      phone: '0919008877',
      sourceName: 'FB BS BẢO',
      gender: 'Nữ',
      provinceName: 'Hà Nội',
      diseaseName: 'Đau cổ vai gáy',
      pageStaffKey: 0,
      assignedCvtv: 'linhChi',
      tag: { code: 'PURCHASED', name: 'Đã mua' },
      note: 'Đã mua · CSKH gửi đổi CVTV → chờ TBP',
      daysAgo: 10,
      purchaseStatus: PurchaseStatus.PURCHASED,
      appointmentStatus: AppointmentStatus.SUCCESS,
      appointmentDaysFromNow: -9,
      pendingTransferTo: 'kimNgoc',
      pendingTransferReason: 'Linh Chi nghỉ phép dài — chuyển chăm sóc KH đã mua',
    },
  ];

  const createdLeadIds: string[] = [];

  for (const s of samples) {
    const normalized = s.phone;
    const existing = await prisma.leadPhone.findFirst({
      where: { normalizedPhone: normalized },
    });

    const assignedCvtvId = s.assignedCvtv ? cvtv[s.assignedCvtv] : null;
    const pendingToId = s.pendingTransferTo ? cvtv[s.pendingTransferTo] : null;

    let appointmentAt: Date | null = null;
    if (s.appointmentDaysFromNow != null) {
      appointmentAt = daysFromNow(s.appointmentDaysFromNow);
    }

    const lead = await prisma.lead.create({
      data: {
        pageStaffId: cskhIds[s.pageStaffKey],
        sourceCode: 'ADS',
        sourceName: s.sourceName,
        dataDate: daysAgo(s.daysAgo),
        customerName: s.customerName,
        gender: s.gender,
        provinceName: s.provinceName,
        wardName: s.wardName ?? null,
        addressDetail: s.addressDetail ?? null,
        diseaseName: s.diseaseName,
        conditionName: s.conditionName ?? 'Đang tìm hiểu',
        facebookUrl: s.facebookUrl ?? null,
        email: s.email ?? null,
        assignedCvtvId,
        currentTagCode: s.tag.code,
        currentTagName: s.tag.name,
        lastConsultNote: s.note ?? null,
        purchaseStatus: s.purchaseStatus,
        appointmentStatus: s.appointmentStatus,
        appointmentAt,
        isDuplicate: Boolean(existing),
        duplicateOfLeadId: existing?.leadId ?? null,
        pendingTransferToId: pendingToId,
        pendingTransferReason: s.pendingTransferReason ?? null,
        phones: {
          create: {
            rawPhone: s.phone,
            normalizedPhone: normalized,
            isPrimary: true,
          },
        },
      },
    });

    createdLeadIds.push(lead.id);

    if (existing) {
      await prisma.lead.update({
        where: { id: existing.leadId },
        data: { isDuplicate: true },
      });
    }

    // Log phân công nếu đã gán
    if (assignedCvtvId) {
      await prisma.leadAssignmentLog.create({
        data: {
          leadId: lead.id,
          kind: AssignmentKind.ASSIGN,
          toCvtvId: assignedCvtvId,
          createdById: cskhIds[s.pageStaffKey],
          approvalStatus: AssignmentApprovalStatus.NONE,
          mode: 'manual',
          reason: 'Seed phân công',
        },
      });
    }

    // Pending transfer cho TBP
    if (pendingToId && assignedCvtvId) {
      await prisma.leadAssignmentLog.create({
        data: {
          leadId: lead.id,
          kind: AssignmentKind.TRANSFER,
          fromCvtvId: assignedCvtvId,
          toCvtvId: pendingToId,
          createdById: quynhanhId,
          approvalStatus: AssignmentApprovalStatus.PENDING,
          reason: s.pendingTransferReason ?? 'Đổi CVTV lead đã mua',
        },
      });
    }

    // Interaction mẫu nếu có note tư vấn
    if (s.note && assignedCvtvId) {
      await prisma.interaction.create({
        data: {
          leadId: lead.id,
          method: 'Gọi điện thường',
          contactUserId: assignedCvtvId,
          diseaseName: s.diseaseName,
          tagCode: s.tag.code,
          tagName: s.tag.name,
          note: s.note,
          appointmentDate: appointmentAt,
          appointmentTime: appointmentAt ? '09:30' : null,
        },
      });
    }
  }

  // eslint-disable-next-line no-console
  console.log('Seed OK — password:', DEMO_PASSWORD);
  // eslint-disable-next-line no-console
  console.log(`Leads: ${createdLeadIds.length} (nhiều case test luồng)`);
  // eslint-disable-next-line no-console
  console.log('Accounts:');
  // eslint-disable-next-line no-console
  console.log('  admin@spd.local / tbp@spd.local / cvtv@spd.local / cvtv2 / cvtv3');
  for (const s of CSKH_STAFF) {
    // eslint-disable-next-line no-console
    console.log(`  ${s.email} — ${s.fullName}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
