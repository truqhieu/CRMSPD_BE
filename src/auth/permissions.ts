import { RoleCode } from '@prisma/client';

/** Quyền nghiệp vụ GĐ1 — dùng chung BE + FE */
export const Permission = {
  USERS_MANAGE: 'users.manage',
  CATALOGS_MANAGE: 'catalogs.manage',
  LEADS_VIEW_ALL: 'leads.view_all',
  LEADS_VIEW_ASSIGNED: 'leads.view_assigned',
  LEADS_ASSIGN: 'leads.assign',
  LEADS_TRANSFER: 'leads.transfer',
  LEADS_TRANSFER_APPROVE: 'leads.transfer_approve',
  LEADS_MERGE_DUPLICATE: 'leads.merge_duplicate',
  LEADS_EXPORT: 'leads.export',
  INTERACTIONS_WRITE: 'interactions.write',
  APPOINTMENTS_CONFIRM: 'appointments.confirm',
  PURCHASE_WRITE: 'purchase.write',
  REPORTS_VIEW: 'reports.view',
  PHONE_VIEW_FULL: 'phone.view_full',
} as const;

export type PermissionCode = (typeof Permission)[keyof typeof Permission];

const ALL = Object.values(Permission);

const ROLE_PERMISSIONS: Record<RoleCode, readonly PermissionCode[]> = {
  [RoleCode.ADMIN]: ALL,

  [RoleCode.MKT_MANAGER]: [
    Permission.LEADS_VIEW_ALL,
    Permission.LEADS_VIEW_ASSIGNED,
    Permission.REPORTS_VIEW,
    Permission.CATALOGS_MANAGE,
  ],

  [RoleCode.SALES_MANAGER]: [
    Permission.LEADS_VIEW_ALL,
    Permission.LEADS_VIEW_ASSIGNED,
    Permission.LEADS_TRANSFER_APPROVE,
    Permission.REPORTS_VIEW,
    Permission.PHONE_VIEW_FULL,
  ],

  [RoleCode.CSKH_PAGE]: [
    Permission.LEADS_VIEW_ASSIGNED,
    Permission.LEADS_ASSIGN,
    Permission.LEADS_TRANSFER,
    Permission.INTERACTIONS_WRITE,
    Permission.APPOINTMENTS_CONFIRM,
    Permission.PHONE_VIEW_FULL,
  ],

  [RoleCode.CVTV]: [
    Permission.LEADS_VIEW_ASSIGNED,
    Permission.INTERACTIONS_WRITE,
    Permission.APPOINTMENTS_CONFIRM,
    Permission.PURCHASE_WRITE,
    Permission.PHONE_VIEW_FULL,
  ],

  [RoleCode.CSKH_CALL]: [
    Permission.LEADS_VIEW_ASSIGNED,
    Permission.INTERACTIONS_WRITE,
    Permission.APPOINTMENTS_CONFIRM,
    Permission.PHONE_VIEW_FULL,
  ],
};

export function rolesOf(
  roleCode: RoleCode,
  extraRoles: readonly RoleCode[] = [],
): RoleCode[] {
  return Array.from(new Set([roleCode, ...extraRoles]));
}

export function permissionsForRole(role: RoleCode): PermissionCode[] {
  return [...(ROLE_PERMISSIONS[role] ?? [])];
}

export function permissionsForRoles(
  roleCode: RoleCode,
  extraRoles: readonly RoleCode[] = [],
): PermissionCode[] {
  return Array.from(
    new Set(rolesOf(roleCode, extraRoles).flatMap((r) => permissionsForRole(r))),
  );
}

export function roleHasPermission(
  role: RoleCode,
  permission: PermissionCode,
): boolean {
  return permissionsForRole(role).includes(permission);
}

export function userHasPermission(
  roleCode: RoleCode,
  extraRoles: readonly RoleCode[],
  permission: PermissionCode,
): boolean {
  return permissionsForRoles(roleCode, extraRoles).includes(permission);
}

export function userHasRole(
  roleCode: RoleCode,
  extraRoles: readonly RoleCode[],
  target: RoleCode,
): boolean {
  return rolesOf(roleCode, extraRoles).includes(target);
}

export function roleLabelFor(
  roleCode: RoleCode,
  extraRoles: readonly RoleCode[] = [],
): string {
  return rolesOf(roleCode, extraRoles)
    .map((r) => ROLE_LABELS[r])
    .join(' + ');
}

export const ROLE_LABELS: Record<RoleCode, string> = {
  [RoleCode.ADMIN]: 'Admin',
  [RoleCode.MKT_MANAGER]: 'Trưởng Marketing',
  [RoleCode.SALES_MANAGER]: 'Trưởng bộ phận (TBP)',
  [RoleCode.CSKH_PAGE]: 'CSKH Trực page',
  [RoleCode.CVTV]: 'CVTV / Sale',
  [RoleCode.CSKH_CALL]: 'CSKH Tổng đài',
};
