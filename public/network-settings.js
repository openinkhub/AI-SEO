// Global API Settings > "Openink Network settings": the email, SMS and WhatsApp values the admin keeps once in the Engine
// and pushes to every Openink network site (plugin 4.18.14+). Values are encrypted on the server and never shown again
// (only "saved, last 4 characters"). NetworkSettings.render(boxEl, api)
var NetworkSettings = (function () {
  var S = { state: null, timer: null, msg: '', api: null, open: false };
  function esc(s) { return (s == null ? '' : String(s)).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function $(id) { return document.getElementById(id); }
  function when(d) { try { return new Date(d).toLocaleString(); } catch (e) { return ''; } }
  function stop() { if (S.timer) { clearInterval(S.timer); S.timer = null; } }

  function render(box, api) {
    stop();
    S = { state: null, timer: null, msg: '', api: api, open: null, box: box };
    box.innerHTML = '<section class="card" id="nsCard"><h2><span class="layer-tag">Openink Network</span>Email, SMS &amp; WhatsApp settings for all sites</h2>' +
      '<p class="lead">Admin only. Saved once here and pushed to every network site over the signed network API (plugin 4.18.14 or later). Values are encrypted and never shown again (last 4 characters only). Leave a secret blank to keep the saved one; you can change and push again at any time.</p>' +
      '<div id="nsBody"><p class="muted">Loading…</p></div></section>';
    load();
  }

  function load() {
    return S.api('/network/settings').then(function (st) {
      if (!$('nsBody')) { stop(); return; }
      S.state = st; draw();
      var running = st.job && !st.job.finishedAt;
      if (running && !S.timer) S.timer = setInterval(load, 2000);
      if (!running) stop();
    }).catch(function (err) { var b = $('nsBody'); if (b) b.innerHTML = '<p class="muted">Failed to load: ' + esc(err.message) + '</p>'; });
  }

  function draw() {
    var st = S.state, c = st.config, h = '';
    if (c.signing === 'none') h += '<div class="net-warn bad" style="padding:8px 12px;border-radius:8px;background:var(--fail-bg);color:var(--fail);font-size:13px;margin:8px 0">The network signing key is not set on the server (OPENINK_NETWORK_PRIVATE_KEY). Values can be saved, but nothing can be pushed.</div>';
    if (!c.keyStorage) h += '<div class="net-warn bad" style="padding:8px 12px;border-radius:8px;background:var(--fail-bg);color:var(--fail);font-size:13px;margin:8px 0">API_KEYS_SECRET is missing on the server, so values cannot be stored.</div>';
    h += '<div class="profile-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px">';
    st.fields.forEach(function (f) {
      var ph = f.secret ? (f.isSet ? 'Saved ••••' + f.last4 + ' - leave blank to keep' : 'Not set') : (f.def ? 'Default: ' + f.def : '');
      h += '<label class="profile-field"><span>' + esc(f.label) + (f.required ? ' <b class="req" title="Required">*</b>' : ' <small>(optional)</small>') +
        (f.isSet ? ' <span class="badge ok">saved</span>' : ' <span class="badge">not set</span>') + '</span>' +
        '<input data-ns="' + f.name + '" type="' + (f.secret ? 'password' : 'text') + '" autocomplete="off" value="' + (f.secret ? '' : esc(f.value)) + '" placeholder="' + esc(ph) + '">' +
        (f.hint ? '<small class="muted">' + esc(f.hint) + '</small>' : '') + '</label>';
    });
    h += '</div><div class="net-row" style="margin-top:10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button type="button" class="primary" id="nsSave">Save settings</button>' +
      '<span id="nsMsg" class="muted" style="font-size:12px">' + S.msg + '</span></div>';
    var running = st.job && !st.job.finishedAt;
    h += '<div class="net-step" style="border:1px solid var(--border);border-radius:10px;padding:12px 14px;margin:14px 0 0"><h3 style="margin:0 0 6px;font-size:15px">Send to the network sites</h3>' +
      '<div class="net-row" style="display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap"><div><label>Sites <select id="nsScope"><option value="all">All ' + c.sites + ' sites</option><option value="live">Only live sites (' + c.liveSites + ')</option><option value="failed">Only sites that failed or have no result (retry)</option><option value="custom">Only the sites I list (test run)</option></select></label>' +
      '<textarea id="nsSites" rows="3" placeholder="One site per line" style="display:none;margin-top:4px;width:100%"></textarea></div>' +
      '<label style="font-size:13px;max-width:360px"><input type="checkbox" id="nsClear"> Make these values win over anything saved by hand on a site\'s own Settings page</label></div>' +
      '<div class="net-row" style="margin-top:8px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button type="button" class="primary" id="nsPush"' + (c.signing === 'none' || !st.ready || running ? ' disabled' : '') + '>Push settings to sites</button>' +
      '<button type="button" id="nsStatus"' + (c.signing === 'none' || running ? ' disabled' : '') + '>Check status of sites</button>' +
      (st.ready ? '' : '<span class="muted" style="font-size:12px">Fill and save every field marked * before pushing.</span>') + '</div>';
    if (running) h += '<div class="muted" style="font-size:12px;margin-top:6px">Running… ' + st.job.done + ' of ' + st.job.total + ' sites answered</div><div style="height:6px;background:#e5e7eb;border-radius:999px;overflow:hidden;max-width:320px"><i style="display:block;height:100%;background:var(--accent-dark,#4f46e5);width:' + Math.round(st.job.done / Math.max(1, st.job.total) * 100) + '%"></i></div>';
    h += resultsHtml(st.results) + '</div>';
    $('nsBody').innerHTML = h;
    $('nsScope').addEventListener('change', function () { $('nsSites').style.display = $('nsScope').value === 'custom' ? '' : 'none'; });
    $('nsSave').addEventListener('click', save);
    $('nsPush').addEventListener('click', function () { push(false); });
    $('nsStatus').addEventListener('click', function () { push(true); });
    var t = $('nsToggle'); if (t) t.addEventListener('click', function (e) { e.preventDefault(); S.open = !isOpen(((S.state && S.state.results) || []).filter(function (r) { return r.status === 'error'; }).length); draw(); });
  }

  function flags(r) {
    var d = {}; try { d = JSON.parse(r.detail || '{}'); } catch (e) { /* none */ }
    var rd = d.ready || {};
    var yn = function (v) { return v ? '<span class="badge ok">yes</span>' : '<span class="badge fail">no</span>'; };
    return 'email ' + yn(rd.email_smtp) + ' sms ' + yn(rd.sms_otp) + ' whatsapp ' + yn(rd.whatsapp) + ' otp: ' + esc((rd.otp_channels || []).join(', ') || 'none') +
      ((d.site_overrides || []).length ? '<br><span class="muted">site-own values: ' + esc(d.site_overrides.join(', ')) + '</span>' : '');
  }

  // The site list opens by itself when some site failed, so the reasons are visible; the admin can still hide it.
  function isOpen(bad) { return S.open === null ? bad > 0 : S.open; }

  function hhmm(d) { try { return new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function retryBadge(r) {
    var max = (S.state && S.state.config && S.state.config.autoRetry && S.state.config.autoRetry.max) || 4;
    if (r.status === 'error' && r.nextRetryAt) return ' <span class="badge">automatic retry ' + esc(hhmm(r.nextRetryAt)) + ' (try ' + ((r.retries || 0) + 1) + ' of ' + max + ')</span>';
    if (r.status !== 'error' && r.retries > 0) return ' <span class="badge ok">recovered by automatic retry</span>';
    if (r.status === 'error' && r.retries >= max) return ' <span class="badge fail">gave up after ' + r.retries + ' automatic retries - retry by hand</span>';
    return '';
  }

  function resultsHtml(rows) {
    if (!rows || !rows.length) return '';
    var ok = rows.filter(function (r) { return r.status !== 'error'; }).length, bad = rows.length - ok;
    var pend = rows.filter(function (r) { return r.status === 'error' && r.nextRetryAt; });
    var h = '<div class="muted" style="font-size:12px;margin-top:10px"><span class="badge ok">' + ok + ' ok</span> ' + (bad ? '<span class="badge fail">' + bad + ' failed</span> ' : '') +
      (pend.length ? '<span class="badge">' + pend.length + ' retried automatically, next ' + esc(hhmm(Math.min.apply(null, pend.map(function (r) { return +new Date(r.nextRetryAt); })))) + ' - no manual retry needed</span> ' : '') +
      '· <a href="#" id="nsToggle">' + (isOpen(bad) ? 'hide sites' : 'show sites') + '</a></div>';
    if (!isOpen(bad)) return h;
    var sorted = rows.slice().sort(function (a, b) { return (a.status === 'error' ? 0 : 1) - (b.status === 'error' ? 0 : 1) || a.site.localeCompare(b.site); });
    h += '<table class="net-tbl" style="width:100%;border-collapse:collapse;font-size:12px;margin-top:6px"><thead><tr><th style="text-align:left">Site</th><th style="text-align:left">Result</th><th style="text-align:left">What works / message</th></tr></thead><tbody>';
    sorted.forEach(function (r) {
      h += '<tr><td>' + esc(r.site.replace(/^https?:\/\//, '')) + '</td><td><span class="badge ' + (r.status === 'error' ? 'fail' : 'ok') + '">' + esc(r.status) + '</span></td><td>' + (r.status === 'error' ? esc(r.message) : flags(r)) + retryBadge(r) + '</td></tr>';
    });
    return h + '</tbody></table>';
  }

  function save() {
    var values = {};
    Array.prototype.forEach.call(document.querySelectorAll('#nsBody [data-ns]'), function (i) { values[i.getAttribute('data-ns')] = i.value; });
    var m = $('nsMsg'); m.textContent = 'Saving…'; $('nsSave').disabled = true;
    S.api('/network/settings', { method: 'PUT', body: { values: values } }).then(function (st) {
      S.state = st; S.msg = 'Saved.'; draw();
    }).catch(function (err) {
      var x = err.message; $('nsSave').disabled = false;
      $('nsMsg').innerHTML = esc(Array.isArray(x) ? x.join('; ') : x).replace(/^/, 'Could not save: '); $('nsMsg').style.color = 'var(--fail)';
    });
  }

  function push(statusOnly) {
    var scope = $('nsScope').value, sites = scope === 'custom' ? $('nsSites').value : '';
    if (scope === 'custom' && !sites.trim()) { $('nsMsg').textContent = 'List the sites to use.'; return; }
    if (!statusOnly && scope !== 'custom' && !window.confirm('Push the email, SMS and WhatsApp settings to ' + (scope === 'failed' ? 'the sites that failed or have no result' : scope === 'live' ? S.state.config.liveSites + ' live' : 'all ' + S.state.config.sites) + ' sites?')) return;
    S.api('/network/settings/push', { method: 'POST', body: { scope: scope, sites: sites, clearOverrides: $('nsClear').checked, statusOnly: statusOnly } })
      .then(function () { S.msg = ''; stop(); return load(); })
      .catch(function (err) { var x = err.message; $('nsMsg').textContent = Array.isArray(x) ? x.join('; ') : x; $('nsMsg').style.color = 'var(--fail)'; });
  }

  return { render: render, stop: stop };
})();
