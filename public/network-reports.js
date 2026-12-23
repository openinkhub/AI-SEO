// Global API Settings > "SEO audit reports from the network sites" (plugin 4.18.21+): every site audits what it publishes
// (admin articles, Verified Author articles, business profile pages) and the Engine collects the results.
// NetworkReports.render(boxEl, api)
var NetworkReports = (function () {
  var S = { api: null, ov: null, rows: [], filter: { kind: '', q: '', max: '' }, open: null, timer: null, msg: '' };
  function esc(s) { return (s == null ? '' : String(s)).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function $(id) { return document.getElementById(id); }
  function when(sec) { return sec ? new Date(sec * 1000).toLocaleString() : ''; }
  function stop() { if (S.timer) { clearInterval(S.timer); S.timer = null; } }
  var KINDS = { admin_article: 'Admin article', author_article: 'Author article', business_profile: 'Business profile' };
  function band(score) { return score >= 85 ? 'ok' : (score >= 70 ? '' : 'fail'); }

  function render(box, api) {
    stop();
    S = { api: api, ov: null, rows: [], filter: S.filter || { kind: '', q: '', max: '' }, open: null, timer: null, msg: '', box: box };
    box.innerHTML = '<section class="card" id="nrCard"><h2><span class="layer-tag">Openink Network</span>SEO audit reports from the sites</h2>' +
      '<p class="lead">Each site audits what it publishes and tells the Engine when a report is ready (plugin 4.18.21 or later). Reports are collected automatically; push the settings once so the sites know the Engine address.</p>' +
      '<div id="nrBody"><p class="muted">Loading…</p></div></section>';
    load();
  }

  function load() {
    var f = S.filter, qs = '?limit=500' + (f.kind ? '&kind=' + encodeURIComponent(f.kind) : '') + (f.q ? '&q=' + encodeURIComponent(f.q) : '') + (f.max !== '' ? '&maxScore=' + encodeURIComponent(f.max) : '');
    return Promise.all([S.api('/network/reports/overview'), S.api('/network/reports' + qs)]).then(function (r) {
      if (!$('nrBody')) { stop(); return; }
      S.ov = r[0]; S.rows = Array.isArray(r[1]) ? r[1] : []; draw();
      var running = S.ov.status && S.ov.status.running;
      if (running && !S.timer) S.timer = setInterval(load, 3000);
      if (!running) stop();
    }).catch(function (err) { var b = $('nrBody'); if (b) b.innerHTML = '<p class="muted">Failed to load: ' + esc(err.message) + '</p>'; });
  }

  function draw() {
    var ov = S.ov, st = ov.status || {}, h = '';
    h += '<div class="net-row" style="display:flex;gap:14px;flex-wrap:wrap;align-items:center;margin:6px 0">';
    (ov.kinds || []).forEach(function (k) {
      h += '<span class="badge">' + esc(KINDS[k.kind] || k.kind) + ': ' + k.count + ' · avg ' + k.avgScore + (k.withFailedChecks ? ' · ' + k.withFailedChecks + ' with failed checks' : '') + (k.withBrokenLinks ? ' · ' + k.withBrokenLinks + ' with broken links' : '') + '</span>';
    });
    if (!(ov.kinds || []).length) h += '<span class="muted">No reports collected yet.</span>';
    h += '</div><div class="muted" style="font-size:12px">' + (ov.queued ? ov.queued + ' notice(s) waiting · ' : '') + 'sites collected: ' + ov.sitesCollected + ' · last full sweep: ' + (ov.lastSweep ? new Date(ov.lastSweep).toLocaleString() : 'not since the Engine started') + (ov.switchedOff ? ' · <b>automatic collection is switched off (NETWORK_REPORTS=off)</b>' : '') + '</div>';
    if (st.running) h += '<div class="muted" style="font-size:12px;margin-top:6px">Collecting (' + esc(st.phase) + ')… ' + st.done + ' of ' + st.total + ' · ' + st.stored + ' report(s) stored</div>';
    else if (st.finishedAt) h += '<div class="muted" style="font-size:12px;margin-top:6px">Last run: ' + st.stored + ' report(s) stored' + ((st.errors || []).length ? ', <span style="color:var(--fail)">' + st.errors.length + ' problem(s)</span>' : '') + '</div>';
    if ((st.errors || []).length) h += '<details style="font-size:12px"><summary>Problems</summary>' + st.errors.slice(0, 20).map(function (e) { return '<div>' + esc(e) + '</div>'; }).join('') + '</details>';
    if ((ov.siteErrors || []).length) h += '<details style="font-size:12px"><summary>' + ov.siteErrors.length + ' site(s) could not be read at the last sweep</summary>' + ov.siteErrors.map(function (e) { return '<div>' + esc(e.site.replace(/^https?:\/\//, '')) + ': ' + esc(e.error) + '</div>'; }).join('') + '</details>';
    h += '<div class="net-row" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:10px 0"><button type="button" class="primary" id="nrSync"' + (st.running ? ' disabled' : '') + '>Collect reports now</button>' +
      '<select id="nrKind"><option value="">All kinds</option>' + Object.keys(KINDS).map(function (k) { return '<option value="' + k + '"' + (S.filter.kind === k ? ' selected' : '') + '>' + KINDS[k] + '</option>'; }).join('') + '</select>' +
      '<input id="nrQ" type="text" placeholder="Search URL, title, ref, email" value="' + esc(S.filter.q) + '" style="min-width:220px">' +
      '<input id="nrMax" type="number" min="0" max="100" placeholder="Score up to" value="' + esc(S.filter.max) + '" style="width:110px">' +
      '<button type="button" id="nrGo">Filter</button><button type="button" id="nrCsv">Download CSV</button><span id="nrMsg" class="muted" style="font-size:12px">' + esc(S.msg) + '</span></div>';
    if (S.rows.length) {
      h += '<div style="overflow:auto"><table class="net-tbl" style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr><th style="text-align:left">Site</th><th title="Domain authority">DA</th><th title="Page authority">PA</th><th title="Spam score">SS</th><th style="text-align:left">Item</th><th>Score</th><th>Failed</th><th>Broken links</th><th style="text-align:left">Business link</th><th style="text-align:left">Checked</th><th></th></tr></thead><tbody>';
      S.rows.forEach(function (r, i) {
        h += '<tr><td>' + esc(r.site.replace(/^https?:\/\//, '')) + '</td><td style="text-align:center">' + nv(r.da) + '</td><td style="text-align:center">' + nv(r.pa) + '</td><td style="text-align:center">' + nv(r.ss) + '</td><td>' + esc(KINDS[r.kind] || r.kind) + '<br>' + (r.url ? '<a href="' + esc(r.url) + '" target="_blank" rel="noopener">' + esc((r.title || r.url).slice(0, 70)) + '</a>' : esc((r.title || '').slice(0, 70))) + (r.ref ? '<br><span class="muted">' + esc(r.ref) + '</span>' : '') + '</td>' +
          '<td style="text-align:center"><span class="badge ' + band(r.score) + '">' + r.score + '</span> ' + esc(r.band) + '</td><td style="text-align:center">' + r.failed + '</td><td style="text-align:center">' + (r.brokenLinks || 0) + '</td><td>' + esc(r.businessLink) + '</td><td>' + esc(when(r.checkedAt)) + '</td>' +
          '<td style="white-space:nowrap"><button type="button" class="nr-view" data-i="' + i + '">Details</button> <button type="button" class="nr-re" data-i="' + i + '">Re-check</button></td></tr>';
        if (S.open === i) h += '<tr><td colspan="11" id="nrDetail' + i + '" style="background:var(--bg-soft,#f7f7f7);padding:8px 12px">Loading…</td></tr>';
      });
      h += '</tbody></table></div>';
    }
    $('nrBody').innerHTML = h;
    $('nrSync').addEventListener('click', function () { S.msg = ''; S.api('/network/reports/sync', { method: 'POST', body: {} }).then(function () { return load(); }).catch(function (e) { $('nrMsg').textContent = e.message; $('nrMsg').style.color = 'var(--fail)'; }); });
    $('nrGo').addEventListener('click', function () { S.filter = { kind: $('nrKind').value, q: $('nrQ').value.trim(), max: $('nrMax').value }; S.open = null; load(); });
    $('nrQ').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('nrGo').click(); });
    $('nrCsv').addEventListener('click', csv);
    Array.prototype.forEach.call(document.querySelectorAll('#nrBody .nr-view'), function (b) { b.addEventListener('click', function () { var i = +b.getAttribute('data-i'); S.open = S.open === i ? null : i; draw(); if (S.open !== null) detail(i); }); });
    Array.prototype.forEach.call(document.querySelectorAll('#nrBody .nr-re'), function (b) { b.addEventListener('click', function () { recheck(+b.getAttribute('data-i'), b); }); });
    if (S.open !== null) detail(S.open);
  }

  function recheck(i, b) {
    var r = S.rows[i]; b.disabled = true; $('nrMsg').textContent = 'Asking ' + r.site.replace(/^https?:\/\//, '') + ' to check again…';
    S.api('/network/reports/recheck', { method: 'POST', body: { site: r.site, type: r.type, id: r.itemId } })
      .then(function (x) { S.msg = x.ok ? 'Asked. The new report arrives in a few minutes.' : 'The site did not accept the request: ' + (x.errors || []).join('; '); draw(); })
      .catch(function (e) { b.disabled = false; $('nrMsg').textContent = e.message; $('nrMsg').style.color = 'var(--fail)'; });
  }

  function chk(c) { // a failed / warned check in whatever shape the site sends it
    if (c == null) return '';
    if (typeof c === 'string') return esc(c);
    var name = c.label || c.name || c.id || c.check || '', why = c.reason || c.message || c.detail || '';
    return '<b>' + esc(name) + '</b>' + (c.status ? ' <span class="muted">(' + esc(c.status) + ')</span>' : '') + (why ? ': ' + esc(why) : (name ? '' : esc(JSON.stringify(c))));
  }

  function detail(i) {
    var r = S.rows[i];
    S.api('/network/reports/item?site=' + encodeURIComponent(r.site) + '&type=' + encodeURIComponent(r.type) + '&id=' + r.itemId).then(function (rep) {
      var el = $('nrDetail' + i); if (!el) return;
      var h = '';
      var failed = Array.isArray(rep.failed) ? rep.failed : [];
      h += '<div><b>Failed or warned checks (' + failed.length + ')</b></div>' + (failed.length ? '<ul style="margin:4px 0 8px 18px">' + failed.map(function (c) { return '<li>' + chk(c) + '</li>'; }).join('') + '</ul>' : '<div class="muted">None.</div>');
      var links = Array.isArray(rep.links) ? rep.links : [];
      if (links.length) h += '<div><b>Links (' + links.length + ')</b></div><table style="font-size:12px;border-collapse:collapse;margin:4px 0 8px"><tbody>' + links.map(function (l) {
        return '<tr><td style="padding-right:10px">' + esc(l.anchor || l.text || '') + '</td><td style="padding-right:10px"><a href="' + esc(l.url || l.href || '#') + '" target="_blank" rel="noopener">' + esc(String(l.url || l.href || '').replace(/^https?:\/\//, '').slice(0, 70)) + '</a></td><td style="padding-right:10px">' + esc(l.rel || '') + (l.dofollow != null ? (l.dofollow ? ' dofollow' : ' nofollow') : '') + '</td><td><span class="badge ' + (l.ok === false ? 'fail' : 'ok') + '">' + esc(l.status != null ? l.status : (l.ok === false ? 'broken' : 'ok')) + '</span></td></tr>';
      }).join('') + '</tbody></table>';
      var bits = [];
      ['canonical', 'noindex', 'indexnow', 'sitemap'].forEach(function (k) { if (rep[k] != null && rep[k] !== '') bits.push(k + ': ' + (typeof rep[k] === 'object' ? JSON.stringify(rep[k]) : rep[k])); });
      if (Array.isArray(rep.schema_types)) bits.push('schema: ' + rep.schema_types.join(', '));
      if (rep.live && rep.live.status) bits.push('live page: HTTP ' + rep.live.status);
      if (bits.length) h += '<div class="muted">' + esc(bits.join(' · ')) + '</div>';
      el.innerHTML = h;
    }).catch(function (e) { var el = $('nrDetail' + i); if (el) el.textContent = e.message; });
  }

  function nv(n) { return n === null || n === undefined ? '-' : n; }
  function csv() {
    var q = function (v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var lines = [['site', 'da', 'pa', 'ss', 'kind', 'source', 'ref', 'title', 'url', 'email', 'score', 'band', 'failed_checks', 'broken_links', 'business_link', 'indexnow', 'in_sitemap', 'checked_at'].join(',')];
    S.rows.forEach(function (r) { lines.push([r.site, r.da, r.pa, r.ss, r.kind, r.source, r.ref, r.title, r.url, r.email, r.score, r.band, r.failed, r.brokenLinks, r.businessLink, r.indexnow, r.sitemap, r.checkedAt ? new Date(r.checkedAt * 1000).toISOString() : ''].map(q).join(',')); });
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' })); a.download = 'openink-seo-reports.csv'; document.body.appendChild(a); a.click(); a.remove();
  }

  return { render: render, stop: stop };
})();
