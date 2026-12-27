import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Invoice, InvoiceStatus } from './invoice.entity';
import { CreateInvoiceDto, UpdateInvoiceDto } from './dto/invoice.dto';
import { CustomersService } from '../customers/customers.service';
import { ProjectsService } from '../projects/projects.service';
import { StorageService } from '../page-images/storage.service';
import { ADMIN_LINK_SECONDS, FileLinksService } from '../page-images/file-links.service';
import { todayInTz } from '../projects/month-cycle';
import { BillingGateService } from './billing-gate.service';

const FOLDER = 'invoices';

@Injectable()
export class BillingService {
  constructor(
    @InjectRepository(Invoice) private readonly repo: Repository<Invoice>,
    private readonly customers: CustomersService,
    private readonly projects: ProjectsService,
    private readonly storage: StorageService,
    private readonly fileLinks: FileLinksService,
    private readonly gate: BillingGateService,
  ) {}

  async list(customerId: string): Promise<Invoice[]> {
    await this.customers.findOne(customerId);
    await this.gate.ensureDrafts(customerId).catch(() => 0); // the month cycle bill exists as soon as the account does
    return this.repo.find({
      where: { customerId },
      order: { monthIndex: 'ASC', createdAt: 'ASC' },
    });
  }

  private async get(customerId: string, id: string): Promise<Invoice> {
    const inv = await this.repo.findOne({ where: { id, customerId } });
    if (!inv) throw new NotFoundException('Invoice not found');
    return inv;
  }

  // The month row carries the cycle dates computed from the registration date.
  private async cycle(customerId: string, monthIndex: number) {
    const months = await this.projects.findAllForCustomer(customerId);
    const m = months.find((p) => p.monthIndex === monthIndex);
    if (!m) {
      throw new BadRequestException(`M${monthIndex} does not exist for this customer yet.`);
    }
    return {
      monthIndex,
      monthCode: m.monthCode || `M${monthIndex}`,
      cycleStart: (m.monthStartDate as string | null) ?? null,
      cycleEnd: (m.monthEndDate as string | null) ?? null,
    };
  }

  private async assertUnique(customerId: string, invoiceNo: string, exceptId?: string) {
    const dup = await this.repo.findOne({ where: { customerId, invoiceNo } });
    if (dup && dup.id !== exceptId) {
      throw new ConflictException(`Invoice number ${invoiceNo} already exists for this customer.`);
    }
  }

  private async storeFile(customerId: string, file: Express.Multer.File) {
    const put = await this.storage.put(customerId, file.originalname, file.buffer, file.mimetype, FOLDER);
    return {
      fileUrl: put.url,
      fileName: file.originalname.slice(0, 255),
      storageKey: put.storageKey,
      storedName: put.filename,
    };
  }

  // Signed, short-lived link to the private bill (admin: relative to the app; customer: absolute).
  fileLink(inv: Invoice, ttlSeconds = ADMIN_LINK_SECONDS, absolute = false): string | null {
    if (!inv.fileUrl) return null;
    if (inv.storageKey) return this.fileLinks.link(inv.storageKey, inv.fileName, ttlSeconds, absolute);
    return inv.fileUrl; // local-disk development upload
  }

  async openLink(customerId: string, id: string) {
    const inv = await this.get(customerId, id);
    const url = this.fileLink(inv);
    if (!url) throw new BadRequestException('This invoice has no file.');
    return { url, expiresInSeconds: ADMIN_LINK_SECONDS };
  }

  private async dropFile(inv: Invoice) {
    if (inv.fileUrl) {
      await this.storage.remove(inv.customerId, inv.storedName ?? '', inv.storageKey, FOLDER);
    }
  }


  // Paid / partly paid / unpaid and the amount paid always agree: paid = in full, partial = above 0 and below the amount, unpaid = 0.
  private applyPayment(inv: Invoice, status: string | undefined, amountPaid: string | undefined, paidDate: string | undefined) {
    const total = Number(inv.amount);
    let paid = amountPaid !== undefined && amountPaid !== '' ? Number(amountPaid) : Number(inv.amountPaid || 0);
    let st = status ?? inv.status;
    if (status === undefined && amountPaid !== undefined && amountPaid !== '') st = paid <= 0 ? 'unpaid' : paid >= total ? 'paid' : 'partial';
    if (st === 'paid') paid = total;
    else if (st === 'unpaid') paid = 0;
    else {
      if (!(paid > 0)) throw new BadRequestException('A partially paid bill needs an amount paid above 0.');
      if (paid >= total) st = 'paid';
    }
    if (st === 'paid') paid = total;
    inv.status = st as InvoiceStatus;
    inv.amountPaid = Math.round(paid * 100) / 100;
    inv.paidDate = st === 'unpaid' ? null : paidDate || inv.paidDate || todayInTz();
  }

  async create(
    customerId: string,
    dto: CreateInvoiceDto,
    file?: Express.Multer.File,
  ): Promise<Invoice> {
    await this.customers.findOne(customerId);
    const cyc = await this.cycle(customerId, parseInt(dto.monthIndex, 10));
    const invoiceNo = dto.invoiceNo.trim();
    await this.assertUnique(customerId, invoiceNo);
    const inv = this.repo.create({
      customerId,
      ...cyc,
      invoiceDate: dto.invoiceDate,
      invoiceNo,
      amount: Number(dto.amount),
      currency: 'INR',
      status: 'unpaid',
      amountPaid: 0,
      paidDate: null,
      fileUrl: null,
      fileName: null,
      storageKey: null,
      storedName: null,
    });
    if (dto.status && dto.status !== 'unpaid') this.applyPayment(inv, dto.status, dto.amountPaid, dto.paidDate);
    if (file) Object.assign(inv, await this.storeFile(customerId, file));
    return this.repo.save(inv);
  }

  async update(customerId: string, id: string, dto: UpdateInvoiceDto): Promise<Invoice> {
    const inv = await this.get(customerId, id);
    if (dto.monthIndex !== undefined) {
      Object.assign(inv, await this.cycle(customerId, parseInt(dto.monthIndex, 10)));
    }
    if (dto.invoiceNo !== undefined) {
      const no = dto.invoiceNo.trim();
      await this.assertUnique(customerId, no, inv.id);
      inv.invoiceNo = no;
    }
    if (dto.invoiceDate !== undefined) inv.invoiceDate = dto.invoiceDate;
    if (dto.amount !== undefined) inv.amount = Number(dto.amount);
    if (dto.status !== undefined || dto.amountPaid !== undefined) this.applyPayment(inv, dto.status, dto.amountPaid, dto.paidDate);
    else if (inv.status === 'paid') { inv.amountPaid = Number(inv.amount); if (dto.paidDate !== undefined) inv.paidDate = dto.paidDate || inv.paidDate; } // an edited total keeps a paid bill paid in full
    else if (inv.status === 'partial') {
      if (Number(inv.amountPaid) >= Number(inv.amount)) this.applyPayment(inv, 'paid', undefined, dto.paidDate);
      else if (dto.paidDate !== undefined) inv.paidDate = dto.paidDate || inv.paidDate;
    }
    return this.repo.save(inv);
  }

  // Attach or replace the bill file.
  async setFile(customerId: string, id: string, file: Express.Multer.File): Promise<Invoice> {
    const inv = await this.get(customerId, id);
    const stored = await this.storeFile(customerId, file);
    await this.dropFile(inv);
    Object.assign(inv, stored);
    return this.repo.save(inv);
  }

  async remove(customerId: string, id: string): Promise<{ deleted: true; id: string }> {
    const inv = await this.get(customerId, id);
    await this.dropFile(inv);
    await this.repo.remove(inv);
    return { deleted: true, id };
  }
}
