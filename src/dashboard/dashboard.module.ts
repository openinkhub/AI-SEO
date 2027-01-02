import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Customer } from '../customers/customer.entity';
import { Invoice } from '../billing/invoice.entity';
import { Project } from '../projects/project.entity';
import { ProjectLayer } from '../layers/project-layer.entity';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

// Admin landing page figures (customers, pending work, pending bills, upcoming bills). BillingGateService comes from the global BillingGateModule.
@Module({
  imports: [TypeOrmModule.forFeature([Customer, Invoice, Project, ProjectLayer])],
  providers: [DashboardService],
  controllers: [DashboardController],
})
export class DashboardModule {}
