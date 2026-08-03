import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { RoleCode } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto, UpdateUserDto } from './dto/user.dto';

const userSelect = {
  id: true,
  email: true,
  fullName: true,
  roleCode: true,
  extraRoles: true,
  department: true,
  isActive: true,
  createdAt: true,
} as const;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  list() {
    return this.prisma.user.findMany({
      orderBy: { createdAt: 'asc' },
      select: userSelect,
    });
  }

  listCvtv() {
    return this.prisma.user.findMany({
      where: { roleCode: 'CVTV', isActive: true },
      orderBy: { fullName: 'asc' },
      select: {
        id: true,
        fullName: true,
        email: true,
        skillLines: true,
        _count: { select: { assignedLeads: true } },
      },
    });
  }

  listPageStaff() {
    return this.prisma.user.findMany({
      where: {
        OR: [
          { roleCode: 'CSKH_PAGE' },
          { extraRoles: { has: 'CSKH_PAGE' } },
          { roleCode: 'CSKH_CALL' },
          { extraRoles: { has: 'CSKH_CALL' } },
        ],
        isActive: true,
      },
      orderBy: { fullName: 'asc' },
      select: {
        id: true,
        fullName: true,
        email: true,
        roleCode: true,
      },
    });
  }

  async create(dto: CreateUserDto) {
    const email = dto.email.toLowerCase().trim();
    const exists = await this.prisma.user.findUnique({ where: { email } });
    if (exists) {
      throw new ConflictException('Email đã tồn tại');
    }

    const passwordHash = await bcrypt.hash(dto.password, 8);
    return this.prisma.user.create({
      data: {
        email,
        passwordHash,
        fullName: dto.fullName.trim(),
        roleCode: dto.roleCode,
        extraRoles: dto.extraRoles ?? [],
        department: dto.department?.trim() || null,
        isActive: true,
      },
      select: userSelect,
    });
  }

  async update(id: string, dto: UpdateUserDto) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('Không tìm thấy user');

    const data: {
      fullName?: string;
      roleCode?: RoleCode;
      extraRoles?: RoleCode[];
      department?: string | null;
      isActive?: boolean;
      passwordHash?: string;
    } = {};

    if (dto.fullName !== undefined) data.fullName = dto.fullName.trim();
    if (dto.roleCode !== undefined) data.roleCode = dto.roleCode;
    if (dto.extraRoles !== undefined) data.extraRoles = dto.extraRoles;
    if (dto.department !== undefined) data.department = dto.department.trim() || null;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    if (dto.password) data.passwordHash = await bcrypt.hash(dto.password, 8);

    return this.prisma.user.update({
      where: { id },
      data,
      select: userSelect,
    });
  }
}
