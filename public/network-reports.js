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
    S = { api: api, ov: null, rows: [], filter: S.filter || { kind: '', q: '', max: '' }, hide: !!S.hide, draft: {}, open: null, timer: null, msg: '', box: box };
    box.innerHTML = '<section class="card" id="nrCard"><h2><span class="layer-tag">Openink Network</span>SEO audit reports from the sites</h2>' +
      '<p class="lead">Each site audits what it publishes and tells the Engine when a report is ready (plugin 4.18.21 or later). Reports are collected automatically; push the settings once so the sites know the Engine address.</p>' +
      '<div id="nrBody"><p class="muted">Loading…</p></div></section>';
    load();
  }

  function load() {
    var f = S.filter, qs = '?limit=500' + (f.kind ? '&kind=' + encodeURIComponent(f.kind) : '') + (f.q ? '&q=' + encodeURIComponent(f.q) : '') + (f.max !== '' ? '&maxScore=' + encodeURIComponent(f.max) : '');
    return Promise.all([S.api('/network/reports/overview'), S.api('/network/reports' + qs), S.api('/network/index-status/overview').catch(function () { return null; })]).then(function (r) {
      if (!$('nrBody')) { stop(); return; }
      S.ov = r[0]; S.rows = Array.isArray(r[1]) ? r[1] : []; S.ix = r[2]; draw();
      var running = (S.ov.status && S.ov.status.running) || (S.ix && S.ix.running);
      if (running && !S.timer) S.timer = setInterval(load, 3000);
      if (!running) stop();
    }).catch(function (err) { var b = $('nrBody'); if (b) b.innerHTML = '<p class="muted">Failed to load: ' + esc(err.message) + '</p>'; });
  }

  function draw() {
    var ae = document.activeElement, focusId = ae && ae.id && /^nr(Kind|Q|Max)$/.test(ae.id) ? ae.id : '', caret = null;
    try { caret = focusId ? ae.selectionStart : null; } catch (e) { caret = null; }
    ['nrKind', 'nrQ', 'nrMax'].forEach(function (id) { var el = $(id); if (el) S.draft[id] = el.value; });
    var dv = function (id, d) { return S.draft[id] !== undefined ? S.draft[id] : d; };
    var ov = S.ov, st = ov.status || {}, h = idxPanel();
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
      '<select id="nrKind"><option value="">All kinds</option>' + Object.keys(KINDS).map(function (k) { return '<option value="' + k + '"' + (dv('nrKind', S.filter.kind) === k ? ' selected' : '') + '>' + KINDS[k] + '</option>'; }).join('') + '</select>' +
      '<input id="nrQ" type="text" placeholder="Search URL, title, ref, email" value="' + esc(dv('nrQ', S.filter.q)) + '" style="min-width:220px">' +
      '<input id="nrMax" type="number" min="0" max="100" placeholder="Score up to (0-100)" title="Show only reports with a score up to this number" value="' + esc(dv('nrMax', S.filter.max)) + '" style="width:170px">' +
      '<button type="button" id="nrGo">Filter</button><button type="button" id="nrClear">Clear</button><button type="button" id="nrCsv">Download CSV</button><button type="button" id="nrHide">' + (S.hide ? 'Show list' : 'Hide list') + '</button><span id="nrMsg" class="muted" style="font-size:12px">' + esc(S.msg) + '</span></div>';
    var total = (ov.kinds || []).reduce(function (a, k) { return a + (k.count || 0); }, 0);
    h += '<div id="nrCount" style="font-size:13px;margin:2px 0 8px"><b>' + S.rows.length + '</b> row(s) ' + (S.hide ? 'hidden' : 'shown') + (S.rows.length < total ? ' of <b>' + total + '</b> reports' : '') + (S.rows.length >= 500 && total > 500 ? ' <span class="muted">(the list stops at 500: use Filter or Download CSV for the rest)</span>' : '') + '</div>';
    if (S.rows.length && !S.hide) {
      h += '<div style="overflow:auto"><table class="net-tbl" style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr><th style="text-align:left">Site</th><th title="Domain authority">DA</th><th title="Page authority">PA</th><th title="Spam score">SS</th><th style="text-align:left">Item</th><th>Score</th><th>Failed</th><th>Broken links</th><th title="Google Search Console: indexed or not">Google</th><th title="Bing crawl data (Bing does not say indexed)">Bing</th><th style="text-align:left">Business link</th><th style="text-align:left">Checked</th><th></th></tr></thead><tbody>';
      S.rows.forEach(function (r, i) {
        h += '<tr><td>' + esc(r.site.replace(/^https?:\/\//, '')) + '</td><td style="text-align:center">' + nv(r.da) + '</td><td style="text-align:center">' + nv(r.pa) + '</td><td style="text-align:center">' + nv(r.ss) + '</td><td>' + esc(KINDS[r.kind] || r.kind) + '<br>' + (r.url ? '<a href="' + esc(r.url) + '" target="_blank" rel="noopener">' + esc((r.title || r.url).slice(0, 70)) + '</a>' : esc((r.title || '').slice(0, 70))) + (r.ref ? '<br><span class="muted">' + esc(r.ref) + '</span>' : '') + '</td>' +
          '<td style="text-align:center"><span class="badge ' + band(r.score) + '">' + r.score + '</span> ' + esc(r.band) + '</td><td style="text-align:center">' + r.failed + '</td><td style="text-align:center">' + (r.brokenLinks || 0) + '</td>' + idxCells(r.index) + '<td>' + esc(r.businessLink) + '</td><td>' + esc(when(r.checkedAt)) + '</td>' +
          '<td style="white-space:nowrap"><button type="button" class="nr-view" data-i="' + i + '">Details</button> <button type="button" class="nr-re" data-i="' + i + '">Re-check</button></td></tr>';
        if (S.open === i) h += '<tr><td colspan="13" id="nrDetail' + i + '" style="background:var(--bg-soft,#f7f7f7);padding:8px 12px">Loading…</td></tr>';
      });
      h += '</tbody></table></div>';
    }
    S.dk = S.dk || {}; Array.prototype.forEach.call(document.querySelectorAll('#nrBody details[data-k]'), function (d) { S.dk[d.getAttribute('data-k')] = d.open; });
    $('nrBody').innerHTML = h;
    if (focusId && $(focusId)) { $(focusId).focus(); try { if (caret !== null) $(focusId).setSelectionRange(caret, caret); } catch (e) { /* number box: no caret */ } }
    $('nrSync').addEventListener('click', function () { S.msg = ''; S.api('/network/reports/sync', { method: 'POST', body: {} }).then(function () { return load(); }).catch(function (e) { $('nrMsg').textContent = e.message; $('nrMsg').style.color = 'var(--fail)'; }); });
    $('nrGo').addEventListener('click', function () { S.filter = { kind: $('nrKind').value, q: $('nrQ').value.trim(), max: $('nrMax').value }; S.open = null; load(); });
    $('nrQ').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('nrGo').click(); });
    $('nrCsv').addEventListener('click', csv);
    $('nrClear').addEventListener('click', function () { ['nrKind', 'nrQ', 'nrMax'].forEach(function (id) { $(id).value = ''; }); S.filter = { kind: '', q: '', max: '' }; S.draft = {}; S.open = null; load(); });
    $('nrHide').addEventListener('click', function () { S.hide = !S.hide; draw(); });
    $('nrMax').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('nrGo').click(); });
    ['smSubmit', 'smStatus'].forEach(function (id) { var b = $(id); if (b) b.addEventListener('click', function () { if (id === 'smSubmit' && !window.confirm('Submit https://<site>/sitemap.xml to Search Console for every network site? This is safe to repeat.')) return; b.disabled = true; S.api('/network/index-status/sitemaps/' + (id === 'smSubmit' ? 'submit' : 'status'), { method: 'POST', body: {} }).then(function () { return load(); }).catch(function (e) { b.disabled = false; $('nrMsg').textContent = e.message; $('nrMsg').style.color = 'var(--fail)'; }); }); });
    var ixb = $('ixRun');
    if (ixb) ixb.addEventListener('click', function () { ixb.disabled = true; S.api('/network/index-status/run', { method: 'POST', body: {} }).then(function () { S.msg = 'Indexing check started.'; return load(); }).catch(function (e) { ixb.disabled = false; $('nrMsg').textContent = e.message; $('nrMsg').style.color = 'var(--fail)'; }); });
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
      if (rep.index) { bits.push('Google: ' + rep.index.googleText + (rep.index.googleLastCrawl ? ' (last crawl ' + rep.index.googleLastCrawl.slice(0, 10) + ')' : '')); bits.push('Bing: ' + rep.index.bingText); if (rep.index.canonicalOk === false) bits.push('Google chose a different canonical URL'); }
      if (bits.length) h += '<div class="muted">' + esc(bits.join(' · ')) + '</div>';
      el.innerHTML = h;
    }).catch(function (e) { var el = $('nrDetail' + i); if (el) el.textContent = e.message; });
  }

  function nv(n) { return n === null || n === undefined ? '-' : n; }

  // Google (Search Console) and Bing status of a link: two table cells. Bing only says "crawled", never "indexed".
  function idxCells(b) {
    b = b || { google: 'unknown', bing: 'unknown', googleText: 'Not checked yet', bingText: 'Not checked yet' };
    var gc = b.google === 'indexed' ? 'var(--ok,#1a7f37)' : b.google === 'not_indexed' ? 'var(--fail,#b42318)' : 'var(--brass,#8a6d1d)';
    var bc = b.bing === 'crawled' ? 'var(--ok,#1a7f37)' : 'var(--muted,#667085)';
    var g = esc(b.googleText);
    if (b.googleLink && b.google !== 'unknown') g = '<a href="' + esc(b.googleLink) + '" target="_blank" rel="noopener" style="color:' + gc + '">' + g + '</a>';
    return '<td style="text-align:center;color:' + gc + '">' + g + '</td><td style="text-align:center;color:' + bc + '">' + esc(b.bingText) + '</td>';
  }

  // Summary of the daily Google / Bing check: totals, state of the job, and what needs the admin (sign-in, keys).
  function idxPanel() {
    var x = S.ix; if (!x) return '';
    S.dk = S.dk || {}; Array.prototype.forEach.call(document.querySelectorAll('#nrBody details[data-k]'), function (d) { S.dk[d.getAttribute('data-k')] = d.open; });
    var dk = function (k, d) { var o = S.dk[k] !== undefined ? S.dk[k] : d; return ' data-k="' + k + '"' + (o ? ' open' : ''); };
    var t = x.totals || {}, run = x.run || {}, h = '<div style="border:1px solid var(--line,#d0d5dd);border-radius:8px;padding:10px 12px;margin:0 0 12px"><b>Google and Bing indexing</b>';
    if (x.switchedOff) h += ' <span class="muted">· switched off (INDEX_STATUS=off)</span>';
    var fm = function (v) { return Number(v || 0).toLocaleString(); };
    var inSc = Math.max(0, (t.urls || 0) - (t.notInSearchConsole || 0)), known = (t.googleIndexed || 0) + Math.max(0, (t.googleNotIndexed || 0) - (t.googleUnknown || 0));
    h += '<div style="margin:6px 0;font-size:13px"><b>' + fm(t.urls) + '</b> links <span class="muted">&rarr;</span> <b>' + fm(inSc) + '</b> in Search Console <span class="muted">&rarr;</span> <b>' + fm(known) + '</b> known to Google <span class="muted">&rarr;</span> <b>' + fm(t.googleIndexed) + '</b> indexed</div>';
    h += '<div class="net-row" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:6px 0">' +
      '<span class="badge ok">Google indexed: ' + fm(t.googleIndexed) + '</span>' +
      '<span class="badge ' + (t.googleUnknown ? 'fail' : '') + '">Unknown to Google: ' + fm(t.googleUnknown) + '</span>' +
      '<span class="badge">Known, not indexed: ' + fm(Math.max(0, (t.googleNotIndexed || 0) - (t.googleUnknown || 0))) + '</span>' +
      (t.notInSearchConsole ? '<span class="badge fail">Not in Search Console: ' + fm(t.notInSearchConsole) + '</span>' : '') +
      '<span class="badge">Bing crawled: ' + fm(t.bingCrawled) + '</span><span class="badge">Bing not crawled yet: ' + fm(t.bingNotCrawled) + '</span>' +
      (t.bingNotSet ? '<span class="badge fail">Not set up in Bing: ' + fm(t.bingNotSet) + '</span>' : '') +
      '<span class="badge">Checked: ' + fm(t.checked) + ' of ' + fm(t.urls) + '</span></div>';
    var notes = [];
    if (t.googleUnknown) notes.push('<b>Unknown to Google</b> = Google has never seen the page. It needs a sitemap that Google has read, or time.');
    if (t.notInSearchConsole) notes.push('<b>Not in Search Console</b> = the domain is not listed in the Search Console account, so nothing can be checked. It is re-checked on its own after 7 days.');
    if (t.bingNotSet) notes.push('<b>Not set up in Bing</b> = ' + fm(t.bingNotSet) + ' links are on sites that are not in Bing Webmaster Tools yet (use "Import from Google Search Console" there). This is a setup gap, not a "not crawled" result.');
    if (!x.google.configured) notes.push('Google is not set up yet: create the Google Cloud client and run the sign-in helper on the server.');
    if (x.google.signinNeeded) notes.push('<b>Google sign-in needed</b>: run the sign-in helper on the server again, as the Search Console account.');
    if (!x.bing.configured) notes.push('Bing API key is not set yet.');
    if (run.state === 'running') notes.push('Checking now: ' + (run.checked || 0) + ' of ' + (run.due || 0) + ' links.');
    else if (run.finishedAt) notes.push('Last run ' + new Date(run.finishedAt).toLocaleString() + ': ' + (run.checked || 0) + ' checked' + (run.quotaStopped ? ', ' + run.quotaStopped + ' site(s) stopped by Google\'s daily limit (continues tomorrow)' : '') + (run.message ? ' · ' + esc(run.message) : '') + '.');
    if (notes.length) h += '<div class="muted" style="font-size:12px">' + notes.join('<br>') + '</div>';
    if ((x.notIndexedReasons || []).length) h += '<details' + dk('why', false) + ' style="font-size:12px;margin-top:6px"><summary>Why links are not indexed</summary>' + x.notIndexedReasons.map(function (r) { return '<div>' + esc(r.reason) + ': ' + r.count + '</div>'; }).join('') + '</details>';
    if ((x.domains || []).length) {
      var dm = x.domains, dBad = dm.filter(function (d) { return d.status === 'Not in Search Console' || d.status === 'Sitemap issue' || d.status === 'Some links not in Search Console'; }).length;
      var dcol = function (st) { return st === 'Indexed' ? '#067647' : (/^(Not in Search Console|Sitemap issue|Some links)/.test(st) ? 'var(--fail,#b42318)' : '#b54708'); };
      var dth = function (l, left) { return '<th style="padding:2px 10px;' + (left ? 'text-align:left' : '') + '">' + l + '</th>'; };
      var dtd = function (v, left) { return '<td style="padding:2px 10px;' + (left ? '' : 'text-align:center') + '">' + v + '</td>'; };
      h += '<details' + dk('dom', true) + ' style="font-size:12px;margin-top:6px"><summary>Per domain (' + dm.length + ') &middot; ' + dm.reduce(function (n, d) { return n + d.hosts; }, 0) + ' sites in all' + (dBad ? ' &middot; ' + dBad + ' need attention' : '') + '</summary><div style="max-height:360px;overflow:auto;margin-top:4px"><table style="border-collapse:collapse;font-size:12px"><thead><tr>' +
        dth('Domain', 1) + dth('Hosts') + dth('Links') + dth('Indexed') + dth('Not indexed') + dth('Not in Search Console') + dth('Bing crawled') + dth('Not set up in Bing') + dth('Sitemaps') + dth('Status', 1) + '</tr></thead><tbody>' +
        dm.map(function (d) {
          var sm0 = d.sitemaps, smTxt = !sm0 ? '-' : (sm0.mode === 'status' ? sm0.read + ' of ' + sm0.total + ' read' + (sm0.issues ? ', ' + sm0.issues + ' issue(s)' : '') : sm0.total + ' submitted');
          return '<tr>' + dtd(esc(d.domain), 1) + dtd(d.hosts) + dtd(d.urls) + dtd(d.indexed) + dtd(d.notIndexed) + dtd(d.noProperty || '-') + dtd(d.bingCrawled) + dtd(d.bingNotSet || '-') + dtd(smTxt) + '<td style="padding:2px 10px;color:' + dcol(d.status) + '">' + esc(d.status) + '</td></tr>';
        }).join('') + '</tbody></table></div></details>';
    }
    if ((x.sites || []).length) h += '<details' + dk('sites', false) + ' style="font-size:12px;margin-top:6px"><summary>Per site (' + x.sites.length + ')</summary><div style="max-height:340px;overflow:auto;margin-top:4px"><table style="border-collapse:collapse;font-size:12px"><thead><tr><th style="text-align:left;padding:2px 12px 2px 0">Site</th><th style="padding:2px 10px">Links</th><th style="padding:2px 10px">Indexed</th><th style="padding:2px 10px">Not indexed</th><th style="padding:2px 10px">Bing crawled</th><th style="padding:2px 10px">Not checked</th></tr></thead><tbody>' +
      x.sites.map(function (s) { return '<tr><td style="padding-right:12px">' + esc(s.site.replace(/^https?:\/\//, '')) + '</td><td style="text-align:center;padding:2px 10px">' + s.urls + '</td><td style="text-align:center;padding:2px 10px">' + s.googleIndexed + '</td><td style="text-align:center;padding:2px 10px">' + s.googleNotIndexed + '</td><td style="text-align:center;padding:2px 10px">' + s.bingCrawled + '</td><td style="text-align:center;padding:2px 10px">' + s.unchecked + '</td></tr>'; }).join('') + '</tbody></table></div></details>';
    h += '<div style="margin-top:8px"><button type="button" id="ixRun"' + (x.running || (!x.google.configured && !x.bing.configured) ? ' disabled' : '') + '>Check links now</button> <span class="muted" style="font-size:12px">The Engine also checks once a day on its own.</span></div></div>';
    var smRank = function (r) { return !r.problem ? 0 : (r.problem === 'not read by Google yet' || r.problem === 'pending') ? 1 : 2; };
    var sm = x.sitemaps || {}, smRows = (sm.rows || []).slice().sort(function (p, q) { return smRank(q) - smRank(p); }), smWait = smRows.filter(function (r) { return smRank(r) === 1; }).length, smBad = smRows.filter(function (r) { return smRank(r) === 2; }).length;
    h += '<div style="border:1px solid var(--line,#d0d5dd);border-radius:8px;padding:10px 12px;margin:0 0 16px"><b>Sitemaps in Search Console</b> <span class="muted" style="font-size:12px">Google reads a sitemap only if it is submitted here or listed in robots.txt.</span>';
    var smNote = sm.state === 'running' ? 'Working: ' + smRows.length + ' sitemap(s) so far.' : (sm.message ? esc(sm.message) : 'Nothing checked since the Engine started. Press "Check sitemap status" to see which sites have a sitemap.');
    h += '<div class="muted" style="font-size:12px;margin:4px 0">' + smNote + '</div>';
    if (smRows.length) h += '<details' + dk('small', false) + ' style="font-size:12px;margin-top:6px"><summary>' + (sm.mode === 'submit' ? 'Submitted' : 'Sitemaps') + ' (' + smRows.length + ' on ' + (new Set(smRows.map(function (r) { return String(r.property).replace(/^sc-domain:|^https?:\/\//, '').replace(/\/$/, '').split('.').slice(-2).join('.'); })).size) + ' domains)' + (smRows.length ? ' &middot; ' + (smRows.length - smBad - smWait) + ' OK' + (smWait ? ', ' + smWait + ' waiting for Google to read them' : '') + (smBad ? ', ' + smBad + ' with an issue' : '') : '') + '</summary><div style="max-height:340px;overflow:auto;margin-top:4px"><table style="border-collapse:collapse;font-size:12px"><thead><tr><th style="text-align:left;padding:2px 12px 2px 0">Site</th><th style="text-align:left;padding:2px 12px">Sitemap</th><th style="text-align:left;padding:2px 12px">Last read by Google</th><th style="padding:2px 12px">URLs</th><th style="text-align:left;padding:2px 12px">Status</th></tr></thead><tbody>' + smRows.slice(0, 400).map(function (r) { return '<tr><td style="padding:2px 12px 2px 0">' + esc(String(r.property).replace(/^sc-domain:|^https?:\/\//, '').replace(/\/$/, '')) + '</td><td style="padding:2px 12px">' + esc(String(r.sitemap).replace(/^https?:\/\//, '')) + '</td><td style="padding:2px 12px">' + (r.lastDownloaded ? esc(new Date(r.lastDownloaded).toLocaleDateString()) : '-') + '</td><td style="padding:2px 12px;text-align:center">' + (r.urls || '-') + '</td><td style="padding:2px 12px;color:' + (smRank(r) === 0 ? '#067647' : smRank(r) === 1 ? '#b54708' : 'var(--fail,#b42318)') + '">' + esc(r.problem || (sm.mode === 'submit' ? 'Submitted' : 'OK')) + '</td></tr>'; }).join('') + '</tbody></table></div></details>';
    var smOff = sm.state === 'running' || !x.google.configured ? ' disabled' : '';
    h += '<div style="margin-top:8px"><button type="button" id="smSubmit"' + smOff + '>Submit sitemaps to Google</button> <button type="button" id="smStatus"' + smOff + '>Check sitemap status</button></div></div>';
    return h;
  }
  function csv() {
    var q = function (v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var lines = [['site', 'da', 'pa', 'ss', 'kind', 'source', 'ref', 'title', 'url', 'email', 'score', 'band', 'failed_checks', 'broken_links', 'business_link', 'indexnow', 'in_sitemap', 'checked_at', 'google_indexing', 'google_last_crawl', 'bing_crawl', 'bing_last_crawl'].join(',')];
    S.rows.forEach(function (r) { var x = r.index || {}; lines.push([r.site, r.da, r.pa, r.ss, r.kind, r.source, r.ref, r.title, r.url, r.email, r.score, r.band, r.failed, r.brokenLinks, r.businessLink, r.indexnow, r.sitemap, r.checkedAt ? new Date(r.checkedAt * 1000).toISOString() : '', x.googleText || 'Not checked yet', (x.googleLastCrawl || '').slice(0, 10), x.bingText || 'Not checked yet', (x.bingLastCrawl || '').slice(0, 10)].map(q).join(',')); });
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' })); a.download = 'openink-seo-reports.csv'; document.body.appendChild(a); a.click(); a.remove();
  }

  return { render: render, stop: stop };
})();
