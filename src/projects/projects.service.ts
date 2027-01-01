import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Project, ProjectStatus } from './project.entity';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { Customer } from '../customers/customer.entity';
import { MONTH_COUNT, cycleDatesShifted, statusForCycle, todayInTz } from './month-cycle';
import { LayersService } from '../layers/layers.service';
import { Layer4Service } from '../layers/layer4.service';
import { Layer5Service } from '../layers/layer5.service';
import { Layer6Service } from '../layers/layer6.service';
import { Layer7Service } from '../layers/layer7.service';
import { Layer8Service } from '../layers/layer8.service';
import { Layer9Service } from '../layers/layer9.service';
import { Layer10Service } from '../layers/layer10.service';
import { Layer11Service } from '../layers/layer11.service';
import { Layer11MasterService } from '../layers/layer11master.service';
import { Layer12Service } from '../layers/layer12.service';
import { Layer13Service } from '../layers/layer13.service';
import { Layer14Service } from '../layers/layer14.service';
import { Layer15Service } from '../layers/layer15.service';
import { WebsiteBlogService } from '../layers/website-blog.service';
import { TierBlogService } from '../layers/tier-blog.service';
import { ConsolidationService } from '../layers/consolidation.service';

@Injectable()
export class ProjectsService {
  constructor(
    @InjectRepository(Project)
    private readonly repo: Repository<Project>,
    @InjectRepository(Customer)
    private readonly customerRepo: Repository<Customer>,
    private readonly layers: LayersService,
    private readonly layer4: Layer4Service,
    private readonly layer5: Layer5Service,
    private readonly layer6: Layer6Service,
    private readonly layer7: Layer7Service,
    private readonly layer8: Layer8Service,
    private readonly layer9: Layer9Service,
    private readonly layer10: Layer10Service,
    private readonly layer11: Layer11Service,
    private readonly master: Layer11MasterService,
    private readonly layer12: Layer12Service,
    private readonly layer13: Layer13Service,
    private readonly layer14: Layer14Service,
    private readonly layer15: Layer15Service,
    private readonly websiteBlogs: WebsiteBlogService,
    private readonly tierBlogs: TierBlogService,
    private readonly consolidation: ConsolidationService,
  ) {}

  findAllForCustomer(customerId: string): Promise<Project[]> {
    return this.repo.find({
      where: { customerId },
      order: { monthIndex: 'ASC' },
    });
  }

  async findOne(customerId: string, id: string): Promise<Project> {
    const project = await this.repo.findOne({ where: { id, customerId } });
    if (!project) {
      throw new NotFoundException(`Month ${id} not found for this customer`);
    }
    return project;
  }

  create(customerId: string, dto: CreateProjectDto): Promise<Project> {
    const project = this.repo.create({ ...dto, customerId });
    return this.repo.save(project);
  }

  async update(
    customerId: string,
    id: string,
    dto: UpdateProjectDto,
  ): Promise<Project> {
    const project = await this.findOne(customerId, id);
    Object.assign(project, dto);
    return this.repo.save(project);
  }

  async remove(customerId: string, id: string): Promise<void> {
    const project = await this.findOne(customerId, id);
    await this.repo.remove(project);
  }

  // Added 2026-10-06 for CustomersService.remove() - customerId here is a
  // plain column, not a TypeORM relation with an enforced FK/cascade, so
  // deleting a Customer alone leaves its Month rows orphaned (referencing a
  // customerId that no longer exists) unless the caller cleans them up
  // first. Used when deleting a customer outright (a throwaway test
  // signup, say) so no orphaned Months are left behind.
  async removeByCustomer(customerId: string): Promise<void> {
    const projects = await this.findAllForCustomer(customerId);
    await this.layers.removeByCustomer(customerId);
    await this.layer4.removeByCustomer(customerId);
    await this.layer5.removeByCustomer(customerId);
    await this.layer6.removeByCustomer(customerId);
    await this.layer7.removeByCustomer(customerId);
    await this.layer8.removeByCustomer(customerId);
    await this.layer9.removeByCustomer(customerId);
    await this.layer10.removeByCustomer(customerId);
    await this.layer11.removeByCustomer(customerId);
    await this.master.removeByCustomer(customerId);
    await this.layer12.removeByCustomer(customerId);
    await this.layer13.removeByCustomer(customerId);
    await this.layer14.removeByCustomer(customerId);
    await this.layer15.removeByCustomer(customerId);
    await this.websiteBlogs.removeByCustomer(customerId);
    await this.tierBlogs.removeByCustomer(customerId);
    await this.consolidation.removeByCustomer(customerId);
    if (projects.length) await this.repo.remove(projects);
  }

  // Month Cycle rule (decided 2026-10-07: "Month cycle to be started as per
  // registration date rule"): creates M0..M12 for the customer if missing and
  // (re)applies WP's date rule to every one of them - see month-cycle.ts.
  // Idempotent and cheap: only rows that are new or whose dates/status
  // changed are written, so it is safe to call on every profile save.
  // M0/M1 stay empty shells (their Layer data lives on WP); the status of
  // each month follows today's date (completed / active / pending).
  async ensureMonths(customerId: string): Promise<Project[]> {
    const customer = await this.customerRepo.findOne({ where: { id: customerId } });
    const fallback = customer?.createdAt
      ? customer.createdAt.toISOString().slice(0, 19).replace('T', ' ')
      : null;
    const base = customer?.actDate || customer?.registeredAt || fallback;
    const existing = await this.findAllForCustomer(customerId);
    const byIndex = new Map(existing.map((p) => [p.monthIndex, p]));
    const today = todayInTz();
    const toSave: Project[] = [];
    for (let i = 0; i < MONTH_COUNT; i++) {
      const dates = base ? cycleDatesShifted(base, i, customer?.cycleShifts) : null;
      const found = byIndex.get(i);
      const p =
        found ??
        this.repo.create({
          customerId,
          monthIndex: i,
          monthCode: `M${i}`,
          source: i <= 1 ? 'wp_sync' : 'act_rule',
          status: i <= 1 ? ProjectStatus.COMPLETED : ProjectStatus.PENDING,
        });
      let changed = !found;
      if (dates) {
        const status = statusForCycle(dates.start, dates.end, today);
        if (
          p.monthStartDate !== dates.start ||
          p.monthEndDate !== dates.end ||
          p.status !== status
        ) {
          p.monthStartDate = dates.start;
          p.monthEndDate = dates.end;
          p.status = status;
          changed = true;
        }
      }
      if (changed) toSave.push(p);
    }
    if (toSave.length) await this.repo.save(toSave);
    const all = await this.findAllForCustomer(customerId);
    // Layer schedule: one row per Layer per month, created with the months
    // (and re-dated when the month dates move).
    await this.layers.syncIfNeeded(customerId, all, toSave.length > 0);
    return all;
  }
}
