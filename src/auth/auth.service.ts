import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { RoleCode } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { AuthUserPayload, JwtPayload } from './types';
import {
  permissionsForRoles,
  roleLabelFor,
} from './permissions';

/** Cost bcrypt: 8 đủ cho CRM nội bộ + throttle login; nhanh hơn cost 10 ~3–4× */
export const BCRYPT_COST = 8;

type DbUser = {
  id: string;
  email: string;
  fullName: string;
  roleCode: RoleCode;
  extraRoles: RoleCode[];
  department: string | null;
  passwordHash?: string;
  isActive?: boolean;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  /** Đăng nhập bằng email + mật khẩu */
  async login(dto: LoginDto) {
    const email = dto.email.toLowerCase().trim();
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        fullName: true,
        roleCode: true,
        extraRoles: true,
        department: true,
        passwordHash: true,
        isActive: true,
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Email hoặc mật khẩu không đúng');
    }

    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) {
      throw new UnauthorizedException('Email hoặc mật khẩu không đúng');
    }

    // Hạ cost hash cũ (10+) xuống 8 — chạy nền, không chặn response
    this.maybeRehashPassword(user.id, dto.password, user.passwordHash);

    return this.issueTokens(user);
  }

  async refresh(refreshToken: string) {
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token không hợp lệ');
    }

    const tokenHash = this.hashToken(refreshToken);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        revokedAt: true,
        expiresAt: true,
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            roleCode: true,
            extraRoles: true,
            department: true,
            isActive: true,
          },
        },
      },
    });

    if (
      !stored ||
      stored.revokedAt ||
      stored.expiresAt < new Date() ||
      !stored.user.isActive
    ) {
      throw new UnauthorizedException('Refresh token không hợp lệ');
    }

    // Revoke + issue song song phần nào được
    const [, tokens] = await Promise.all([
      this.prisma.refreshToken.update({
        where: { id: stored.id },
        data: { revokedAt: new Date() },
      }),
      this.issueTokens(stored.user),
    ]);

    return tokens;
  }

  async logout(refreshToken?: string) {
    if (refreshToken) {
      await this.prisma.refreshToken.updateMany({
        where: { tokenHash: this.hashToken(refreshToken), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return { success: true };
  }

  /** /me dùng payload JWT — không query DB thêm */
  meFromPayload(user: AuthUserPayload) {
    return this.toSessionUser(user);
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        roleCode: true,
        extraRoles: true,
        department: true,
        isActive: true,
      },
    });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Phiên đăng nhập không hợp lệ');
    }
    return this.toSessionUser(user);
  }

  /** Validate JWT: tin claims (access TTL ngắn), không round-trip DB */
  validateJwtPayload(payload: JwtPayload): AuthUserPayload {
    if (!payload?.sub || !payload.email || !payload.roleCode) {
      throw new UnauthorizedException('Phiên đăng nhập không hợp lệ');
    }
    return {
      id: payload.sub,
      email: payload.email,
      fullName: payload.fullName ?? '',
      roleCode: payload.roleCode,
      extraRoles: payload.extraRoles ?? [],
      department: payload.department ?? null,
    };
  }

  async validateUserById(userId: string): Promise<AuthUserPayload | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        roleCode: true,
        extraRoles: true,
        department: true,
        isActive: true,
      },
    });
    if (!user || !user.isActive) return null;
    return this.toPublicUser(user);
  }

  private async issueTokens(user: DbUser) {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      fullName: user.fullName,
      roleCode: user.roleCode,
      extraRoles: user.extraRoles ?? [],
      department: user.department,
    };

    const accessExpires = this.config.get<string>('JWT_ACCESS_EXPIRES', '15m');
    const refreshToken = randomBytes(48).toString('hex');
    const refreshDays = this.parseDays(
      this.config.get<string>('JWT_REFRESH_EXPIRES', '7d'),
    );

    // Ký JWT + ghi refresh song song → bớt 1 round-trip chờ tuần tự
    const [accessToken] = await Promise.all([
      this.jwt.signAsync(payload, {
        secret: this.config.getOrThrow<string>('JWT_SECRET'),
        expiresIn: accessExpires as `${number}m` | `${number}d` | `${number}h`,
      }),
      this.prisma.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: this.hashToken(refreshToken),
          expiresAt: new Date(Date.now() + refreshDays * 24 * 60 * 60 * 1000),
        },
      }),
    ]);

    // Dọn refresh cũ — nền, không chặn login
    void this.prisma.refreshToken
      .deleteMany({
        where: {
          userId: user.id,
          OR: [{ expiresAt: { lt: new Date() } }, { revokedAt: { not: null } }],
        },
      })
      .catch(() => undefined);

    return {
      accessToken,
      refreshToken,
      user: this.toSessionUser(user),
    };
  }

  private maybeRehashPassword(
    userId: string,
    plain: string,
    currentHash: string,
  ) {
    try {
      const rounds = bcrypt.getRounds(currentHash);
      if (rounds <= BCRYPT_COST) return;
      void bcrypt
        .hash(plain, BCRYPT_COST)
        .then((passwordHash) =>
          this.prisma.user.update({
            where: { id: userId },
            data: { passwordHash },
          }),
        )
        .catch(() => undefined);
    } catch {
      /* ignore */
    }
  }

  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private parseDays(value: string) {
    const match = /^(\d+)d$/i.exec(value.trim());
    return match ? Number(match[1]) : 7;
  }

  private toPublicUser(user: DbUser): AuthUserPayload {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      roleCode: user.roleCode,
      extraRoles: user.extraRoles ?? [],
      department: user.department,
    };
  }

  private toSessionUser(user: DbUser) {
    const extraRoles = user.extraRoles ?? [];
    return {
      ...this.toPublicUser(user),
      roleLabel: roleLabelFor(user.roleCode, extraRoles),
      permissions: permissionsForRoles(user.roleCode, extraRoles),
    };
  }
}
