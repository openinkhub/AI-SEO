import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { GuestSheetService } from './guest-sheet.service';
import { GUEST_LAYERS, Layer31Service } from './layer31.service';

// One command for a whole Guest Post Layer, running in the background by the rules of the Layer:
//   1 upload   the sheet (.xlsx, optional) and the Word files (.docx, file name starts with the blog number); published blogs are replaced only when asked
//   2 audit    the pre-publish audit of every blog touched in this run; a blog with a failed item stops here
//   3 review   the internal review is signed off only when the admin ticked the confirmation and gave a reviewer name (it is the admin's own sign-off)
//   4 live     "Update live post" for the replaced blogs that are already on a guest site (same gates as the row button: score, sign-off, plugin version)
//   5 publish  the blogs that are not live yet (same gates as "Publish all ready posts")
// Nothing is forced: whatever a gate refuses is listed per blog with the reason.

export interface BulkOptions { replaceLive: boolean; review: boolean; reviewer: string; updateLive: boolean; publish: boolean }
export interface BulkRow { no: number; site: string; steps: string[]; result: 'waiting' | 'done' | 'stopped' | 'skipped'; }
export interface BulkJob {
  layer: number; customerId: string; month: string | undefined; options: BulkOptions; startedAt: string; finishedAt: string | null;
  phase: string; done: number; total: number; error: string | null; notes: string[]; rows: BulkRow[];
}

type FileIn = { originalname: string; buffer: Buffer };
const flag = (v: unknown): boolean => v === true || v === 'true' || v === '1' || v === 'on';

@Injectable()
export class GuestBulkService {
  private readonly log = new Logger('GuestBulk');
  private readonly jobs = new Map<string, BulkJob>();

  constructor(private readonly sheet: GuestSheetService, private readonly layers: Layer31Service) {}

  private key(layer: number, customerId: string) { return `${customerId}:${layer}`; }

  status(layer: number, customerId: string): { job: BulkJob | null; running: boolean } {
    const job = this.jobs.get(this.key(layer, customerId)) || null;
    return { job, running: !!job && !job.finishedAt };
  }

  async start(layer: number, customerId: string, month: string | undefined, files: FileIn[], body: Record<string, unknown>) {
    await this.layers.mustBeSelected(layer, customerId);
    const k = this.key(layer, customerId);
    const old = this.jobs.get(k);
    if (old && !old.finishedAt) throw new BadRequestException('A bulk run is already going on for this customer. Wait until it has finished.');
    const options: BulkOptions = {
      replaceLive: flag(body?.replaceLive), review: flag(body?.review), reviewer: String(body?.reviewer || '').trim().slice(0, 80),
      updateLive: flag(body?.updateLive), publish: flag(body?.publish),
    };
    if (options.review && !flag(body?.confirmReview)) throw new BadRequestException('To sign off the internal review in bulk, tick "I have checked every item of the internal review for these blogs".');
    if (options.review && !options.reviewer) throw new BadRequestException('Write the reviewer name: it is saved with the sign-off.');
    const p = await this.layers.monthOf(customerId, month);
    const sites = (await this.layers.ensure(layer, p)).map((r) => r.site); // the month's own sites (a month that already has work keeps its sites)
    const job: BulkJob = {
      layer, customerId, month, options, startedAt: new Date().toISOString(), finishedAt: null, phase: 'starting', done: 0, total: 0, error: null, notes: [],
      rows: sites.map((site, i) => ({ no: i + 1, site, steps: [], result: 'waiting' as const })),
    };
    this.jobs.set(k, job);
    const docs = files.filter((f) => /\.docx$/i.test(f.originalname)); const sheets = files.filter((f) => /\.xlsx$/i.test(f.originalname));
    if (files.length && !docs.length && !sheets.length) { this.jobs.delete(k); throw new BadRequestException('Choose the sheet (.xlsx) and/or the Word files (.docx).'); }
    if (sheets.length > 1) { this.jobs.delete(k); throw new BadRequestException('Upload one sheet (.xlsx) at a time.'); }
    void this.run(job, p.monthIndex, files).catch((e) => { job.error = String(e?.response?.message || e?.message || e).slice(0, 400); this.log.warn(`bulk ${k}: ${job.error}`); })
      .finally(() => { job.finishedAt = new Date().toISOString(); job.phase = 'finished'; });
    return { started: true };
  }

  private row(job: BulkJob, no: number): BulkRow { return job.rows[no - 1]; }
  private say(job: BulkJob, no: number, text: string) { this.row(job, no).steps.push(text.slice(0, 400)); }
  private msg(e: any): string { const m = e?.response?.message; return String(Array.isArray(m) ? m.join('; ') : m || e?.message || e || 'Failed').slice(0, 380); }

  private async run(job: BulkJob, monthIndex: number, filesIn: FileIn[]) {
    const { layer, customerId, options } = job;
    const month = job.month || `M${monthIndex}`;
    let files: FileIn[] | null = filesIn;
    const touched = new Set<number>();
    // ---- 1 upload ----
    job.phase = 'upload';
    const sheets = files.filter((f) => /\.xlsx$/i.test(f.originalname)); const docs = files.filter((f) => /\.docx$/i.test(f.originalname));
    if (sheets.length) {
      const r = await this.sheet.importFiles(layer, customerId, month, files, options.replaceLive);
      job.notes.push(...r.notes);
      for (const x of r.rows) {
        this.say(job, x.no, `Upload: ${x.result}${x.score != null ? ` · SEO ${x.score}` : ''}${x.words != null ? ` · ${x.words} words` : ''}${x.problems.length ? ' — ' + x.problems.join(' ') : ''}`);
        if (x.result === 'saved' || x.result === 'partial') touched.add(x.no); else if (x.result === 'blocked') this.row(job, x.no).result = 'stopped';
      }
    } else if (docs.length) {
      const byNo = new Map<number, FileIn>();
      for (const d of docs) {
        const m = /^\s*0*(\d{1,3})\s*[-_ .]/.exec(d.originalname.replace(/^.*[\\/]/, ''));
        const no = m ? parseInt(m[1], 10) : 0;
        if (!no || no > job.rows.length) { job.notes.push(`"${d.originalname}": the file name must start with the blog number (1-${job.rows.length}), e.g. 05-best-bike.docx. Not used.`); continue; }
        if (byNo.has(no)) { job.notes.push(`Two Word files start with ${no}; only "${byNo.get(no)!.originalname}" is used.`); continue; }
        byNo.set(no, d);
      }
      job.total = byNo.size; job.done = 0;
      for (const [no, d] of [...byNo.entries()].sort((a, b) => a[0] - b[0])) {
        try {
          const x = await this.sheet.importDoc(layer, customerId, month, no, d, options.replaceLive);
          this.say(job, no, `Upload: ${x.result} · SEO ${x.score} · ${x.words} words${x.warnings.length ? ' — ' + x.warnings.join(' ') : ''}`);
          touched.add(no);
        } catch (e) { this.say(job, no, `Upload: not saved — ${this.msg(e)}`); this.row(job, no).result = 'stopped'; }
        job.done++;
      }
    }
    files = null; filesIn.length = 0; // the buffers are not needed any more
    // Which blogs go on: the ones just uploaded; without any file, every blog that already has an article.
    let rows = await this.layers.ensure(layer, await this.layers.monthOf(customerId, month));
    const noOf = (site: string) => rows.findIndex((x) => x.site === site) + 1;
    const targets = rows.filter((r) => (touched.size ? touched.has(noOf(r.site)) : !!(r.content && r.content.trim()))).map((r) => noOf(r.site)).filter((n) => this.row(job, n).result !== 'stopped');
    if (!touched.size && !targets.length) { job.notes.push('There is no article to work on. Upload the Word files first.'); return; }
    job.total = targets.length;
    // ---- 2 audit ----
    job.phase = 'audit'; job.done = 0;
    const ready: number[] = [];
    for (const no of targets) {
      try {
        const a = await this.layers.audit(layer, customerId, month, no);
        const fails = a.items.filter((i) => i.status === 'fail');
        this.say(job, no, `Audit ${a.score}/100 · ${a.counts.fail} fail · ${a.counts.warn} to improve${fails.length ? ' — ' + fails.map((f) => f.label).join('; ') : ''}`);
        if (fails.length) { this.row(job, no).result = 'stopped'; } else ready.push(no);
      } catch (e) { this.say(job, no, `Audit: ${this.msg(e)}`); this.row(job, no).result = 'stopped'; }
      job.done++;
    }
    // ---- 3 internal review ----
    let signed = ready.slice();
    if (options.review) {
      job.phase = 'review'; job.done = 0; job.total = ready.length; signed = [];
      for (const no of ready) {
        try { const s = await this.layers.review(layer, customerId, month, no, { all: true, by: options.reviewer }); this.say(job, no, `Internal review: ${s.complete ? 'signed off by ' + options.reviewer : `${s.done} of ${s.total}`}`); signed.push(no); }
        catch (e) { this.say(job, no, `Internal review: ${this.msg(e)}`); }
        job.done++;
      }
    }
    // ---- 4 update live / 5 publish ----
    rows = await this.layers.ensure(layer, await this.layers.monthOf(customerId, month));
    const statusOf = (no: number) => rows.find((r) => noOf(r.site) === no)?.status;
    const liveNos = signed.filter((n) => statusOf(n) === 'published');
    const newNos = signed.filter((n) => statusOf(n) !== 'published');
    if (options.updateLive) {
      job.phase = 'update live'; job.done = 0; job.total = liveNos.length;
      for (const no of liveNos) {
        try { const r = await this.layers.updateLive(layer, customerId, month, no, false, false); this.say(job, no, `Update live post: ${r.ok ? 'done' : 'refused'} — ${r.text}`); if (!r.ok) this.row(job, no).result = 'stopped'; }
        catch (e) { this.say(job, no, `Update live post: ${this.msg(e)}`); this.row(job, no).result = 'stopped'; }
        job.done++;
      }
    } else for (const no of liveNos) this.say(job, no, 'Update live post: not requested (the new text is saved, press "Update live post" in the row).');
    if (options.publish) {
      job.phase = 'publish'; job.done = 0; job.total = newNos.length;
      for (const no of newNos) {
        try { const r: any = await this.layers.publish(layer, customerId, month, no, false); const ok = r?.status === 'published'; this.say(job, no, `Publish: ${ok ? 'published' : 'refused'}${r?.message ? ' — ' + String(r.message).slice(0, 300) : ''}${ok && r?.url ? ' · ' + r.url : ''}`); if (!ok) this.row(job, no).result = 'stopped'; }
        catch (e) { this.say(job, no, `Publish: ${this.msg(e)}`); this.row(job, no).result = 'stopped'; }
        job.done++;
      }
    } else for (const no of newNos) this.say(job, no, 'Publish: not requested.');
    for (const r of job.rows) if (r.result === 'waiting') r.result = r.steps.length ? 'done' : 'skipped';
  }
}
