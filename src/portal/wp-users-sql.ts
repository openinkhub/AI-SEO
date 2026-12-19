// Reads the INSERT rows of a phpMyAdmin / mysqldump export of the WordPress `wp_users` table.
// Only the text of the file is parsed; nothing in it is ever executed.
export interface WpUserRow { ID: string; user_login: string; user_pass: string; user_email: string; display_name: string }

function parseValues(body: string): (string | null)[][] {
  const rows: (string | null)[][] = [];
  let i = 0;
  const n = body.length;
  while (i < n) {
    while (i < n && body[i] !== '(') { if (body[i] === ';') return rows; i++; }
    if (i >= n) break;
    i++; // (
    const row: (string | null)[] = [];
    for (;;) {
      while (i < n && /\s/.test(body[i])) i++;
      if (body[i] === "'") {
        i++; let s = '';
        while (i < n) {
          const c = body[i];
          if (c === '\\' && i + 1 < n) { const nx = body[i + 1]; s += nx === 'n' ? '\n' : nx === 't' ? '\t' : nx === 'r' ? '\r' : nx === '0' ? '\0' : nx; i += 2; continue; }
          if (c === "'") { if (body[i + 1] === "'") { s += "'"; i += 2; continue; } i++; break; }
          s += c; i++;
        }
        row.push(s);
      } else {
        let t = '';
        while (i < n && body[i] !== ',' && body[i] !== ')') { t += body[i]; i++; }
        t = t.trim();
        row.push(/^null$/i.test(t) ? null : t);
      }
      while (i < n && /\s/.test(body[i])) i++;
      if (body[i] === ',') { i++; continue; }
      if (body[i] === ')') { i++; break; }
      break;
    }
    rows.push(row);
  }
  return rows;
}

export function parseWpUsersSql(sql: string): WpUserRow[] {
  const out: WpUserRow[] = [];
  const re = /INSERT\s+INTO\s+`?[\w$]*users`?\s*\(([^)]*)\)\s*VALUES\s*/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sql))) {
    const cols = m[1].split(',').map((c) => c.replace(/[`\s]/g, ''));
    for (const r of parseValues(sql.slice(re.lastIndex))) {
      const o: Record<string, string> = {};
      cols.forEach((c, k) => { o[c] = r[k] == null ? '' : String(r[k]); });
      if (o.ID && o.user_login && o.user_pass) out.push({ ID: o.ID, user_login: o.user_login, user_pass: o.user_pass, user_email: o.user_email || '', display_name: o.display_name || '' });
    }
  }
  return out;
}
