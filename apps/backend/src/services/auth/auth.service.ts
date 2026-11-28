import { Injectable } from '@nestjs/common';
import { Provider } from '@prisma/client';
import { LoginUserDto } from '@gitroom/nestjs-libraries/dtos/auth/login.user.dto';
import { UsersService } from '@gitroom/nestjs-libraries/database/prisma/users/users.service';
import { OrganizationService } from '@gitroom/nestjs-libraries/database/prisma/organizations/organization.service';
import { AuthService as AuthChecker } from '@gitroom/helpers/auth/auth.service';
import { ControlPlaneService } from '@gitroom/nestjs-libraries/services/control-plane.service';
import dayjs from 'dayjs';

@Injectable()
export class AuthService {
  constructor(
    private _userService: UsersService,
    private _organizationService: OrganizationService,
    private _controlPlaneService: ControlPlaneService
  ) {}

  async login(body: LoginUserDto, ip: string, userAgent: string) {
    const { operator, tokens } = await this._controlPlaneService.login(
      body.email,
      body.password,
      ip
    );

    const user = await this._userService.getOrCreateProviderUser(
      Provider.GENERIC,
      operator.id,
      operator.email.toLowerCase(),
      ip,
      userAgent
    );

    await this._organizationService.addToSharedOrg(
      user.id,
      operator.platformRole === '1' ? 'SUPERADMIN' : 'USER'
    );

    return this._controlPlaneService.createSession(
      user.id,
      tokens,
      operator.platformRole
    );
  }

  public getOrgFromCookie(cookie?: string) {
    if (!cookie) {
      return false;
    }

    try {
      const getOrg: any = AuthChecker.verifyJWT(cookie);
      if (
        typeof getOrg.orgId !== 'string' ||
        typeof getOrg.id !== 'string' ||
        !['USER', 'ADMIN'].includes(getOrg.role) ||
        !getOrg.timeLimit ||
        dayjs(getOrg.timeLimit).isBefore(dayjs())
      ) {
        return false;
      }

      return getOrg as {
        email: string;
        role: 'USER' | 'ADMIN';
        orgId: string;
        id: string;
      };
    } catch (err) {
      return false;
    }
  }
}
