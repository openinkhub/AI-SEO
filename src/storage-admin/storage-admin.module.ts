import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PageImagesModule } from '../page-images/page-images.module';
import { Invoice } from '../billing/invoice.entity';
import { AuditEvidence } from '../audits/evidence/audit-evidence.entity';
import { StorageAdminController } from './storage-admin.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Invoice, AuditEvidence]), PageImagesModule],
  controllers: [StorageAdminController],
})
export class StorageAdminModule {}
