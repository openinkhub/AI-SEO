import { Controller, Get, NotFoundException, Param, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Customer } from '../customers/customer.entity';
import { WpApiKeyGuard } from '../wp-integration/wp-api-key.guard';
import { BillingService } from './billing.service';
import { CUSTOMER_LINK_SECONDS } from '../page-images/file-links.service';

// Read-only bills for the WordPress customer panel (Layer 2 > Billing).
// Same contract as /wp-sync/customers/:id/audits: shared x-api-key, addressed by WP user id.
@UseGuards(WpApiKeyGuard)
@Controller('api/v1/wp-sync/customers/:wpUserId/invoices')
export class WpInvoicesController {
  constructor(
    private readonly service: BillingService,
    @InjectRepository(Customer) private readonly customers: Repository<Customer>,
  ) {}

  @Get()
  async list(@Param('wpUserId') wpUserId: string) {
    const c = await this.customers.findOne({ where: { wpUserId } });
    if (!c) throw new NotFoundException(`No customer synced for WP user ${wpUserId}`);
    const rows = await this.service.list(c.id);
    return {
      invoices: rows.map((i) => ({
        monthCode: i.monthCode,
        cycleStart: i.cycleStart,
        cycleEnd: i.cycleEnd,
        invoiceDate: i.invoiceDate,
        invoiceNo: i.invoiceNo,
        amount: i.amount,
        currency: i.currency,
        status: i.status,
        amountPaid: i.amountPaid,
        balance: Math.max(0, Number(i.amount) - Number(i.amountPaid || 0)),
        paidDate: i.paidDate,
        // Private bill: a signed link that expires (the panel gets a fresh one every time the list is loaded).
        fileUrl: this.service.fileLink(i, CUSTOMER_LINK_SECONDS, true),
        fileName: i.fileName,
      })),
    };
  }
}
