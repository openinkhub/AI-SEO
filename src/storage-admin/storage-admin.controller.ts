import { Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Invoice } from '../billing/invoice.entity';
import { AuditEvidence } from '../audits/evidence/audit-evidence.entity';
import { PRIVATE_URL_PREFIX, StorageService, isPrivateKey } from '../page-images/storage.service';

// One-time admin tool: moves documents that were uploaded before the private bucket existed
// (invoices, audit evidence files) out of the public bucket into R2_PRIVATE_BUCKET.
//   GET  /api/v1/admin/storage/private-status           what is where, nothing changes
//   POST /api/v1/admin/storage/migrate-private?apply=1   copy -> private, point the row at it, delete the public copy
@UseGuards(JwtAuthGuard)
@Controller('api/v1/admin/storage')
export class StorageAdminController {
  constructor(
    private readonly storage: StorageService,
    @InjectRepository(Invoice) private readonly invoices: Repository<Invoice>,
    @InjectRepository(AuditEvidence) private readonly evidence: Repository<AuditEvidence>,
  ) {}

  private async pending() {
    const inv = (await this.invoices.find()).filter((i) => isPrivateKey(i.storageKey) && i.fileUrl && !i.fileUrl.startsWith(PRIVATE_URL_PREFIX));
    const ev = (await this.evidence.find({ where: { kind: 'image' } })).filter((e) => isPrivateKey(e.storageKey) && e.url && !e.url.startsWith(PRIVATE_URL_PREFIX));
    return { inv, ev };
  }

  @Get('private-status')
  async status() {
    const { inv, ev } = await this.pending();
    return {
      backend: this.storage.backend(),
      privateBucketConfigured: this.storage.privateConfigured(),
      invoicesStillPublic: inv.length,
      evidenceFilesStillPublic: ev.length,
    };
  }

  @Post('migrate-private')
  async migrate(@Query('apply') apply?: string) {
    const { inv, ev } = await this.pending();
    if (apply !== '1') return { dryRun: true, invoices: inv.length, evidenceFiles: ev.length, note: 'Add ?apply=1 to move them.' };
    let moved = 0, missing = 0, failed = 0;
    const errors: string[] = [];
    for (const i of inv) {
      try {
        const r = await this.storage.movePublicToPrivate(i.storageKey as string);
        if (r === 'moved') moved++; else missing++;
        i.fileUrl = `${PRIVATE_URL_PREFIX}${i.storageKey}`;
        await this.invoices.save(i);
      } catch (e) {
        failed++;
        errors.push(`invoice ${i.invoiceNo}: ${(e as Error).message}`.slice(0, 200));
      }
    }
    for (const e of ev) {
      try {
        const r = await this.storage.movePublicToPrivate(e.storageKey as string);
        if (r === 'moved') moved++; else missing++;
        e.url = `${PRIVATE_URL_PREFIX}${e.storageKey}`;
        await this.evidence.save(e);
      } catch (err) {
        failed++;
        errors.push(`evidence ${e.fileName}: ${(err as Error).message}`.slice(0, 200));
      }
    }
    return { moved, alreadyPrivateOrMissing: missing, failed, errors };
  }
}
