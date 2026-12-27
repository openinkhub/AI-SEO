import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Customer } from '../customers/customer.entity';
import { Project } from '../projects/project.entity';
import { BillingGate } from './billing-gate.entity';
import { BillingGateInterceptor } from './billing-gate.interceptor';
import { BillingGateService } from './billing-gate.service';
import { Invoice } from './invoice.entity';

// Global, with no imports of other feature modules, so Layers / Portal / Billing can all use it without circular modules.
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([BillingGate, Invoice, Project, Customer])],
  providers: [BillingGateService, BillingGateInterceptor, { provide: APP_INTERCEPTOR, useExisting: BillingGateInterceptor }],
  exports: [BillingGateService],
})
export class BillingGateModule {}
