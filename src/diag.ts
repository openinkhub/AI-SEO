// Stray errors the Engine caught instead of crashing (newest last, at most 20). Read by GET api/v1/health/diag (admin only).
export const recentErrors: { at: string; kind: string; message: string }[] = [];
export function rememberError(kind: string, e: any): void {
  recentErrors.push({ at: new Date().toISOString(), kind, message: String((e && (e.stack || e.message)) || e).slice(0, 600) });
  if (recentErrors.length > 20) recentErrors.shift();
  console.error(`[${kind}]`, e);
}
