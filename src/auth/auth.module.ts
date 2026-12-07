import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';

import { Business } from '../business/entities/business.entity';
import { NotificationsModule } from '../notifications/notifications.module';
import { AuthController } from './controllers/auth.controller';
import { AuthOtp } from './entities/auth-otp.entity';
import { Member } from './entities/member.entity';
import { Permission } from './entities/permission.entity';
import { Role } from './entities/role.entity';
import { User } from './entities/user.entity';
import { AccessControlService } from './services/access-control.service';
import { AuthService } from './services/auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      useFactory: (configService: ConfigService) => ({
        secret: configService.get('JWT_SECRET'),
        signOptions: {
          expiresIn: configService.get('JWT_EXPIRES_IN', '24h'),
        },
      }),
      inject: [ConfigService],
    }),
    MikroOrmModule.forFeature([
      User,
      Member,
      Role,
      Permission,
      Business,
      AuthOtp,
    ]),
    NotificationsModule,
  ],
  controllers: [AuthController],
  providers: [AuthService, AccessControlService, JwtStrategy],
  exports: [
    AuthService,
    AccessControlService,
    JwtStrategy,
    PassportModule,
    JwtModule,
    MikroOrmModule,
  ],
})
export class AuthModule {}
