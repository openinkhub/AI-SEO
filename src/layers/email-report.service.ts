import { Injectable } from '@nestjs/common';
import PDFDocument = require('pdfkit');
import { EmailMarketingService, PickOut } from './email-marketing.service';

// Branded PDF of the Email Marketing links: white page, navy and brass, no black. Built on the server with pdfkit (standard fonts).
const NAVY = '#12264A', BRASS = '#B8863B', BRASS_TEXT = '#8A5F1C', BRASS_SOFT = '#FBF5EA', TINT = '#F4F7FC', LINE = '#E3E8F1';
const INK = '#2B3A55', MUTED = '#5F6F8C', GOOD = '#2E7D4F', WARN = '#B26A00', BAD = '#B3261E', LINKC = '#1A4FA0';
const M = 48;

// Standard PDF fonts hold Latin text only: smart punctuation becomes plain, anything else is left out.
const clean = (s: unknown): string => String(s ?? '')
  .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...').replace(/\u2022/g, '-')
  .replace(/[^\x20-\x7E\u00A0-\u00FF]+/g, ' ').replace(/\s+/g, ' ').trim();
const scoreColor = (n: number | null) => (n === null ? MUTED : n >= 80 ? GOOD : n >= 60 ? WARN : BAD);
const day = (iso: string | null | undefined) => (iso ? String(iso).slice(0, 10) : '');

@Injectable()
export class EmailReportService {
  constructor(private readonly email: EmailMarketingService) {}

  async build(): Promise<{ buffer: Buffer; filename: string }> {
    const d = await this.email.urls();
    const today = new Date().toISOString().slice(0, 10);
    const doc = new PDFDocument({ size: 'A4', margin: M, bufferPages: true, info: { Title: 'Email Marketing Link Report', Author: 'Openink Hub', Subject: 'Indexed links with SEO audit and Google snapshot' } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    const done = new Promise<Buffer>((res) => doc.on('end', () => res(Buffer.concat(chunks))));
    const W = doc.page.width, CW = W - 2 * M, BOTTOM = doc.page.height - 64;

    const topBar = () => { doc.rect(0, 0, W, 6).fill(NAVY); doc.rect(0, 6, W, 3).fill(BRASS); };
    doc.on('pageAdded', topBar);
    topBar();
    const ensure = (h: number) => { if (doc.y + h > BOTTOM) doc.addPage(); };
    const text = (s: string, o: { size?: number; bold?: boolean; color?: string; x?: number; width?: number; link?: string; underline?: boolean; gap?: number } = {}) => {
      doc.font(o.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(o.size || 9.5).fillColor(o.color || INK);
      doc.text(s, o.x ?? M, doc.y, { width: o.width ?? CW, link: o.link, underline: o.underline });
      if (o.gap) doc.y += o.gap;
    };
    const h2 = (t: string) => {
      ensure(40); doc.y += 6;
      text(t, { bold: true, size: 11.5, color: NAVY });
      const y = doc.y + 2; doc.rect(M, y, 26, 2).fill(BRASS); doc.y = y + 8;
    };
    const heightOf = (s: string, size: number, bold: boolean, width: number) => doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).heightOfString(s, { width });
    const kv = (k: string, v: string) => {
      const val = clean(v) || '-';
      const hh = Math.max(heightOf(k, 9, false, 130), heightOf(val, 9.5, false, CW - 140)) + 4;
      ensure(hh);
      const y = doc.y;
      doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(k, M, y, { width: 130 });
      doc.font('Helvetica').fontSize(9.5).fillColor(INK).text(val, M + 140, y, { width: CW - 140 });
      doc.y = y + hh;
    };

    // ---- Cover
    doc.y = 64;
    doc.font('Helvetica-Bold').fontSize(11).fillColor(BRASS_TEXT).text('OPENINK HUB', M, doc.y, { characterSpacing: 3, width: CW });
    doc.y += 10;
    text('Email Marketing Link Report', { size: 27, bold: true, color: NAVY, gap: 6 });
    text('Indexed links on different sites, each with its SEO audit and a Google snapshot.', { size: 11, color: MUTED, gap: 4 });
    text('Prepared ' + today, { size: 9.5, color: MUTED, gap: 18 });

    // summary table
    const cols = [{ t: '#', w: 26 }, { t: 'Link type', w: 128 }, { t: 'Site', w: 150 }, { t: 'DA', w: 34 }, { t: 'SEO score', w: 72 }, { t: 'Google snapshot', w: 89 }];
    let y = doc.y;
    doc.rect(M, y, CW, 24).fill(NAVY);
    let x = M;
    cols.forEach((c) => { doc.font('Helvetica-Bold').fontSize(9).fillColor('#FFFFFF').text(c.t, x + 8, y + 8, { width: c.w - 10, lineBreak: false }); x += c.w; });
    y += 24;
    d.picks.forEach((p, i) => {
      doc.rect(M, y, CW, 32).fill(i % 2 ? '#FFFFFF' : TINT);
      doc.rect(M, y + 31.5, CW, 0.6).fill(LINE);
      const a = p.audit, sn = p.snapshot;
      const cells = [
        String(p.slot), p.label,
        p.pick ? clean(p.pick.name) + ' (' + p.pick.host + ')' : 'No indexed link yet',
        p.pick ? (p.pick.da === null ? '-' : String(p.pick.da)) : '-',
        a && a.found ? a.score + ' / 100' : (p.pick ? 'No audit' : '-'),
        sn ? (sn.error ? 'Failed' : 'Captured ' + day(sn.capturedAt)) : (p.pick ? 'Not captured' : '-'),
      ];
      x = M;
      cols.forEach((c, k) => {
        const col = k === 4 && a && a.found ? scoreColor(a.score) : INK;
        doc.font(k === 4 || k === 1 ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5).fillColor(col).text(cells[k], x + 8, y + 6, { width: c.w - 12, height: 24, ellipsis: true });
        x += c.w;
      });
      y += 32;
    });
    doc.y = y + 16;
    text('How the links are chosen', { bold: true, size: 10.5, color: NAVY, gap: 2 });
    text(clean(d.rule) + ' Each link must be on the Google indexing list; a site whose sitemap shows a problem in Search Console is skipped. The SEO audit is the Openink audit of the page, collected from the site. The Google snapshot is a "site:" search of the exact address, saved on the date shown.', { size: 9, color: MUTED });

    // ---- One page per link
    for (const p of d.picks) { doc.addPage(); this.linkPage(doc, p, { text, h2, kv, ensure, heightOf, CW }); }

    // ---- Footer on every page
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0;
      const fy = doc.page.height - 38;
      doc.rect(M, fy - 8, CW, 0.7).fill(LINE);
      doc.font('Helvetica').fontSize(8).fillColor(MUTED).text('Openink Hub  |  info@openinkhub.io  |  +91 7004411727', M, fy, { width: CW - 80, lineBreak: false });
      doc.font('Helvetica').fontSize(8).fillColor(MUTED).text('Page ' + (i + 1) + ' of ' + range.count, W - M - 80, fy, { width: 80, align: 'right', lineBreak: false });
    }
    doc.end();
    return { buffer: await done, filename: `openink-email-marketing-report-${today}.pdf` };
  }

  private linkPage(doc: PDFKit.PDFDocument, p: PickOut, u: {
    text: (s: string, o?: any) => void; h2: (t: string) => void; kv: (k: string, v: string) => void; ensure: (h: number) => void;
    heightOf: (s: string, size: number, bold: boolean, width: number) => number; CW: number;
  }) {
    const { text, h2, kv, ensure, heightOf, CW } = u;
    doc.y = 40;
    // chip
    const chip = p.slot + '  -  ' + p.label;
    doc.font('Helvetica-Bold').fontSize(9);
    const cw = doc.widthOfString(chip) + 20;
    doc.roundedRect(M, doc.y, cw, 20, 10).fill(BRASS_SOFT);
    doc.font('Helvetica-Bold').fontSize(9).fillColor(BRASS_TEXT).text(chip, M + 10, doc.y + 6, { width: cw, lineBreak: false });
    doc.y += 32;
    if (!p.pick) { text('No Google-indexed link of this kind was found yet on the top sites.', { size: 11, color: MUTED }); return; }
    const x = p.pick, a = p.audit;
    text(clean(a && a.title) || clean(x.url), { size: 16, bold: true, color: NAVY, gap: 4 });
    text(x.url, { size: 9, color: LINKC, link: x.url, underline: true, gap: 8 });
    kv('Site', `${clean(x.name)} (${x.host})${x.da === null ? '' : ', DA ' + x.da}`);
    kv('Authority', [x.da === null ? '' : 'DA ' + x.da, x.pa === null ? '' : 'PA ' + x.pa, x.ss === null ? '' : 'Spam score ' + x.ss].filter(Boolean).join('   |   ') || 'Not in the Master sheet');
    kv('Google indexing', clean(x.coverage) || 'Indexed');
    kv('Sitemap', x.sitemap === 'ok' ? 'OK - read in Search Console, no problem' + (x.sitemapNote ? ' (' + x.sitemapNote + ')' : '') : 'Not read in Search Console yet');
    if (a && a.found) { kv('Published', a.published || '-'); kv('Last modified', a.modified || '-'); kv('Audit checked', a.checkedAt || '-'); }
    doc.y += 8;

    // ---- SEO audit
    h2('SEO audit');
    if (!a || !a.found) { text('No SEO audit report is stored for this link yet.', { color: MUTED, gap: 6 }); }
    else {
      ensure(90);
      const sy = doc.y, col = scoreColor(a.score);
      doc.roundedRect(M, sy, 120, 74, 6).fill(TINT);
      doc.font('Helvetica-Bold').fontSize(30).fillColor(col).text(String(a.score), M, sy + 12, { width: 120, align: 'center', lineBreak: false });
      doc.font('Helvetica').fontSize(9).fillColor(MUTED).text('Score - ' + (clean(a.band) || 'audit'), M, sy + 52, { width: 120, align: 'center', lineBreak: false });
      const items: [string, number, string][] = [['Passed', a.counts.pass, GOOD], ['Warnings', a.counts.warn, WARN], ['Failed', a.counts.fail, BAD], ['Info', a.counts.info, MUTED]];
      items.forEach((it, i) => {
        const bx = M + 132 + i * 92;
        doc.roundedRect(bx, sy, 84, 74, 6).lineWidth(0.8).strokeColor(LINE).stroke();
        doc.font('Helvetica-Bold').fontSize(22).fillColor(it[2]).text(String(it[1]), bx, sy + 14, { width: 84, align: 'center', lineBreak: false });
        doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(it[0], bx, sy + 48, { width: 84, align: 'center', lineBreak: false });
      });
      doc.y = sy + 74 + 14;

      text('What needs attention', { bold: true, size: 10, color: NAVY, gap: 3 });
      if (!a.attention.length) text('Nothing needs attention: every check passed.', { color: GOOD, gap: 6 });
      a.attention.slice(0, 14).forEach((it) => {
        const label = clean(it.label) + (it.status ? '  (' + it.status + ')' : ''), det = clean(it.detail);
        ensure(heightOf(label, 9.5, true, CW - 16) + (det ? heightOf(det, 9, false, CW - 16) : 0) + 10);
        const y0 = doc.y;
        doc.circle(M + 4, y0 + 5, 3).fill(it.status === 'fail' ? BAD : WARN);
        doc.font('Helvetica-Bold').fontSize(9.5).fillColor(NAVY).text(label, M + 16, y0, { width: CW - 16 });
        if (det) doc.font('Helvetica').fontSize(9).fillColor(INK).text(det, M + 16, doc.y, { width: CW - 16 });
        doc.y += 5;
      });
      if (a.attention.length > 14) text('... and ' + (a.attention.length - 14) + ' more in the full audit.', { size: 8.5, color: MUTED, gap: 4 });

      doc.y += 4;
      text('Page checks', { bold: true, size: 10, color: NAVY, gap: 3 });
      kv('HTTP status', a.live.status === null ? '-' : String(a.live.status));
      kv('Indexable', a.live.noindex === null ? '-' : a.live.noindex ? 'No - the page asks search engines not to index it' : 'Yes');
      kv('Canonical link', a.live.canonicalOk === null ? '-' : a.live.canonicalOk ? 'Correct' : 'Needs a fix');
      kv('H1 headings', a.live.h1 === null ? '-' : String(a.live.h1));
      kv('Structured data', a.live.schema.length ? a.live.schema.join(', ') : 'None found');
      kv('Links on the page', `${a.links.total} in total: ${a.links.internal} internal, ${a.links.external} external, ${a.links.dofollow} dofollow, ${a.links.broken} broken`);
    }

    // ---- Google snapshot
    doc.y += 6;
    h2('Google snapshot');
    const sn = p.snapshot;
    if (!sn) { text('No Google snapshot has been captured for this link yet. Use "Capture Google snapshots" on the Email Marketing page, then generate the PDF again.', { color: MUTED }); return; }
    const inW = CW - 28;
    const disp = clean(sn.displayedLink) || clean(sn.link) || x.url;
    const ttl = clean(sn.title), snp = clean(sn.snippet);
    const msg = sn.error ? clean(sn.error) : !sn.found ? 'Google returned no result for this search.' : '';
    const bodyH = msg ? heightOf(msg, 10, false, inW) : 12 + heightOf(ttl || disp, 13, true, inW) + 4 + (snp ? heightOf(snp, 9.5, false, inW) : 0);
    const boxH = 12 + 12 + 10 + bodyH + 10 + 12 + 10;
    ensure(boxH + 6);
    const by = doc.y;
    doc.roundedRect(M, by, CW, boxH, 6).lineWidth(0.8).strokeColor(LINE).stroke();
    doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(clean(`Google search: ${sn.query}   |   captured ${day(sn.capturedAt)}`), M + 14, by + 10, { width: inW, lineBreak: false });
    doc.rect(M + 14, by + 26, inW, 0.6).fill(LINE);
    let cy = by + 36;
    if (msg) { doc.font('Helvetica').fontSize(10).fillColor(sn.error ? BAD : MUTED).text(msg, M + 14, cy, { width: inW }); }
    else {
      doc.font('Helvetica').fontSize(8.5).fillColor(GOOD).text(disp, M + 14, cy, { width: inW, lineBreak: false, ellipsis: true });
      cy += 12;
      doc.font('Helvetica-Bold').fontSize(13).fillColor(LINKC).text(ttl || disp, M + 14, cy, { width: inW });
      cy = doc.y + 4;
      if (snp) doc.font('Helvetica').fontSize(9.5).fillColor(INK).text(snp, M + 14, cy, { width: inW });
    }
    doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text(
      sn.found ? `Position ${sn.position ?? 1}${sn.totalResults ? '   |   about ' + sn.totalResults + ' result' + (sn.totalResults === 1 ? '' : 's') : ''}` : 'Position -',
      M + 14, by + boxH - 22, { width: inW, lineBreak: false });
    doc.y = by + boxH + 8;
  }
}
