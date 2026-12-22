import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';
import { jsonText } from '../database/json-column';

// Guest Post plan details of ONE blog (Layers 31-34), kept in their own table: the permanent, readable copy of what the Admin uploaded in the Excel sheet
// (and the text of the Word file). The post row also carries it (row.sheet) for the publishing code; if that ever comes back empty it is rebuilt from here.
@Entity('layer31_plans')
@Unique('layer31_plan_slot', ['projectId', 'layerNo', 'site'])
@Index('layer31_plan_customer', ['customerId', 'monthIndex'])
export class Layer31Plan {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column() customerId: string;
  @Column() projectId: string;
  @Column({ type: 'int' }) monthIndex: number;
  @Column({ type: 'int' }) layerNo: number;
  @Column({ type: 'int' }) blogNo: number;
  @Column({ type: 'varchar', length: 255 }) site: string;
  @Column({ type: 'text', nullable: true }) topic: string | null;
  @Column({ type: 'varchar', length: 300, nullable: true }) slug: string | null;
  @Column({ type: 'int', nullable: true }) primaryNo: number | null;
  @Column({ type: 'text', nullable: true }) secondary: string | null;
  @Column({ type: 'text', nullable: true }) additional: string | null;
  @Column({ type: 'text', nullable: true }) imageAlt: string | null;
  @Column({ type: 'int', nullable: true }) wordTarget: number | null;
  @Column({ type: 'text', nullable: true }) aeo: string | null;
  @Column({ type: 'text', nullable: true }) excerpt: string | null;
  @Column({ type: 'text', nullable: true }) anchorText: string | null;
  @Column({ type: 'varchar', length: 120, nullable: true }) anchorType: string | null;
  @Column({ type: 'varchar', length: 120, nullable: true }) linkType: string | null;
  @Column({ type: 'varchar', length: 255, nullable: true }) placement: string | null;
  @Column({ type: 'text', nullable: true }) targetUrl: string | null;
  @Column({ type: 'text', nullable: true }) outboundUrl: string | null;
  @Column({ type: 'text', nullable: true }) outboundAnchor: string | null;
  @Column({ type: 'text', nullable: true }) sourceUrl: string | null;
  @Column({ type: 'text', nullable: true }) sourceName: string | null;
  @Column({ type: 'text', nullable: true }) page2Url: string | null;
  @Column({ type: 'text', nullable: true }) anchor2: string | null;
  @Column(jsonText) faq: { q: string; a: string }[] | null;
  @Column({ type: 'varchar', length: 300, nullable: true }) docFile: string | null;
  @Column({ type: 'varchar', length: 300, nullable: true }) docTitle: string | null;
  @Column({ type: 'text', nullable: true }) docImageAlt: string | null;
  @Column({ type: 'longtext', nullable: true }) docHtml: string | null;
  @Column({ type: 'varchar', length: 40, nullable: true }) uploadedAt: string | null;
  @CreateDateColumn() createdAt: Date;
  @UpdateDateColumn() updatedAt: Date;
}

type Sheet = Record<string, any>;
const s = (v: unknown): string | null => { const t = v === null || v === undefined ? '' : String(v); return t.trim() ? t : null; };
const n = (v: unknown): number | null => { const x = Number(v); return Number.isFinite(x) && v !== null && v !== '' ? Math.trunc(x) : null; };

// row.sheet -> plan columns (the part of the sheet that is plan data; lastCheck stays on the post row)
export function planValues(sh: Sheet): Partial<Layer31Plan> {
  return {
    topic: s(sh.topic), slug: s(sh.slug)?.slice(0, 300) || null, primaryNo: n(sh.primary), secondary: s(sh.secondary), additional: s(sh.additional), imageAlt: s(sh.imageAlt),
    wordTarget: n(sh.wordTarget), aeo: s(sh.aeo), excerpt: s(sh.excerpt), anchorText: s(sh.anchorText), anchorType: s(sh.anchorType)?.slice(0, 120) || null,
    linkType: s(sh.linkType)?.slice(0, 120) || null, placement: s(sh.placement)?.slice(0, 255) || null, targetUrl: s(sh.targetUrl), outboundUrl: s(sh.outboundUrl),
    outboundAnchor: s(sh.outboundAnchor), sourceUrl: s(sh.sourceUrl), sourceName: s(sh.sourceName), page2Url: s(sh.page2Url), anchor2: s(sh.anchor2),
    faq: Array.isArray(sh.faq) ? sh.faq : [], docFile: s(sh.docFile)?.slice(0, 300) || null, docTitle: s(sh.docTitle)?.slice(0, 300) || null, docImageAlt: s(sh.docImageAlt),
    docHtml: s(sh.docHtml), uploadedAt: s(sh.uploadedAt)?.slice(0, 40) || null,
  };
}

// plan columns -> row.sheet (same keys the upload code writes)
export function sheetOf(p: Layer31Plan): Sheet {
  return {
    topic: p.topic || '', slug: p.slug || '', primary: p.primaryNo ?? 0, secondary: p.secondary || '', additional: p.additional || '', imageAlt: p.imageAlt || '',
    wordTarget: p.wordTarget, aeo: p.aeo || '', excerpt: p.excerpt || '', anchorText: p.anchorText || '', anchorType: p.anchorType || '', linkType: p.linkType || '',
    placement: p.placement || '', targetUrl: p.targetUrl || '', outboundUrl: p.outboundUrl || '', outboundAnchor: p.outboundAnchor || '', sourceUrl: p.sourceUrl || '',
    sourceName: p.sourceName || '', page2Url: p.page2Url || '', anchor2: p.anchor2 || '', faq: p.faq || [], docFile: p.docFile, docHtml: p.docHtml, docTitle: p.docTitle,
    docImageAlt: p.docImageAlt, uploadedAt: p.uploadedAt,
  };
}

// What the Admin sees in the table (no Word text, which is large).
export function planView(p: Layer31Plan) {
  const { docHtml, ...rest } = p as any; // eslint-disable-line @typescript-eslint/no-unused-vars
  return { ...rest, hasWord: !!p.docHtml, faqCount: Array.isArray(p.faq) ? p.faq.length : 0 };
}
