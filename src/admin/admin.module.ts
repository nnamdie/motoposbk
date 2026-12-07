import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { AdminController } from './controllers/admin.controller';
import { PlatformAdminGuard } from './guards/platform-admin.guard';
import { AdminService } from './services/admin.service';

@Module({
  imports: [AuthModule],
  controllers: [AdminController],
  providers: [AdminService, PlatformAdminGuard],
})
export class AdminModule {}
