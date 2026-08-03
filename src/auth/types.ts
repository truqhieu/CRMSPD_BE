import { RoleCode } from '@prisma/client';

export type AuthUserPayload = {
  id: string;
  email: string;
  fullName: string;
  roleCode: RoleCode;
  extraRoles: RoleCode[];
  department: string | null;
};

/** Claims trong access JWT — đủ để auth mà không query DB mỗi request */
export type JwtPayload = {
  sub: string;
  email: string;
  fullName: string;
  roleCode: RoleCode;
  extraRoles: RoleCode[];
  department: string | null;
};
