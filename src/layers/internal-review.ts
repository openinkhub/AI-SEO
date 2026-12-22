// INTERNAL CHECKING RULE. The checklist items that no tool can measure (editorial judgement, accessibility of the site template,
// monthly monitoring) are not skipped: each one has an owner scope, a moment, and a person who signs it off.
//   article  - checked by a reviewer for EACH article before it is published. Tracked per blog (ticks + sign-off); publishing waits for the sign-off
//              (override: "Publish anyway", same as the SEO score gate).
//   site     - checked ONCE for each guest / network site (template, accessibility, schema, technical set-up): when the site joins the network
//              and again after any theme or plugin change.
//   program  - checked EVERY MONTH for each customer together with the monthly report (AI answer monitoring, analytics, conversions, benchmarks).
// The 97 ids = every checklist item the audit cannot measure (audit-checklist.ts); a test keeps the three lists complete.
import { CHECKLIST } from './audit-checklist';

export type ReviewScope = 'article' | 'site' | 'program';

const ARTICLE: string[] = [
  'KPI-150', 'KPI-151', 'KPI-153', 'KPI-159', 'KPI-162', 'KPI-181', 'KPI-182', 'KPI-183', 'KPI-184', 'KPI-187', 'KPI-188', 'KPI-025', 'KPI-026', 'KPI-028', 'KPI-029', 'KPI-031', 'KPI-034', 'KPI-035', 'KPI-038', 'KPI-041', 'KPI-044', 'KPI-047', 'KPI-057', 'KPI-060', 'KPI-001', 'KPI-012', 'KPI-061', 'KPI-069', 'KPI-072',
];
const SITE: string[] = [
  'KPI-248', 'KPI-249', 'KPI-250', 'KPI-251', 'KPI-252', 'KPI-253', 'KPI-254', 'KPI-255', 'KPI-256', 'KPI-257', 'KPI-131', 'KPI-132', 'KPI-134', 'KPI-135', 'KPI-139', 'KPI-140', 'KPI-141', 'KPI-143', 'KPI-147', 'KPI-344', 'KPI-073', 'KPI-075', 'KPI-076', 'KPI-077', 'KPI-084', 'KPI-098', 'KPI-099', 'KPI-103', 'KPI-105', 'KPI-107', 'KPI-108', 'KPI-217', 'KPI-340', 'KPI-064', 'KPI-068', 'KPI-070', 'KPI-071', 'KPI-190', 'KPI-205', 'KPI-323',
];
const PROGRAM: string[] = [
  'KPI-158', 'KPI-160', 'KPI-161', 'KPI-191', 'KPI-164', 'KPI-165', 'KPI-166', 'KPI-167', 'KPI-168', 'KPI-169', 'KPI-170', 'KPI-171', 'KPI-172', 'KPI-176', 'KPI-177', 'KPI-197', 'KPI-198', 'KPI-199', 'KPI-200', 'KPI-201', 'KPI-202', 'KPI-203', 'KPI-345', 'KPI-142', 'KPI-144', 'KPI-145', 'KPI-146', 'KPI-148',
];

export const INTERNAL_REVIEW: Record<ReviewScope, { label: string; when: string; ids: string[] }> = {
  article: { label: 'Article review', when: 'For every article before it is published. A reviewer ticks each item (or signs off the whole list); publishing waits for the sign-off.', ids: ARTICLE },
  site: { label: 'Site review', when: 'Once for each guest / network site: when the site joins the network and again after any theme or plugin change.', ids: SITE },
  program: { label: 'Monthly review', when: 'Every month for each customer, together with the monthly report.', ids: PROGRAM },
};

export interface ReviewItem { id: string; check: string; area: string; category: string; passWhen: string; priority: string }
export function reviewItems(scope: ReviewScope): ReviewItem[] {
  const byId = new Map(CHECKLIST.map((r) => [r[0], r]));
  return INTERNAL_REVIEW[scope].ids.map((id) => { const r = byId.get(id)!; return { id, check: r[3], area: r[1], category: r[2], passWhen: r[7], priority: r[4] }; });
}

// ---- Article sign-off, stored on the blog (sheet.editorial) ----
export interface EditorialState { ticks: Record<string, string>; signedBy?: string | null; signedAt?: string | null }
export const ARTICLE_REVIEW_IDS = ARTICLE;

export function reviewState(sheet: unknown): { done: number; total: number; complete: boolean; signedBy: string | null; signedAt: string | null; ticks: Record<string, string> } {
  const e = ((sheet as Record<string, unknown> | null)?.editorial || {}) as Partial<EditorialState>;
  const ticks = e.ticks || {};
  const done = ARTICLE.filter((k) => ticks[k]).length;
  return { done, total: ARTICLE.length, complete: done === ARTICLE.length || !!e.signedAt, signedBy: e.signedBy || null, signedAt: e.signedAt || null, ticks };
}

// kpi: tick / untick one item; all: sign off the whole list. by = the reviewer's name.
export function applyReview(sheet: Record<string, unknown>, body: { kpi?: string; ok?: boolean; all?: boolean; by?: string }): Record<string, unknown> {
  const by = String(body.by || 'admin').slice(0, 60);
  const now = new Date().toISOString();
  const cur = (sheet.editorial || {}) as Partial<EditorialState>;
  const ticks = { ...(cur.ticks || {}) };
  let signedBy = cur.signedBy || null, signedAt = cur.signedAt || null;
  if (body.all) {
    for (const k of ARTICLE) ticks[k] = ticks[k] || now;
    signedBy = by; signedAt = now;
  } else if (body.kpi && ARTICLE.includes(body.kpi)) {
    if (body.ok === false) { delete ticks[body.kpi]; signedBy = null; signedAt = null; } else { ticks[body.kpi] = now; if (ARTICLE.every((k) => ticks[k])) { signedBy = by; signedAt = now; } }
  } else if (body.all === false) {
    for (const k of ARTICLE) delete ticks[k];
    signedBy = null; signedAt = null;
  }
  return { ...sheet, editorial: { ticks, signedBy, signedAt } };
}
