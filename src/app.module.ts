import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { DatabaseModule } from './database/database.module';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { CustomersModule } from './customers/customers.module';
import { ProjectsModule } from './projects/projects.module';
import { PageImagesModule } from './page-images/page-images.module';
import { AuditsModule } from './audits/audits.module';
import { WpIntegrationModule } from './wp-integration/wp-integration.module';
import { PortalModule } from './portal/portal.module';
import { OnboardingModule } from './onboarding/onboarding.module';
import { EmailModule } from './email/email.module';
import { BillingModule } from './billing/billing.module';
import { BillingGateModule } from './billing/billing-gate.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { StorageAdminModule } from './storage-admin/storage-admin.module';
import { LogoModule } from './logo/logo.module';
import { NetworkModule } from './network/network.module';
import { DiagModule } from './diag';
import { WebsitePublishModule } from './website-publish/website-publish.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    UsersModule,
    AuthModule,
    CustomersModule,
    ProjectsModule,
    PageImagesModule,
    BillingGateModule,
    BillingModule,
    DashboardModule,
    StorageAdminModule,
    LogoModule,
    NetworkModule,
    DiagModule,
    WebsitePublishModule,
    AuditsModule,
    EmailModule,
    OnboardingModule,
    WpIntegrationModule,
    PortalModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
