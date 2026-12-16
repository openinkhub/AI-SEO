// Profile > Account > "Openink Network": create the person's login account, the Verified Author, the Business Profile
// link and the article-publishing API keys on the 135 Openink network sites. The Engine signs and sends every call
// (src/network/); this file only draws the panel. NetworkPanel.render(boxEl, customer, api, opts)
//   api(path, {method, body}) -> Promise (the dashboard's authenticated fetch helper)
var NetworkPanel = (function () {
  var S = { cid: null, timer: null, state: null, busy: {}, msg: {}, open: {} };
  var STEPS = [
    { kind: 'account', n: 1, title: 'Login account', btn: 'Create account',
      text: 'Creates the person\'s verified login on every site (same email, one account per site). Safe to repeat: sites that already have it answer "exists".' },
    { kind: 'author', n: 2, title: 'Verified Author', btn: 'Make Verified Author',
      text: 'Personal details, "Verified Author" badge and publishing access. Fill the "Verified Author" section of the Company Profile first.' },
    { kind: 'profile', n: 3, title: 'Business Profile', btn: 'Create Business Profile link',
      text: 'The public business page (industry / domain / sector / brand). Verified only with a registered GST / CIN / Udyam and "business checked" ticked; otherwise it is live as "verification pending".' },
    { kind: 'keys', n: 4, title: 'Article publishing keys', btn: 'Create publishing keys',
      text: 'One API key per site for article posting (Verified Authors only, max 5 per site). Keys are stored encrypted and never shown on this page; sites that already have a key are skipped.' }
  ];

  function esc(s) { return (s == null ? '' : String(s)).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function when(d) { try { return new Date(d).toLocaleString(); } catch (e) { return ''; } }
  function $(id) { return document.getElementById(id); }

  (function css() {
    if (typeof document === 'undefined' || $('net-css')) return;
    var st = document.createElement('style'); st.id = 'net-css';
    st.textContent = '.net-opts{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:8px 18px;margin:12px 0;padding:12px;border:1px solid var(--border);border-radius:10px;background:#fafafa}' +
      '.net-opts label{display:flex;gap:6px;align-items:flex-start;font-size:13px}.net-opts input[type=checkbox]{width:auto;margin-top:3px}.net-opts select,.net-opts textarea{width:100%;font-size:13px}' +
      '.net-step{border:1px solid var(--border);border-radius:10px;padding:12px 14px;margin:10px 0}.net-step h3{margin:0 0 4px;font-size:15px}.net-step .lead{margin:0 0 8px;font-size:13px}' +
      '.net-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.net-fix{margin:8px 0 0;padding:8px 12px;background:var(--fail-bg);color:var(--fail);border-radius:8px;font-size:12.5px}.net-fix ul{margin:4px 0 0 18px;padding:0}' +
      '.net-tbl{width:100%;border-collapse:collapse;font-size:12px;margin-top:8px}.net-tbl th,.net-tbl td{text-align:left;padding:4px 8px;border-bottom:1px solid var(--border);vertical-align:top}.net-tbl td.msg{word-break:break-word;max-width:420px}' +
      '.net-bar{height:6px;background:#e5e7eb;border-radius:999px;overflow:hidden;margin-top:6px;max-width:320px}.net-bar i{display:block;height:100%;background:var(--accent-dark,#4f46e5)}.net-warn{padding:8px 12px;border-radius:8px;font-size:13px;margin:8px 0}' +
      '.net-warn.bad{background:var(--fail-bg);color:var(--fail)}.net-warn.good{background:var(--ok-bg);color:var(--ok)}';
    document.head.appendChild(st);
  })();

  function stop() { if (S.timer) { clearInterval(S.timer); S.timer = null; } }

  function render(box, cust, api) {
    stop();
    S = { cid: cust.id, timer: null, state: null, busy: {}, msg: {}, open: {}, api: api, cust: cust, box: box };
    box.innerHTML = '<section class="card" id="netCard"><div class="page-head" style="margin-bottom:6px"><h2><span class="layer-tag">Openink Network</span>Account, Verified Author, Business Profile &amp; publishing keys</h2>' +
      '<button type="button" id="netPingBtn">Check all sites</button></div>' +
      '<p class="lead">Admin only. The Engine signs each call with the network private key (kept in the server settings, never on this page) and sends it to the Openink network sites. Details come from this customer\'s Company Profile; nothing is sent while a call still has problems listed.</p>' +
      '<div id="netConfig"></div><div id="netOpts"></div><div id="netSteps"><p class="muted">Loading…</p></div></section>';
    $('netPingBtn').addEventListener('click', ping);
    load(true);
  }

  function load(first) {
    var cid = S.cid;
    return S.api('/network/customers/' + cid).then(function (st) {
      if (cid !== S.cid) return;
      if (!$('netSteps')) { stop(); return; } // the page was left
      S.state = st;
      if (first) drawOpts();
      draw();
      var running = (st.job && !st.job.finishedAt) || (st.pingJob && !st.pingJob.finishedAt);
      if (running && !S.timer) S.timer = setInterval(function () { load(false); }, 2000);
      if (!running) stop();
    }).catch(function (err) {
      var b = $('netSteps'); if (b) b.innerHTML = '<p class="muted">Failed to load: ' + esc(err.message) + '</p>';
    });
  }

  function opts() {
    function ch(id) { var e = $(id); return !!(e && e.checked); }
    var scope = ($('netScope') || {}).value || 'all';
    return {
      scope: scope,
      sites: scope === 'custom' ? ($('netSites') || {}).value || '' : '',
      options: {
        accountType: ($('netType') || {}).value || 'publisher',
        checkedOffline: ch('netChecked'), commsConsent: ch('netComms'),
        businessReviewApproved: ch('netBiz'), sendNotification: ch('netNotify')
      }
    };
  }

  function drawOpts() {
    $('netOpts').innerHTML = '<div class="net-opts">' +
      '<div><b>Login email</b><div id="netEmail" class="muted" style="font-size:13px"></div><div class="muted" style="font-size:11px">From Layer 1 &gt; Registered Email.</div></div>' +
      '<div><label>Account type <select id="netType"><option value="publisher">Publisher (person)</option><option value="organization">Organization (person + business)</option></select></label></div>' +
      '<div><label>Sites <select id="netScope"><option value="all">All network sites</option><option value="live">Only live sites</option><option value="custom">Only the sites I list (test run)</option></select></label>' +
      '<textarea id="netSites" rows="3" placeholder="One site per line, e.g. https://startupseo.blog" style="display:none;margin-top:4px"></textarea></div>' +
      '<label><input type="checkbox" id="netChecked"> I checked this person myself and they accepted the Terms &amp; Privacy (logged as a consent record)</label>' +
      '<label><input type="checkbox" id="netComms"> The person agreed to email &amp; WhatsApp messages (logged as a consent record)</label>' +
      '<label><input type="checkbox" id="netBiz"> I checked this business: make it a "Verified Business" (needs a registered GST / CIN / Udyam)</label>' +
      '<label><input type="checkbox" id="netNotify"> Email the person their login details from each site</label></div>';
    $('netScope').addEventListener('change', function () { $('netSites').style.display = $('netScope').value === 'custom' ? '' : 'none'; });
  }

  function counts(rows) {
    var ok = 0, err = 0, last = '';
    rows.forEach(function (r) { if (r.status === 'error') err++; else ok++; if (r.updatedAt && r.updatedAt > last) last = r.updatedAt; });
    return { ok: ok, err: err, last: last };
  }

  function draw() {
    var st = S.state; if (!st) return;
    var c = st.config;
    var em = $('netEmail'); if (em) em.textContent = st.loginEmail || '— not set —';
    var warn = '';
    if (c.signing === 'none') warn = '<div class="net-warn bad">The network signing key is not set on the server' + (c.problem ? ' (' + esc(c.problem) + ')' : '') + '. Add <b>OPENINK_NETWORK_PRIVATE_KEY</b> (the private key from openink-keygen.php) to the server settings and restart. Nothing can be sent until then.</div>';
    else warn = '<div class="net-warn good">Signing key set (' + (c.signing === 'ed25519' ? 'Ed25519' : 'older shared secret') + ') · ' + c.sites + ' network sites (' + c.liveSites + ' live)' + (c.keyStorage ? '' : ' · <b>API_KEYS_SECRET missing: publishing keys cannot be stored</b>') + '</div>';
    warn += pingHtml(st);
    $('netConfig').innerHTML = warn;
    var pb = $('netPingBtn'); if (pb) pb.disabled = c.signing === 'none' || !!(st.pingJob && !st.pingJob.finishedAt);

    var h = '';
    STEPS.forEach(function (s) {
      var rows = st.results[s.kind] || [];
      var cn = counts(rows);
      var job = st.job && st.job.kind.replace('-remove', '') === s.kind ? st.job : null;
      var running = job && !job.finishedAt;
      var anyRunning = st.job && !st.job.finishedAt;
      var problems = st.problems[s.kind] || [];
      h += '<div class="net-step"><h3>' + s.n + '. ' + esc(s.title) + '</h3><p class="lead">' + esc(s.text) + '</p>';
      h += '<div class="net-row"><button type="button" class="primary" data-net-run="' + s.kind + '"' + (c.signing === 'none' || anyRunning || S.busy[s.kind] ? ' disabled' : '') + '>' + esc(s.btn) + '</button>';
      if (s.kind === 'profile') h += '<button type="button" data-net-run="profile-remove"' + (c.signing === 'none' || anyRunning ? ' disabled' : '') + ' title="Takes an unverified business link offline (a verified one is kept)">Remove unverified link</button>';
      if (s.kind === 'keys') h += '<button type="button" id="netDlKeys"' + (rows.some(function (r) { return r.hasKey; }) ? '' : ' disabled') + '>Download keys (JSON)</button>';
      if (rows.length) h += '<span class="muted" style="font-size:12px">' + (cn.ok ? '<span class="badge ok">' + cn.ok + ' ok</span> ' : '') + (cn.err ? '<span class="badge fail">' + cn.err + ' failed</span> ' : '') + 'last run ' + esc(when(cn.last)) + ' · <a href="#" data-net-toggle="' + s.kind + '">' + (S.open[s.kind] ? 'hide sites' : 'show sites') + '</a></span>';
      else h += '<span class="muted" style="font-size:12px">Not run yet</span>';
      h += '</div>';
      if (running) h += '<div class="muted" style="font-size:12px;margin-top:6px">Running… ' + job.done + ' of ' + job.total + ' sites answered</div><div class="net-bar"><i style="width:' + Math.round(job.done / Math.max(1, job.total) * 100) + '%"></i></div>';
      if (S.msg[s.kind]) h += '<div class="net-fix">' + S.msg[s.kind] + '</div>';
      if (problems.length) h += '<div class="net-fix"><b>Fix before sending (Company Profile):</b><ul>' + problems.slice(0, 20).map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + (problems.length > 20 ? '<li>…and ' + (problems.length - 20) + ' more</li>' : '') + '</ul></div>';
      if (S.open[s.kind] && rows.length) h += siteTable(rows, s.kind);
      if (s.kind === 'keys') h += testHtml(rows);
      h += '</div>';
    });
    $('netSteps').innerHTML = h;
    wire();
  }

  function pingHtml(st) {
    var rows = st.ping || [];
    if (!rows.length) return '';
    var ok = 0, bad = [], ver = {};
    rows.forEach(function (r) {
      if (r.status === 'error') { bad.push(r); return; }
      ok++;
      try { var d = JSON.parse(r.detail || '{}'); var v = d.version || d.plugin_version || '?'; ver[v] = (ver[v] || 0) + 1; } catch (e) { ver['?'] = (ver['?'] || 0) + 1; }
    });
    var h = '<div class="muted" style="font-size:12px;margin:4px 0">Last health check: <span class="badge ok">' + ok + ' answering</span> ' + (bad.length ? '<span class="badge fail">' + bad.length + ' not answering</span> ' : '') +
      'plugin versions: ' + Object.keys(ver).map(function (v) { return esc(v) + ' × ' + ver[v]; }).join(', ') + ' · <a href="#" data-net-toggle="ping">' + (S.open.ping ? 'hide' : 'show sites') + '</a></div>';
    if (S.open.ping) h += siteTable(rows, 'ping');
    return h;
  }

  function siteTable(rows, kind) {
    var sorted = rows.slice().sort(function (a, b) { return (a.status === 'error' ? 0 : 1) - (b.status === 'error' ? 0 : 1) || a.site.localeCompare(b.site); });
    var h = '<table class="net-tbl"><thead><tr><th>Site</th><th>Result</th><th>HTTP</th><th>Message / link</th></tr></thead><tbody>';
    sorted.forEach(function (r) {
      var extra = '';
      if (r.url) extra += ' <a href="' + esc(r.url) + '" target="_blank" rel="noopener">open</a>';
      if (r.mode) extra += ' <span class="muted">(' + esc(r.mode) + (r.verified ? ', verified' : '') + ')</span>';
      var msg = r.message;
      if (kind === 'ping' && r.status !== 'error') { try { var d = JSON.parse(r.detail || '{}'); msg = 'v' + (d.version || d.plugin_version || '?') + (d.sms !== undefined ? ' · SMS ' + (d.sms ? 'on' : 'off') : '') + (d.smtp !== undefined ? ' · SMTP ' + (d.smtp ? 'on' : 'off') : ''); } catch (e) { /* keep message */ } }
      h += '<tr><td>' + esc(r.site.replace(/^https?:\/\//, '')) + '</td><td><span class="badge ' + (r.status === 'error' ? 'fail' : 'ok') + '">' + esc(r.status) + '</span></td><td>' + (r.http || '—') + '</td><td class="msg">' + esc(msg) + extra + '</td></tr>';
    });
    return h + '</tbody></table>';
  }

  function testHtml(rows) {
    var withKey = rows.filter(function (r) { return r.hasKey; });
    if (!withKey.length) return '';
    return '<div class="net-row" style="margin-top:10px"><span style="font-size:12px">Send a test <b>draft</b> post to</span><select id="netTestSite">' +
      withKey.map(function (r) { return '<option value="' + esc(r.site) + '">' + esc(r.site.replace(/^https?:\/\//, '')) + '</option>'; }).join('') +
      '</select><button type="button" id="netTestBtn">Send test draft</button><span id="netTestMsg" class="muted" style="font-size:12px"></span></div>';
  }

  function wire() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-net-run]'), function (b) {
      b.addEventListener('click', function () { run(b.getAttribute('data-net-run')); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('[data-net-toggle]'), function (a) {
      a.addEventListener('click', function (e) { e.preventDefault(); var k = a.getAttribute('data-net-toggle'); S.open[k] = !S.open[k]; draw(); });
    });
    var dl = $('netDlKeys'); if (dl) dl.addEventListener('click', downloadKeys);
    var tb = $('netTestBtn'); if (tb) tb.addEventListener('click', sendTest);
  }

  function scopeText(o) {
    var c = S.state.config;
    if (o.scope === 'live') return c.liveSites + ' live sites';
    if (o.scope === 'custom') return 'the sites you listed';
    return 'all ' + c.sites + ' network sites';
  }

  function run(kind) {
    var o = opts(), cid = S.cid;
    var label = { account: 'create the login account', author: 'create the Verified Author', profile: 'create the Business Profile link', 'profile-remove': 'take the unverified business link offline', keys: 'create publishing keys' }[kind];
    if (o.scope !== 'custom' && !window.confirm('Send "' + label + '" for ' + (S.state.loginEmail || 'this customer') + ' to ' + scopeText(o) + '?')) return;
    var slot = kind === 'profile-remove' ? 'profile' : kind;
    S.busy[slot] = true; S.msg[slot] = '';
    draw();
    S.api('/network/customers/' + cid + '/run', { method: 'POST', body: { kind: kind, scope: o.scope, sites: o.sites, options: o.options } })
      .then(function () { S.busy[slot] = false; if (cid === S.cid) { stop(); return load(false); } })
      .catch(function (err) { S.busy[slot] = false; S.msg[slot] = esc(err.message); if (cid === S.cid) draw(); });
  }

  function ping() {
    var o = opts(), cid = S.cid;
    S.api('/network/ping', { method: 'POST', body: { scope: o.scope, sites: o.sites } })
      .then(function () { if (cid === S.cid) { stop(); return load(false); } })
      .catch(function (err) { var b = $('netConfig'); if (b) b.insertAdjacentHTML('beforeend', '<div class="net-warn bad">' + esc(err.message) + '</div>'); });
  }

  function downloadKeys() {
    var cid = S.cid;
    if (!window.confirm('Download the publishing keys of this customer? Keep the file private: each key can post articles on its site.')) return;
    S.api('/network/customers/' + cid + '/keys').then(function (keys) {
      var blob = new Blob([JSON.stringify(keys, null, 2)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'openink-network-keys-' + cid.slice(0, 8) + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    }).catch(function (err) { S.msg.keys = esc(err.message); draw(); });
  }

  function sendTest() {
    var site = $('netTestSite').value, m = $('netTestMsg'), cid = S.cid;
    m.textContent = 'Sending…';
    S.api('/network/customers/' + cid + '/publish-test', { method: 'POST', body: { site: site, title: 'Openink Engine test draft' } })
      .then(function (r) { if (m) m.textContent = (r.ok ? 'Saved as a draft (' + r.http + '). ' : 'Failed (' + r.http + '): ') + (r.message || '') + (r.url ? ' ' + r.url : ''); })
      .catch(function (err) { if (m) m.textContent = 'Failed: ' + err.message; });
  }

  return { render: render, stop: stop };
})();
