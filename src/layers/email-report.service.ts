
import { Injectable } from '@nestjs/common';
import PDFDocument = require('pdfkit');
import { EmailMarketingService, PickOut } from './email-marketing.service';

// Branded report of the Email Marketing links: white page, navy and brass, no black.
// PDF: built on the server with pdfkit (standard fonts), exactly one page per link (5 pages). HTML: email-safe version of the same report.
const NAVY = '#12264A', BRASS = '#B8863B', BRASS_TEXT = '#8A5F1C', BRASS_SOFT = '#FBF5EA', TINT = '#F4F7FC', LINE = '#E3E8F1';
const INK = '#2B3A55', MUTED = '#5F6F8C', GOOD = '#2E7D4F', WARN = '#B26A00', BAD = '#B3261E', LINKC = '#1A4FA0';
const M = 48;

// Standard PDF fonts hold Latin text only: smart punctuation becomes plain, anything else is left out.
const clean = (s: unknown): string => String(s ?? '')
  .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...').replace(/\u2022/g, '-')
  .replace(/[^\x20-\x7E\u00A0-\u00FF]+/g, ' ').replace(/\s+/g, ' ').trim();
const scoreColor = (n: number | null) => (n === null ? MUTED : n >= 80 ? GOOD : n >= 60 ? WARN : BAD);
// Wording used in the reports only.
const labelOf = (l: string): string => (l === 'Admin Published Article' ? 'Blog/Article' : l);
const day = (iso: string | null | undefined) => (iso ? String(iso).slice(0, 10) : '');
const esc = (s: unknown): string => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Failed checks first, then warnings.
const byStatus = <T extends { status?: string }>(l: T[]): T[] => [...l].sort((a, b) => (a.status === 'fail' ? 0 : 1) - (b.status === 'fail' ? 0 : 1));

@Injectable()
export class EmailReportService {
  constructor(private readonly email: EmailMarketingService) {}

  async build(): Promise<{ buffer: Buffer; filename: string }> {
    const d = await this.email.urls();
    const today = new Date().toISOString().slice(0, 10);
    const doc = new PDFDocument({ size: 'A4', margin: M, bufferPages: true, info: { Title: 'SEO Audit Report Backlinks', Author: 'Openink Hub', Subject: 'Indexed links with SEO audit and Google snapshot' } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    const done = new Promise<Buffer>((res) => doc.on('end', () => res(Buffer.concat(chunks))));
    const W = doc.page.width, CW = W - 2 * M, BOTTOM = doc.page.height - 56;

    const topBar = () => { doc.rect(0, 0, W, 6).fill(NAVY); doc.rect(0, 6, W, 3).fill(BRASS); };
    doc.on('pageAdded', topBar);
    topBar();
    const text = (s: string, o: { size?: number; bold?: boolean; color?: string; x?: number; width?: number; link?: string; underline?: boolean; gap?: number; lines?: number } = {}) => {
      const size = o.size || 9.5;
      doc.font(o.bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(o.color || INK);
      doc.text(s, o.x ?? M, doc.y, { width: o.width ?? CW, link: o.link, underline: o.underline, ...(o.lines ? { height: o.lines * size * 1.2, ellipsis: true } : {}) });
      if (o.gap) doc.y += o.gap;
    };
    const h2 = (t: string) => {
      doc.y += 4;
      text(t, { bold: true, size: 11, color: NAVY });
      const y = doc.y + 1; doc.rect(M, y, 26, 2).fill(BRASS); doc.y = y + 7;
    };
    const heightOf = (s: string, size: number, bold: boolean, width: number) => doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).heightOfString(s, { width });
    const kv = (k: string, v: string) => {
      const val = clean(v) || '-';
      const hh = Math.max(heightOf(k, 9, false, 110), heightOf(val, 9, false, CW - 120)) + 3;
      const y = doc.y;
      doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(k, M, y, { width: 110 });
      doc.font('Helvetica').fontSize(9).fillColor(INK).text(val, M + 120, y, { width: CW - 120 });
      doc.y = y + hh;
    };

    // ---- One page per link (5 links = 5 pages)
    d.picks.forEach((p, i) => {
      if (i > 0) doc.addPage();
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(BRASS_TEXT).text('OPENINK HUB   |   SEO AUDIT REPORT BACKLINKS', M, 26, { characterSpacing: 1.4, width: CW - 120, lineBreak: false });
      doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text(`Link ${i + 1} of ${d.picks.length}   |   ${today}`, W - M - 140, 26, { width: 140, align: 'right', lineBreak: false });
      this.linkPage(doc, p, { text, h2, kv, heightOf, CW, BOTTOM });
    });

    // ---- Footer on every page
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0;
      const fy = doc.page.height - 34;
      doc.rect(M, fy - 8, CW, 0.7).fill(LINE);
      doc.font('Helvetica').fontSize(8).fillColor(MUTED).text('Openink Hub  |  info@openinkhub.io  |  +91 7004411727', M, fy, { width: CW - 80, lineBreak: false });
      doc.font('Helvetica').fontSize(8).fillColor(MUTED).text('Page ' + (i + 1) + ' of ' + range.count, W - M - 80, fy, { width: 80, align: 'right', lineBreak: false });
    }
    doc.end();
    return { buffer: await done, filename: `openink-seo-audit-report-backlinks-${today}.pdf` };
  }

  private linkPage(doc: PDFKit.PDFDocument, p: PickOut, u: {
    text: (s: string, o?: any) => void; h2: (t: string) => void; kv: (k: string, v: string) => void;
    heightOf: (s: string, size: number, bold: boolean, width: number) => number; CW: number; BOTTOM: number;
  }) {
    const { text, h2, kv, heightOf, CW, BOTTOM } = u;
    doc.y = 46;
    // chip
    const chip = p.slot + '  -  ' + labelOf(p.label);
    doc.font('Helvetica-Bold').fontSize(9);
    const cw = doc.widthOfString(chip) + 20;
    doc.roundedRect(M, doc.y, cw, 18, 9).fill(BRASS_SOFT);
    doc.font('Helvetica-Bold').fontSize(9).fillColor(BRASS_TEXT).text(chip, M + 10, doc.y + 5, { width: cw, lineBreak: false });
    doc.y += 28;
    if (!p.pick) { text('No Google-indexed link of this kind was found yet on the top sites.', { size: 11, color: MUTED }); return; }
    const x = p.pick, a = p.audit;
    text(clean(a && a.title) || clean(x.url), { size: 15, bold: true, color: NAVY, gap: 3, lines: 2 });
    text(x.url, { size: 8.5, color: LINKC, link: x.url, underline: true, gap: 6, lines: 1 });
    kv('Site', 'https://' + x.host);
    kv('Indexing', (clean(x.coverage) || 'Indexed') + '   |   Sitemap: ' + (x.sitemap === 'ok' ? 'OK, no problem' + (x.sitemapNote ? ' (' + clean(x.sitemapNote) + ')' : '') : 'not read in Search Console yet'));
    if (a && a.found) kv('Dates', `Published ${a.published || '-'}   |   Last modified ${a.modified || '-'}   |   Audit checked ${a.checkedAt || '-'}`);

    // ---- Authority, PageSpeed and score cards
    const mini = (bx: number, by: number, w: number, val: string, label: string, col: string) => {
      doc.roundedRect(bx, by, w, 40, 6).lineWidth(0.8).strokeColor(LINE).stroke();
      doc.font('Helvetica-Bold').fontSize(16).fillColor(col).text(val, bx, by + 6, { width: w, align: 'center', lineBreak: false });
      doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text(label, bx, by + 27, { width: w, align: 'center', lineBreak: false });
    };
    const caption = (s: string, cx: number, cy: number) => doc.font('Helvetica-Bold').fontSize(7).fillColor(BRASS_TEXT).text(s, cx, cy, { characterSpacing: 1, width: CW, lineBreak: false });
    const num = (n: number | null | undefined) => (n === null || n === undefined ? '-' : String(n));
    const psC = (n: number | null | undefined) => (n === null || n === undefined ? MUTED : n >= 90 ? GOOD : n >= 50 ? WARN : BAD);
    doc.y += 6;
    const r1 = doc.y;
    caption('AUTHORITY', M, r1); caption('GOOGLE PAGESPEED INSIGHTS (MOBILE)', M + 206, r1);
    mini(M, r1 + 10, 60, num(x.da), 'DA', NAVY); mini(M + 66, r1 + 10, 60, num(x.pa), 'PA', NAVY);
    mini(M + 132, r1 + 10, 60, num(x.ss), 'Spam score', x.ss === null ? MUTED : x.ss <= 5 ? GOOD : x.ss <= 15 ? WARN : BAD);
    const pss = p.pagespeed;
    ([['Performance', pss && pss.scores.performance], ['Accessibility', pss && pss.scores.accessibility], ['Best practices', pss && pss.scores.bestPractices], ['SEO', pss && pss.scores.seo]] as [string, number | null | undefined][])
      .forEach((s, i) => mini(M + 206 + i * 74, r1 + 10, 68, num(s[1]), s[0], psC(s[1])));
    doc.y = r1 + 54;
    const short: Record<string, string> = { 'First Contentful Paint': 'FCP', 'Largest Contentful Paint': 'LCP', 'Total Blocking Time': 'TBT', 'Cumulative Layout Shift': 'CLS', 'Speed Index': 'Speed Index' };
    text(pss ? 'Mobile  |  ' + pss.metrics.map((m) => (short[m.label] || m.label) + ' ' + clean(m.value)).join('  |  ') + '  |  run ' + day(pss.capturedAt) : 'PageSpeed Insights has not been run for this link yet.', { size: 8, color: MUTED, gap: 4, lines: 1 });
    const cds = a && a.cards;
    if (cds) {
      const r2 = doc.y;
      caption('SEO  |  AEO  |  GEO  |  AIO  |  E-E-A-T  SCORES  (FROM THE AUDIT CHECKS)', M, r2);
      ([['SEO', cds.seo], ['AEO', cds.aeo], ['GEO', cds.geo], ['AIO', cds.aio], ['E-E-A-T', cds.eeat]] as [string, { score: number | null }][])
        .forEach((s, i) => mini(M + i * 101, r2 + 10, 95, s[1].score === null ? 'n/a' : String(s[1].score), s[0], s[1].score === null ? MUTED : scoreColor(s[1].score)));
      doc.y = r2 + 54;
      const ep = cds.eeatParts;
      text(`E-E-A-T parts:  Experience ${num(ep.experience)}  |  Expertise ${num(ep.expertise)}  |  Authoritativeness ${num(ep.authority)}  |  Trust ${num(ep.trust)}`, { size: 8, color: MUTED, gap: 2, lines: 1 });
    }

    // The Google snapshot is measured first so the audit lists can use the room that is left.
    const sn = p.snapshot;
    const inW = CW - 28;
    let snapH = 0, snapMsg = '', disp = '', ttl = '', snp = '';
    if (!sn) { snapMsg = 'No Google snapshot has been captured for this link yet. Use "Capture Google snapshots" on the Email Marketing page, then generate the report again.'; snapH = heightOf(snapMsg, 9, false, CW) + 4; }
    else {
      disp = clean(sn.displayedLink) || clean(sn.link) || x.url; ttl = clean(sn.title); snp = clean(sn.snippet);
      snapMsg = sn.error ? clean(sn.error) : !sn.found ? 'Google returned no result for this search.' : '';
      const tH = Math.min(heightOf(ttl || disp, 12.5, true, inW), 34), sH = snp ? Math.min(heightOf(snp, 9, false, inW), 33) : 0;
      snapH = 12 + 10 + 6 + (snapMsg ? heightOf(snapMsg, 9.5, false, inW) : 11 + tH + 3 + sH) + 8 + 11 + 8;
    }
    const SNAP_BLOCK = 22 + snapH + 10;       // heading + box
    const CHECKS_BLOCK = 16 + 3 * 13 + 6;     // "Page checks" title + 3 lines

    h2('SEO audit');
    if (!a || !a.found) { text('No SEO audit report is stored for this link yet.', { color: MUTED, gap: 6 }); }
    else {
      const sy = doc.y, col = scoreColor(a.score);
      doc.roundedRect(M, sy, 110, 44, 6).fill(TINT);
      doc.font('Helvetica-Bold').fontSize(21).fillColor(col).text(String(a.score), M, sy + 5, { width: 110, align: 'center', lineBreak: false });
      doc.font('Helvetica').fontSize(8).fillColor(MUTED).text('Score - ' + (clean(a.band) || 'audit'), M, sy + 30, { width: 110, align: 'center', lineBreak: false });
      const items: [string, number, string][] = [['Passed', a.counts.pass, GOOD], ['Warnings', a.counts.warn, WARN], ['Failed', a.counts.fail, BAD], ['Info', a.counts.info, MUTED]];
      items.forEach((it, i) => {
        const bx = M + 122 + i * 95;
        doc.roundedRect(bx, sy, 87, 44, 6).lineWidth(0.8).strokeColor(LINE).stroke();
        doc.font('Helvetica-Bold').fontSize(17).fillColor(it[2]).text(String(it[1]), bx, sy + 6, { width: 87, align: 'center', lineBreak: false });
        doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(it[0], bx, sy + 28, { width: 87, align: 'center', lineBreak: false });
      });
      doc.y = sy + 44 + 8;

      text('What needs attention', { bold: true, size: 10, color: NAVY, gap: 3 });
      const att = byStatus(a.attention);
      if (!att.length) text('Nothing needs attention: every check passed.', { color: GOOD, gap: 4 });
      const limit = BOTTOM - SNAP_BLOCK - CHECKS_BLOCK - 14;
      let shown = 0;
      for (const it of att) {
        const label = clean(it.label) + (it.status ? '  (' + it.status + ')' : ''), det = clean(it.detail);
        const ih = heightOf(label, 9, true, CW - 16) + (det ? 10.5 : 0) + 4;
        if (doc.y + ih > limit) break;
        const y0 = doc.y;
        doc.circle(M + 4, y0 + 4.5, 2.8).fill(it.status === 'fail' ? BAD : WARN);
        doc.font('Helvetica-Bold').fontSize(9).fillColor(NAVY).text(label, M + 16, y0, { width: CW - 16 });
        if (det) doc.font('Helvetica').fontSize(8.5).fillColor(INK).text(det, M + 16, doc.y, { width: CW - 16, height: 10.5, ellipsis: true });
        doc.y += 4; shown++;
      }
      if (att.length > shown) text('... and ' + (att.length - shown) + ' more in the full audit (Email Marketing page).', { size: 8, color: MUTED, gap: 2 });

      doc.y += 2;
      text('Page checks', { bold: true, size: 10, color: NAVY, gap: 3 });
      const l = a.live;
      text(`HTTP status ${l.status === null ? '-' : l.status}   |   Indexable: ${l.noindex === null ? '-' : l.noindex ? 'No (noindex)' : 'Yes'}   |   Canonical: ${l.canonicalOk === null ? '-' : l.canonicalOk ? 'Correct' : 'Needs a fix'}   |   H1 headings: ${l.h1 === null ? '-' : l.h1}`, { size: 8.5, gap: 2 });
      text('Structured data: ' + (l.schema.length ? clean(l.schema.join(', ')) : 'None found'), { size: 8.5, gap: 2, lines: 1 });
      text(`Links on the page: ${a.links.total} in total (${a.links.internal} internal, ${a.links.external} external, ${a.links.dofollow} dofollow, ${a.links.broken} broken)`, { size: 8.5, gap: 2 });
    }

    // ---- Google snapshot
    doc.y += 4;
    h2('Google snapshot');
    if (!sn) { text(snapMsg, { color: MUTED, size: 9 }); return; }
    const by = doc.y, boxH = snapH;
    doc.roundedRect(M, by, CW, boxH, 6).lineWidth(0.8).strokeColor(LINE).stroke();
    doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text(clean(`Google search: ${sn.query}   |   captured ${day(sn.capturedAt)}`), M + 14, by + 8, { width: inW, height: 9, lineBreak: false, ellipsis: true });
    doc.rect(M + 14, by + 20, inW, 0.6).fill(LINE);
    let cy = by + 26;
    if (snapMsg) { doc.font('Helvetica').fontSize(9.5).fillColor(sn.error ? BAD : MUTED).text(snapMsg, M + 14, cy, { width: inW }); }
    else {
      doc.font('Helvetica').fontSize(8).fillColor(GOOD).text(disp, M + 14, cy, { width: inW, height: 9.5, lineBreak: false, ellipsis: true });
      cy += 11;
      doc.font('Helvetica-Bold').fontSize(12.5).fillColor(LINKC).text(ttl || disp, M + 14, cy, { width: inW, height: 34, ellipsis: true });
      cy = doc.y + 3;
      if (snp) doc.font('Helvetica').fontSize(9).fillColor(INK).text(snp, M + 14, cy, { width: inW, height: 33, ellipsis: true });
    }
    doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(
      sn.found ? `Position ${sn.position ?? 1}${sn.totalResults ? '   |   about ' + sn.totalResults + ' result' + (sn.totalResults === 1 ? '' : 's') : ''}` : 'Position -',
      M + 14, by + boxH - 18, { width: inW, lineBreak: false });
    doc.y = by + boxH + 4;
  }

  // ---- Email version: one HTML document with inline styles and tables only, ready to paste into a mail.
  async buildHtml(): Promise<{ html: string; filename: string }> {
    const d = await this.email.urls();
    const today = new Date().toISOString().slice(0, 10);
    const F = "font-family:Arial,Helvetica,sans-serif;";
    const td = (s: string, st = '') => `<td style="${F}${st}">${s}</td>`;
    const rows = d.picks.map((p, i) => {
      const a = p.audit;
      const sc = a && a.found ? `<b style="color:${scoreColor(a.score)}">${a.score} / 100</b>` : (p.pick ? 'No audit' : '-');
      return `<tr style="background:${i % 2 ? '#FFFFFF' : TINT}">` +
        td(String(p.slot), `padding:9px 8px;font-size:12px;color:${MUTED}`) + td(`<b>${esc(labelOf(p.label))}</b>`, `padding:9px 8px;font-size:12px;color:${NAVY}`) +
        td(p.pick ? `<a href="https://${esc(p.pick.host)}" style="color:${LINKC};text-decoration:none">https://${esc(p.pick.host)}</a>` : 'No indexed link yet', `padding:9px 8px;font-size:12px;color:${INK}`) +
        td(p.pick && p.pick.da !== null ? String(p.pick.da) : '-', `padding:9px 8px;font-size:12px;color:${INK}`) + td(sc, 'padding:9px 8px;font-size:12px') + `</tr>`;
    }).join('');

    const card = (p: PickOut, i: number): string => {
      const x = p.pick, a = p.audit, sn = p.snapshot;
      let h = `<tr><td style="padding:22px 0 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${LINE};border-radius:8px"><tr><td style="padding:18px 20px">`;
      h += `<span style="${F}display:inline-block;background:${BRASS_SOFT};color:${BRASS_TEXT};font-size:11px;font-weight:bold;padding:4px 12px;border-radius:12px">${p.slot} &nbsp;-&nbsp; ${esc(labelOf(p.label))}</span>`;
      if (!x) return h + `<p style="${F}font-size:13px;color:${MUTED};margin:12px 0 0">No Google-indexed link of this kind was found yet.</p></td></tr></table></td></tr>`;
      h += `<p style="${F}font-size:17px;font-weight:bold;color:${NAVY};margin:12px 0 4px;line-height:1.3">${esc((a && a.title) || x.url)}</p>`;
      h += `<p style="${F}font-size:12px;margin:0 0 10px;word-break:break-all"><a href="${esc(x.url)}" style="color:${LINKC}">${esc(x.url)}</a></p>`;
      h += `<p style="${F}font-size:12px;color:${INK};margin:0 0 12px;line-height:1.6"><b>Google indexing:</b> ${esc(x.coverage || 'Indexed')}<br><b>Sitemap:</b> ${x.sitemap === 'ok' ? 'OK, no problem' : 'not read in Search Console yet'}</p>`;
      const tile = (v: string, l: string, c: string, w: string) => `<td align="center" style="${F}border:1px solid ${LINE};border-radius:6px;padding:7px 2px;width:${w}"><div style="font-size:18px;font-weight:bold;color:${c}">${esc(v)}</div><div style="font-size:10px;color:${MUTED}">${esc(l)}</div></td>`;
      const nv = (n: number | null | undefined) => (n === null || n === undefined ? '-' : String(n));
      const psCol = (n: number | null | undefined) => (n === null || n === undefined ? MUTED : n >= 90 ? GOOD : n >= 50 ? WARN : BAD);
      const cap = (s: string) => `<p style="${F}font-size:10px;letter-spacing:1px;font-weight:bold;color:${BRASS_TEXT};margin:10px 0 4px">${s}</p>`;
      const ps = p.pagespeed, cds = a && a.cards;
      h += cap('AUTHORITY AND GOOGLE PAGESPEED INSIGHTS (MOBILE)') + `<table role="presentation" width="100%" cellpadding="0" cellspacing="4" style="margin:0 -4px"><tr>` +
        tile(nv(x.da), 'DA', NAVY, '12%') + tile(nv(x.pa), 'PA', NAVY, '12%') + tile(nv(x.ss), 'Spam score', x.ss === null ? MUTED : x.ss <= 5 ? GOOD : x.ss <= 15 ? WARN : BAD, '14%') +
        tile(nv(ps && ps.scores.performance), 'Performance', psCol(ps && ps.scores.performance), '15.5%') + tile(nv(ps && ps.scores.accessibility), 'Accessibility', psCol(ps && ps.scores.accessibility), '15.5%') +
        tile(nv(ps && ps.scores.bestPractices), 'Best practices', psCol(ps && ps.scores.bestPractices), '15.5%') + tile(nv(ps && ps.scores.seo), 'PSI SEO', psCol(ps && ps.scores.seo), '15.5%') + `</tr></table>`;
      const short: Record<string, string> = { 'First Contentful Paint': 'FCP', 'Largest Contentful Paint': 'LCP', 'Total Blocking Time': 'TBT', 'Cumulative Layout Shift': 'CLS' };
      h += `<p style="${F}font-size:11px;color:${MUTED};margin:2px 0 0">${ps ? esc(ps.metrics.map((m) => (short[m.label] || m.label) + ' ' + m.value).join(' | ')) + ' | run ' + esc(day(ps.capturedAt)) : 'PageSpeed Insights has not been run for this link yet.'}</p>`;
      if (cds) {
        const sc = (n: number | null) => (n === null ? MUTED : scoreColor(n));
        h += cap('SEO, AEO, GEO, AIO AND E-E-A-T SCORES') + `<table role="presentation" width="100%" cellpadding="0" cellspacing="4" style="margin:0 -4px"><tr>` +
          ([['SEO', cds.seo], ['AEO', cds.aeo], ['GEO', cds.geo], ['AIO', cds.aio], ['E-E-A-T', cds.eeat]] as [string, { score: number | null }][]).map((s) => tile(s[1].score === null ? 'n/a' : String(s[1].score), s[0], sc(s[1].score), '20%')).join('') + `</tr></table>` +
          `<p style="${F}font-size:11px;color:${MUTED};margin:2px 0 0">E-E-A-T parts: Experience ${nv(cds.eeatParts.experience)} | Expertise ${nv(cds.eeatParts.expertise)} | Authoritativeness ${nv(cds.eeatParts.authority)} | Trust ${nv(cds.eeatParts.trust)}</p>`;
      }
      if (a && a.found) {
        const box = (n: number, l: string, c: string) => `<td align="center" style="${F}border:1px solid ${LINE};border-radius:6px;padding:8px 4px;width:25%"><div style="font-size:20px;font-weight:bold;color:${c}">${n}</div><div style="font-size:11px;color:${MUTED}">${l}</div></td>`;
        h += `<table role="presentation" width="100%" cellpadding="0" cellspacing="6" style="margin:0 -6px 8px"><tr><td align="center" style="${F}background:${TINT};border-radius:6px;padding:8px 4px;width:25%"><div style="font-size:24px;font-weight:bold;color:${scoreColor(a.score)}">${a.score}</div><div style="font-size:11px;color:${MUTED}">Score${a.band ? ' - ' + esc(a.band) : ''}</div></td>` +
          box(a.counts.pass, 'Passed', GOOD) + box(a.counts.warn, 'Warnings', WARN) + box(a.counts.fail, 'Failed', BAD) + `</tr></table>`;
        const att = byStatus(a.attention).slice(0, 8);
        if (att.length) {
          h += `<p style="${F}font-size:12px;font-weight:bold;color:${NAVY};margin:10px 0 4px">What needs attention</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0">`;
          att.forEach((it) => { h += `<tr><td valign="top" style="${F}width:14px;padding:3px 0;font-size:14px;line-height:1;color:${it.status === 'fail' ? BAD : WARN}">&bull;</td><td style="${F}padding:3px 0;font-size:12px;color:${INK};line-height:1.45"><b style="color:${NAVY}">${esc(it.label)}</b>${it.status ? ' <span style="color:' + MUTED + '">(' + esc(it.status) + ')</span>' : ''}${it.detail ? '<br>' + esc(it.detail) : ''}</td></tr>`; });
          h += `</table>`;
          if (a.attention.length > att.length) h += `<p style="${F}font-size:11px;color:${MUTED};margin:2px 0 0">... and ${a.attention.length - att.length} more in the full audit.</p>`;
        } else h += `<p style="${F}font-size:12px;color:${GOOD};margin:6px 0">Nothing needs attention: every check passed.</p>`;
      } else h += `<p style="${F}font-size:12px;color:${MUTED};margin:0 0 8px">No SEO audit report is stored for this link yet.</p>`;
      if (sn && !sn.error && sn.found) {
        h += `<p style="${F}font-size:12px;font-weight:bold;color:${NAVY};margin:14px 0 6px">Google snapshot</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${LINE};border-radius:6px"><tr><td style="${F}padding:10px 14px">` +
          `<div style="font-size:10px;color:${MUTED};margin-bottom:6px">Google search: ${esc(sn.query)} &nbsp;|&nbsp; captured ${esc(day(sn.capturedAt))}</div>` +
          `<div style="font-size:11px;color:${GOOD}">${esc(sn.displayedLink || sn.link || x.url)}</div><div style="font-size:15px;font-weight:bold;color:${LINKC};margin:2px 0 3px">${esc(sn.title || x.url)}</div>` +
          (sn.snippet ? `<div style="font-size:12px;color:${INK};line-height:1.45">${esc(sn.snippet)}</div>` : '') +
          `<div style="font-size:10px;color:${MUTED};margin-top:6px">Position ${esc(sn.position ?? 1)}${sn.totalResults ? ' &nbsp;|&nbsp; about ' + esc(sn.totalResults) + ' result' + (sn.totalResults === 1 ? '' : 's') : ''}</div></td></tr></table>`;
      }
      void i;
      return h + `</td></tr></table></td></tr>`;
    };

    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SEO Audit Report Backlinks</title></head>` +
      `<body style="margin:0;padding:0;background:#FFFFFF"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FFFFFF"><tr><td align="center" style="padding:0 12px 24px">` +
      `<table role="presentation" width="640" cellpadding="0" cellspacing="0" style="width:100%;max-width:640px"><tr><td style="height:6px;background:${NAVY};font-size:0;line-height:0">&nbsp;</td></tr><tr><td style="height:3px;background:${BRASS};font-size:0;line-height:0">&nbsp;</td></tr>` +
      `<tr><td style="padding:26px 0 4px"><div style="${F}font-size:11px;letter-spacing:3px;font-weight:bold;color:${BRASS_TEXT}">OPENINK HUB</div><div style="${F}font-size:26px;font-weight:bold;color:${NAVY};margin:6px 0 4px">SEO Audit Report Backlinks</div>` +
      `<div style="${F}font-size:13px;color:${MUTED}">Indexed links on different sites, each with its SEO audit and a Google snapshot. Prepared ${today}.</div></td></tr>` +
      `<tr><td style="padding:16px 0 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${LINE};border-radius:8px"><tr style="background:${NAVY}">` +
      ['#', 'Link type', 'Site', 'DA', 'SEO score'].map((t) => td(t, 'padding:9px 8px;font-size:11px;font-weight:bold;color:#FFFFFF;text-align:left')).join('') + `</tr>${rows}</table></td></tr>` +
      d.picks.map(card).join('') +
      `<tr><td style="padding:22px 0 0;border-top:0"><div style="${F}font-size:12px;color:${MUTED};border-top:1px solid ${LINE};padding-top:12px">Openink Hub &nbsp;|&nbsp; <a href="mailto:info@openinkhub.io" style="color:${MUTED}">info@openinkhub.io</a> &nbsp;|&nbsp; +91 7004411727</div></td></tr>` +
      `</table></td></tr></table></body></html>`;
    return { html, filename: `openink-seo-audit-report-backlinks-${today}.html` };
  }
}
