import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';

import { MemberStatus } from '../enums/member-status.enum';
import { JwtPayload } from '../models/jwt-payload';
import { AccessControlService } from '../services/access-control.service';
import { AuthService } from '../services/auth.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly authService: AuthService,
    private readonly accessControl: AccessControlService,
    configService: ConfigService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get('JWT_SECRET'),
      passReqToCallback: true,
    });
  }

  async validate(req: Request, payload: JwtPayload) {
    // A token is only valid for the business it was issued for.
    const routeBusiness = (req as any).params?.businessGgId;

    if (routeBusiness && routeBusiness !== payload.businessId) {
      throw new UnauthorizedException('Token was not issued for this business');
    }

    const user = await this.authService.validateUser(payload.sub);

    if (!user) {
      throw new UnauthorizedException('User not found or inactive');
    }

    const member = await this.authService.getMemberByUserAndBusiness(
      payload.sub,
      payload.businessId,
    );

    if (!member || member.status !== MemberStatus.ACTIVE) {
      throw new UnauthorizedException('Member not found or inactive');
    }

    const allPermissions = this.accessControl.resolvePermissions(member);

    return {
      id: user.id,
      phone: user.phone,
      businessId: payload.businessId,
      memberId: member.id,
      isOwner: member.isOwner,
      roles: member.roles.getItems().map((role) => role.name),
      permissions: allPermissions,
      user,
      member,
    };
  }
}
