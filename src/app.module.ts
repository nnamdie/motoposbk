import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { AdminModule } from './admin/admin.module';
import { AppService } from './app.service';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { BusinessModule } from './business/business.module';
import { CommonModule } from './common/common.module';
import { DatabaseConfig } from './config/database.config';
import { ExpenseModule } from './expenses/expense.module';
import { HealthModule } from './health/health.module';
import { InventoryModule } from './inventory/inventory.module';
import { NotificationsModule } from './notifications/notifications.module';
import { OrdersModule } from './orders/orders.module';
import { ReportsModule } from './reports/reports.module';
import { StorageModule } from './storage/storage.module';
import { TeamModule } from './team/team.module';

@Module({
  imports: [
    // Configuration module
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    MikroOrmModule.forRootAsync({
      useClass: DatabaseConfig,
    }),

    // Feature modules
    CommonModule,
    StorageModule,
    AuditModule,
    HealthModule,
    AuthModule,
    BusinessModule,
    ExpenseModule,
    InventoryModule,
    NotificationsModule,
    OrdersModule,
    TeamModule,
    AdminModule,
    ReportsModule,
  ],
  providers: [AppService],
})
export class AppModule {}
