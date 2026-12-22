import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Customer } from '../customers/customer.entity';
import { LayersModule } from '../layers/layers.module';
import { Project } from '../projects/project.entity';
import { CustomerAccount } from './customer-account.entity';
import { PasswordResetToken } from './password-reset-token.entity';
import { PasswordService } from './password.service';
import { EmailModule } from '../email/email.module';
import { CustomerAccountsService } from './customer-accounts.service';
import { CustomerAuthGuard } from './customer-auth.guard';
import { SignupService } from './signup.service';
import { PlanService } from './plan.service';
import { TurnstileService } from './turnstile.service';
import { OnboardingModule } from '../onboarding/onboarding.module';
import { ProjectsModule } from '../projects/projects.module';
import { CustomerAccountsAdminController, PortalController } from './portal.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([CustomerAccount, Customer, Project, PasswordResetToken]),
    LayersModule,
    EmailModule,
    OnboardingModule,
    ProjectsModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        // Own secret for customer tokens: a customer token never verifies as an admin token.
        const secret = config.get<string>('CUSTOMER_JWT_SECRET') || (config.get<string>('JWT_SECRET') || '') + ':customer-portal';
        return { secret, signOptions: { expiresIn: '12h' } };
      },
    }),
  ],
  providers: [CustomerAccountsService, CustomerAuthGuard, SignupService, PlanService, TurnstileService, PasswordService],
  controllers: [CustomerAccountsAdminController, PortalController],
})
export class PortalModule {}
