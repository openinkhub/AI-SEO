// Profile > Account > "Openink Network": create the person's login account, the Verified Author and the article-publishing API keys on the 135 Openink network sites. The Engine signs and sends every call
// (src/network/); this file only draws the panel. NetworkPanel.render(boxEl, customer, api, only)
//   only = 'profile' draws just the Business Profile step: that is how the Layer 30 page uses it (the step is no longer on Profile > Account).
//   api(path, {method, body}) -> Promise (the dashboard's authenticated fetch helper)
var NetworkPanel = (function () {
  var S = { cid: null, timer: null, state: null, busy: {}, msg: {}, open: {}, arts: [], aopen: {}, amsg: '', authorDirty: false };
  var STEPS = [
    { kind: 'account', n: 1, title: 'Login account', btn: 'Create account',
      text: 'Creates the person\'s verified login on every site (same email, one account per site). Safe to repeat: sites that already have it answer "exists".' },
    { kind: 'author', n: 2, title: 'Verified Author', btn: 'Make Verified Author',
      text: 'Personal details, "Verified Author" badge and publishing access. The details are in the Verified Author card above: they come from the customer\'s Primary Contact in the Company Profile, or you fill them in there.' },
    { kind: 'profile', n: 3, title: 'Business Profile', btn: 'Create Business Profile link',
      text: 'The public business page (industry / domain / sector / brand). Verified only with a registered GST / CIN / Udyam and "business checked" ticked; otherwise it is live as "verification pending".' },
    { kind: 'keys', n: 4, title: 'Article publishing keys', btn: 'Create publishing keys',
      text: 'Optional. Not needed for the "Publish article" section below (that is signed by the Engine). Only for customers who publish from their own tools: one API key per site (Verified Authors only, max 5 per site), stored encrypted and never shown on this page.' }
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
      'button.saved{background:#16a34a!important;border-color:#16a34a!important;color:#fff!important}.net-warn.bad{background:var(--fail-bg);color:var(--fail)}.net-warn.good{background:var(--ok-bg);color:var(--ok)}';
    document.head.appendChild(st);
  })();

  // The dashboard's api() hands an HTML error page (e.g. the hosting's 503 while the Engine restarts) back as data: treat it as a failed call.
  function call(path, o) {
    return S.api(path, o).then(function (r) {
      if (r && typeof r === 'object' && r.__html !== undefined) throw new Error(r.ok ? 'The Engine answered with a web page instead of data' : 'The Engine is restarting (it answered with an error page)');
      return r;
    });
  }

  function stop() { if (S.timer) { clearInterval(S.timer); S.timer = null; } }

  function render(box, cust, api, only) {
    stop();
    S = { cid: cust.id, timer: null, state: null, busy: {}, msg: {}, open: {}, arts: [], aopen: {}, amsg: '', authorDirty: false, authorSaved: false, watch: null, api: api, cust: cust, box: box, only: only || '' };
if (S.only) {
      box.innerHTML = '<section class="card" id="netCard"><div class="page-head" style="margin-bottom:6px"><h2><span class="layer-tag">Openink Network</span>Business Profile link on the network sites</h2></div>' +
        '<p class="lead">Admin only. Creates this customer\'s public Business Profile page on the network sites; the Engine signs each call. The details come from the Company Profile and nothing is sent while a problem is listed. The "I checked this business" tick is kept in the Verified Author card (Profile &gt; Account): it is saved the moment you change it and stays until you edit it. This page only uses the saved value.</p>' +
        '<div id="netSavedLine" class="muted" style="margin:0 0 8px"></div><div id="netConn"></div><div id="netConfig"></div><div id="netOpts"></div><div id="netSteps"><p class="muted">Loading...</p></div></section>';
    } else {
          box.innerHTML = '<section class="card" id="netCard"><div class="page-head" style="margin-bottom:6px"><h2><span class="layer-tag">Openink Network</span>Account, Verified Author &amp; article publishing</h2>' +
      '<button type="button" id="netPingBtn">Check all sites</button></div>' +
      '<p class="lead">Admin only. The Engine signs each call with the network private key (kept in the server settings, never on this page) and sends it to the Openink network sites. Details come from this customer\'s Company Profile; nothing is sent while a call still has problems listed.</p>' +
      '<div id="netConn"></div><div id="netConfig"></div><div id="netAuthor"></div><div id="netOpts"></div><div id="netSteps"><p class="muted">Loading…</p></div><div id="netArt"></div></section>';
    }
    var pingBtn = $('netPingBtn'); if (pingBtn) pingBtn.addEventListener('click', ping);
    load(true);
  }

  function load(first) {
    var cid = S.cid;
    return call('/network/customers/' + cid).then(function (st) {
      if (cid !== S.cid) return;
      if (!$('netSteps')) { stop(); return; } // the page was left
      if (!st || !st.config) throw new Error('The Engine gave no data');
      S.state = st;
      if (S.offline) { S.offline = false; var cn0 = $('netConn'); if (cn0) cn0.innerHTML = ''; }
      if (first) { drawOpts(); if (!S.only) drawArtForm(); }
      drawSavedLine();
      watchProgress();
      drawAuthor(first);
      draw();
      if (!S.only) loadArts();
      var running = (st.job && !st.job.finishedAt) || (st.pingJob && !st.pingJob.finishedAt);
      if ((running || S.watch) && !S.timer) S.timer = setInterval(function () { load(false); }, running ? 2000 : 4000);
      if (!running && !S.watch) stop();
    }).catch(function (err) {
      if (cid !== S.cid || !$('netSteps')) return;
      if (S.state) {
        // The Engine did not answer (it may be restarting): keep everything on screen and try again.
        S.offline = true;
        var cn = $('netConn'); if (cn) cn.innerHTML = '<div class="net-warn bad">The Engine is not answering right now (' + esc(err.message) + '). Nothing is lost: trying again every few seconds…</div>';
        if (!S.timer) S.timer = setInterval(function () { load(false); }, 3000);
        return;
      }
      // First load while the Engine is restarting: say so and keep trying (it comes up within a minute or two).
      var b = $('netSteps'); if (b) b.innerHTML = '<p class="muted">The Engine is not answering yet (' + esc(err.message) + '). Trying again every few seconds…</p>';
      if (S.retry) clearTimeout(S.retry);
      S.retry = setTimeout(function () { S.retry = null; if (cid === S.cid && $('netSteps') && !S.state) load(first); }, 3000);
    });
  }

  function opts() {
    var sv = (S.state && S.state.options) || {}; // saved settings: used when the Verified Author card (with the ticks) is not on this page
    function ch(id, k) { var e = $(id); return e ? !!e.checked : !!sv[k]; }
    var scope = ($('netScope') || {}).value || 'all';
    return {
      scope: scope,
      sites: scope === 'custom' ? ($('netSites') || {}).value || '' : '',
      options: {
        accountType: ($('netType') || {}).value || sv.accountType || 'publisher',
        checkedOffline: ch('netChecked', 'checkedOffline'), commsConsent: ch('netComms', 'commsConsent'),
        businessReviewApproved: ch('netBiz', 'businessReviewApproved'), sendNotification: ch('netNotify', 'sendNotification'),
        registeredAt: String($('netRegAt') ? $('netRegAt').value : (sv.registeredAt || '')).trim()
      }
    };
  }

  function yesterday() { var d = new Date(Date.now() - 86400000); return d.toISOString().slice(0, 10); }

  function drawOpts() {
    $('netOpts').innerHTML = '<div class="net-opts">' +
      '<div><b>Login email</b><div id="netEmail" class="muted" style="font-size:13px"></div><div class="muted" style="font-size:11px">From Layer 1 &gt; Registered Email.</div></div>' +
      '<div><label>Sites <select id="netScope"><option value="all">All network sites</option><option value="live">Only live sites</option><option value="failed">Only sites that failed or have no result (retry)</option><option value="missing">Only sites without any result (continue a run that stopped)</option><option value="custom">Only the sites I list (test run)</option></select></label>' +
      '<textarea id="netSites" rows="3" placeholder="One site per line, e.g. https://startupseo.blog" style="display:none;margin-top:4px"></textarea></div>' +
      '<div class="muted" style="font-size:11px;align-self:end">' + (S.only ? 'The consent ticks, including "I checked this business", are in the Verified Author card (Profile &gt; Account) and are saved the moment you change them.' : 'Account type, registration date and the consent ticks are in the Verified Author card above and are saved with it.') + '</div></div>';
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
    // Guest Post customers: account, Verified Author and publishing key go only to the predefined sites of the plan.
    var sc = $('netScope'); if (sc && sc.options[0]) sc.options[0].textContent = c.guestLayer ? 'All ' + c.sites + ' predefined Guest Post sites of this plan' : 'All network sites';
    var warn = '';
    if (c.signing === 'none') warn = '<div class="net-warn bad">The network signing key is not set on the server' + (c.problem ? ' (' + esc(c.problem) + ')' : '') + '. Add <b>OPENINK_NETWORK_PRIVATE_KEY</b> (the private key from openink-keygen.php) to the server settings and restart. Nothing can be sent until then.</div>';
    else warn = '<div class="net-warn good">Signing key set (' + (c.signing === 'ed25519' ? 'Ed25519' : 'older shared secret') + ') · ' + (c.guestLayer ? c.sites + ' predefined Guest Post sites of this plan (Layer ' + c.guestLayer + ') - the other network sites are not used for this customer' : c.sites + ' network sites') + ' (' + c.liveSites + ' live)' + (c.keyStorage ? '' : ' · <b>API_KEYS_SECRET missing: publishing keys cannot be stored</b>') + '</div>';
    warn += (S.only ? '' : pingHtml(st)) + autoHtml(st);
    $('netConfig').innerHTML = warn;
    var pb = $('netPingBtn'); if (pb) pb.disabled = c.signing === 'none' || !!(st.pingJob && !st.pingJob.finishedAt);

    var h = '';
    STEPS.filter(function (s) { return S.only ? s.kind === S.only : s.kind !== 'profile'; }).forEach(function (s, ix) {
      var rows = st.results[s.kind] || [];
      var cn = counts(rows);
      var job = st.job && st.job.kind.replace('-remove', '') === s.kind ? st.job : null;
      var running = job && !job.finishedAt;
      var anyRunning = st.job && !st.job.finishedAt;
      var problems = st.problems[s.kind] || [];
      h += '<div class="net-step"><h3>' + (S.only ? '' : (ix + 1) + '. ') + esc(s.title) + '</h3><p class="lead">' + esc(s.text) + '</p>';
      h += '<div class="net-row"><button type="button" class="primary" data-net-run="' + s.kind + '"' + (c.signing === 'none' || anyRunning || S.busy[s.kind] ? ' disabled' : '') + '>' + esc(s.btn) + '</button>';
      if (s.kind === 'profile') h += '<button type="button" data-net-run="profile-remove"' + (c.signing === 'none' || anyRunning ? ' disabled' : '') + ' title="Takes an unverified business link offline (a verified one is kept)">Remove unverified link</button>';
      if (s.kind === 'keys') h += '<button type="button" id="netDlKeys"' + (rows.some(function (r) { return r.hasKey; }) ? '' : ' disabled') + '>Download keys (JSON)</button>';
      if (cn.err && S.open[s.kind] === undefined) S.open[s.kind] = true; // failures open by themselves so the reasons are visible
      if (rows.length) h += '<span class="muted" style="font-size:12px">' + (cn.ok ? '<span class="badge ok">' + cn.ok + ' ok</span> ' : '') + (cn.err ? '<span class="badge fail">' + cn.err + ' failed</span> ' : '') + 'last run ' + esc(when(cn.last)) + ' · <a href="#" data-net-toggle="' + s.kind + '">' + (S.open[s.kind] ? 'hide sites' : 'show sites') + '</a></span>';
      else h += '<span class="muted" style="font-size:12px">Not run yet</span>';
      h += '</div>';
      if (S.watch && S.watch.slot === s.kind && !running) h += '<div class="net-warn good" style="margin-top:6px">' + Math.max(0, S.watch.target - (S.watch.answered || 0)) + ' of ' + S.watch.target + ' sites still to answer. ' + (S.watch.auto ? 'The Engine continues this run by itself (also after a restart); ' : 'If the Engine restarts, run it again with Sites set to “Only sites that failed or have no result”; ') + 'this page keeps updating.</div>';
      else if (rows.length && s.kind !== 'keys' && rows.length < c.sites && !running) h += '<div class="net-warn bad" style="margin-top:6px">' + (c.sites - rows.length) + ' of ' + c.sites + ' sites have no result for this step. Set Sites to “Only sites that failed or have no result” and run it again.</div>';
      if (running) h += '<div class="muted" style="font-size:12px;margin-top:6px">Running… ' + job.done + ' of ' + job.total + ' sites answered</div><div class="net-bar"><i style="width:' + Math.round(job.done / Math.max(1, job.total) * 100) + '%"></i></div>';
      if (S.msg[s.kind]) h += '<div class="net-fix">' + S.msg[s.kind] + '</div>';
      if (problems.length) h += '<div class="net-fix"><b>Fix before sending (' + (s.kind === 'account' || s.kind === 'author' ? 'Verified Author card above, or the Company Profile' : 'Company Profile') + '):</b><ul>' + problems.slice(0, 20).map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + (problems.length > 20 ? '<li>…and ' + (problems.length - 20) + ' more</li>' : '') + '</ul></div>';
      if (S.open[s.kind] && rows.length) h += siteTable(rows, s.kind);
      if (s.kind === 'keys') h += testHtml(rows);
      h += '</div>';
    });
    $('netSteps').innerHTML = h;
    wire();
  }


  // ---------- Verified Author (admin only): the 13 details, from the onboarding form or typed here ----------
  function authorInput(f) {
    var id = 'netAu_' + f.key, v = Array.isArray(f.value) ? f.value.join('\n') : (f.value || '');
    if (f.kind === 'age') return '<select id="' + id + '" data-au="' + f.key + '"><option value="">— select —</option><option value="adult"' + (v === 'adult' ? ' selected' : '') + '>Adult - the person is 18 or older</option></select>';
    if (f.kind === 'long' || f.kind === 'list') return '<textarea id="' + id + '" data-au="' + f.key + '" rows="' + (f.kind === 'long' ? 4 : 3) + '" style="width:100%">' + esc(v) + '</textarea>';
    var up = f.kind === 'photo' ? '<span class="muted" style="font-size:11px;display:block;margin-top:3px">or upload JPG / PNG / WebP (max 2 MB): <input type="file" data-au-file="' + f.key + '" accept="image/png,image/jpeg,image/webp" style="width:auto;font-size:11px"> <span data-au-msg="' + f.key + '"></span></span>' : '';
    return '<input type="text" id="' + id + '" data-au="' + f.key + '" value="' + esc(v) + '" style="width:100%">' + up;
  }

  function sourceBadge(f) {
    if (f.source === 'admin') return '<span class="badge">set by admin</span>';
    if (f.source === 'onboarding') return '<span class="badge ok">from onboarding: ' + esc(f.from) + '</span>';
    return f.required ? '<span class="badge fail">missing</span> <span class="muted" style="font-size:11px">(onboarding: ' + esc(f.from) + ')</span>' : '<span class="muted" style="font-size:11px">optional</span>';
  }

  // Layer 30 page: shows the saved settings the Business Profile call will use (they are changed in the Verified Author card).
  function drawSavedLine() {
    var el = $('netSavedLine'); if (!el) return;
    var o = (S.state && S.state.options) || {};
    el.innerHTML = 'Saved settings used for this call: <b>' + (o.businessReviewApproved ? 'I checked this business \u2713 (Verified Business)' : 'business not ticked as checked') + '</b> \u00b7 account type <b>' + esc(o.accountType === 'organization' ? 'Organization' : 'Publisher') + '</b>' + (o.registeredAt ? ' \u00b7 registered ' + esc(o.registeredAt) : '') + '.';
  }

  // The account settings are saved on their own the moment one is changed (no need to press the author Save button) and stay until edited again.
  function saveOptions() {
    var cid = S.cid, m = $('netOptMsg'); if (!m) return;
    m.style.color = ''; m.textContent = 'Saving\u2026';
    call('/network/customers/' + cid + '/options', { method: 'PUT', body: { data: utf8b64(JSON.stringify({ options: opts().options })) } })
      .then(function (r) { if (cid !== S.cid) return; if (S.state && r && r.options) S.state.options = r.options; var mm = $('netOptMsg'); if (mm) { mm.style.color = ''; mm.textContent = 'Saved \u2713 (kept until you change it)'; } })
      .catch(function (err) { var mm = $('netOptMsg'); if (!mm) return; var e = err.message; mm.style.color = 'var(--fail)'; mm.innerHTML = 'Not saved: ' + (Array.isArray(e) ? e.map(esc).join('; ') : esc(e)); });
  }

  function drawAuthor(force) {
    var box = $('netAuthor'), st = S.state;
    if (!box || !st || !st.author) return;
    if (S.authorDirty && !force) return;
    var miss = st.author.filter(function (f) { return f.required && f.source === 'missing'; }).length;
    var h = '<div class="net-step"><h3>Verified Author <span class="badge">admin only</span></h3>' +
      '<p class="lead">The 13 personal details sent with the login account and the Verified Author. Each one is taken from the matching Primary Contact field the customer filled in the onboarding form; if the form has nothing, type it here (it is saved for this customer). ' +
      (miss ? '<b>' + miss + ' required detail' + (miss === 1 ? ' is' : 's are') + ' still missing.</b>' : 'Nothing required is missing.') + '</p><div class="net-opts" id="netAuForm">';
    st.author.forEach(function (f) {
      var wide = f.kind === 'long' || f.kind === 'list';
      h += '<div' + (wide ? ' style="grid-column:1/-1"' : '') + '><label style="display:block;font-weight:600">' + esc(f.label) + (f.required ? ' <b class="req" style="color:#dc2626">*</b>' : '') + '</label>' + authorInput(f) + '<div style="margin-top:3px">' + sourceBadge(f) + '</div></div>';
    });
    var o = st.options || {};
    function ck(id, on, label) { return '<label><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '> ' + label + '</label>'; }
    h += '<div style="grid-column:1/-1;border-top:1px solid var(--border);padding-top:8px"><b>Account settings</b> <span class="muted" style="font-size:12px">saved together with the author details and used for every network call</span></div>' +
      '<div><label style="display:block;font-weight:600">Account type</label><select id="netType"><option value="publisher"' + (o.accountType !== 'organization' ? ' selected' : '') + '>Publisher (person)</option><option value="organization"' + (o.accountType === 'organization' ? ' selected' : '') + '>Organization (person + business)</option></select></div>' +
      '<div><label style="display:block;font-weight:600">Registration date (back-dated account, optional)</label><input type="date" id="netRegAt" value="' + esc(o.registeredAt || '') + '" max="' + yesterday() + '" min="2000-01-01"><div class="muted" style="font-size:11px">Sent as "Member since" with the account call (step 1). Empty = today.</div></div>' +
      ck('netChecked', o.checkedOffline, 'I checked this person myself and they accepted the Terms &amp; Privacy (logged as a consent record)') +
      ck('netComms', o.commsConsent, 'The person agreed to email &amp; WhatsApp messages (logged as a consent record)') +
      ck('netBiz', o.businessReviewApproved, 'I checked this business: make it a "Verified Business" (needs a registered GST / CIN / Udyam)') +
      ck('netNotify', o.sendNotification, 'Email the person their login details from each site') +
      '<div style="grid-column:1/-1"><span id="netOptMsg" class="muted" style="font-size:12px">Saved: these settings are kept as soon as you change them.</span></div>';
    h += '</div><div class="net-row"><button type="button" class="primary' + (S.authorSaved ? ' saved' : '') + '" id="netAuSave">' + (S.authorSaved ? 'Saved \u2713' : 'Save author details &amp; settings') + '</button><span id="netAuMsg" class="muted" style="font-size:12px"></span></div></div>';
    box.innerHTML = h;
    S.authorDirty = false;
    var form = $('netAuForm');
    ['input', 'change'].forEach(function (ev) { form.addEventListener(ev, function (e) { if (e.target && /^net(Type|RegAt|Checked|Comms|Biz|Notify)$/.test(e.target.id || '')) return; S.authorDirty = true; S.authorSaved = false; var b = $('netAuSave'); if (b) { b.textContent = 'Save author details & settings'; b.classList.remove('saved'); } var m = $('netAuMsg'); if (m) m.textContent = ''; }); });
    $('netAuSave').addEventListener('click', saveAuthor);
    ['netType', 'netRegAt', 'netChecked', 'netComms', 'netBiz', 'netNotify'].forEach(function (id) { var el = $(id); if (el) el.addEventListener('change', saveOptions); });
    Array.prototype.forEach.call(form.querySelectorAll('[data-au-file]'), function (inp) { inp.addEventListener('change', function () { uploadAuthorPhoto(inp); }); });
  }

  function uploadAuthorPhoto(inp) {
    var key = inp.getAttribute('data-au-file'), msg = form_msg(key), f = inp.files && inp.files[0], cid = S.cid;
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) { msg.textContent = 'Over 2 MB.'; inp.value = ''; return; }
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { msg.textContent = 'Choose a PNG, JPG or WebP image.'; inp.value = ''; return; }
    msg.textContent = 'Uploading…';
    var fd = new FormData(); fd.append('file', f);
    call('/customers/' + cid + '/logo', { method: 'POST', body: fd }).then(function (r) {
      if (cid !== S.cid) return;
      var el = $('netAu_' + key); if (el) { el.value = r.url; S.authorDirty = true; S.authorSaved = false; }
      msg.textContent = 'Uploaded - save the author details to keep it.';
    }).catch(function (err) { msg.textContent = 'Upload failed: ' + err.message; }).then(function () { inp.value = ''; });
  }
  function form_msg(key) { return document.querySelector('[data-au-msg="' + key + '"]') || document.createElement('span'); }

  function saveAuthor() {
    var cid = S.cid, btn = $('netAuSave'), msg = $('netAuMsg'), values = {};
    Array.prototype.forEach.call($('netAuForm').querySelectorAll('[data-au]'), function (el) {
      var k = el.getAttribute('data-au'), v = el.value;
      values[k] = k === 'author_expertise' ? v.split('\n').map(function (x) { return x.trim(); }).filter(Boolean) : v.trim();
    });
    btn.disabled = true; msg.textContent = 'Saving…'; msg.style.color = '';
    call('/network/customers/' + cid + '/author', { method: 'PUT', body: { data: utf8b64(JSON.stringify({ values: values, options: opts().options })) } })
      .then(function () { if (cid !== S.cid) return; S.authorDirty = false; S.authorSaved = true; return load(false).then(function () { drawAuthor(true); var b = $('netAuSave'); if (b) { b.textContent = 'Saved \u2713'; b.classList.add('saved'); } }); })
      .catch(function (err) { var m = err.message; msg.style.color = 'var(--fail)'; msg.innerHTML = Array.isArray(m) ? m.map(esc).join('; ') : esc(m); btn.disabled = false; });
  }

  // ---------- Publish article (signed by the Engine as the customer's Verified Author; no API key) ----------
  var AFIELDS = [
    ['title', 'Title'], ['subtitle', 'Subtitle (optional)'], ['category', 'Category (optional)'], ['tags', 'Tags, comma separated (optional)'],
    ['featured_image_url', 'Featured image (https link, optional)'], ['seo_title', 'SEO title (optional)'], ['meta_description', 'Meta description (optional)'],
    ['target_keyword_1', 'Target keyword 1 (optional)'], ['target_keyword_2', 'Target keyword 2 (optional)'], ['external_url', 'External URL (optional)'],
    ['published_at', 'Back-date: publish date (optional) e.g. 2026-03-15 or 2026-03-15 18:30; past only, not before the account registration date']
  ];

  function drawArtForm() {
    var h = '<div class="net-step"><h3>4. Publish article</h3>' +
      '<p class="lead">Signed by the Engine as this customer\'s <b>Verified Author</b> (step 2 must be done on each site). No API key. Each site screens the article, credits the author, and allows <b>one published article per author per day</b>: a second one that day is saved as a draft (&quot;daily limit&quot;). Send the same ref again the next day to publish it. Sending the same ref again always <b>edits</b> that article.</p>' +
      '<div class="net-opts" id="netAForm">';
    AFIELDS.forEach(function (f) { h += '<label style="display:block">' + esc(f[1]) + '<input type="text" id="netA_' + f[0] + '" style="width:100%"></label>'; });
    h += '<label style="display:block">Answer summary (optional)<textarea id="netA_answer_summary" rows="2"></textarea></label>' +
      '<label style="display:block;grid-column:1/-1">Content (HTML)<textarea id="netA_content" rows="9" placeholder="&lt;p&gt;Intro…&lt;/p&gt;&lt;h2&gt;…&lt;/h2&gt;"></textarea></label>' +
      '<label style="display:block">Status <select id="netA_status"><option value="publish">Publish</option><option value="draft">Save as draft</option></select></label>' +
      '<label style="display:block">Ref (leave empty for a new article) <input type="text" id="netA_ref" style="width:100%" placeholder="auto"></label>' +
      '<div><label>Send to <select id="netAScope"><option value="custom">Only the sites I list (what the customer chose)</option><option value="live">All live sites</option></select></label>' +
      '<textarea id="netASites" rows="3" placeholder="One site per line, e.g. https://openinkhub.blog" style="margin-top:4px"></textarea></div></div>' +
      '<div class="net-row"><button type="button" class="primary" id="netAPublish">Send article</button><button type="button" id="netAClear">Clear form</button></div>' +
      '<div id="netAMsg"></div><div id="netArtList"></div></div>';
    $('netArt').innerHTML = h;
    $('netAScope').addEventListener('change', function () { $('netASites').style.display = $('netAScope').value === 'custom' ? '' : 'none'; });
    $('netAPublish').addEventListener('click', sendArticle);
    $('netAClear').addEventListener('click', function () { fillForm({}, ''); });
  }

  function fillForm(f, sites) {
    AFIELDS.forEach(function (k) { var e = $('netA_' + k[0]); if (e) e.value = k[0] === 'tags' ? (Array.isArray(f.tags) ? f.tags.join(', ') : (f.tags || '')) : (f[k[0]] || ''); });
    ['answer_summary', 'content', 'ref'].forEach(function (k) { var e = $('netA_' + k); if (e) e.value = f[k] || ''; });
    $('netA_status').value = f.status === 'draft' ? 'draft' : 'publish';
    $('netAScope').value = 'custom'; $('netASites').style.display = ''; $('netASites').value = sites || '';
    $('netAMsg').innerHTML = f.ref ? '<div class="net-warn good">Editing ref ' + esc(f.ref) + ': Send article updates it on the sites (no copy).</div>' : '';
  }

  function utf8b64(str) { return btoa(unescape(encodeURIComponent(str))); }

  function sendArticle() {
    var cid = S.cid, a = {};
    AFIELDS.forEach(function (k) { a[k[0]] = $('netA_' + k[0]).value; });
    ['answer_summary', 'content', 'ref', 'status'].forEach(function (k) { a[k] = $('netA_' + k).value; });
    var scope = $('netAScope').value, sites = scope === 'custom' ? $('netASites').value : '';
    if (scope === 'custom' && !sites.trim()) { $('netAMsg').innerHTML = '<div class="net-fix">List the sites the customer chose, or pick "All live sites".</div>'; return; }
    if (scope === 'live' && !window.confirm('Send this article to ALL live sites?')) return;
    $('netAMsg').innerHTML = '<span class="muted">Sending…</span>';
    call('/network/customers/' + cid + '/articles', { method: 'POST', body: { data: utf8b64(JSON.stringify({ article: a, scope: scope, sites: sites })) } })
      .then(function (r) {
        if (cid !== S.cid) return;
        $('netAMsg').innerHTML = '<div class="net-warn good">Sent to ' + r.sites + ' site(s). Ref: <b>' + esc(r.ref) + '</b>. Results appear below.</div>';
        $('netA_ref').value = r.ref; stop(); return load(false);
      })
      .catch(function (err) { var m = err.message; $('netAMsg').innerHTML = '<div class="net-fix">' + (Array.isArray(m) ? '<ul>' + m.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : esc(m)) + '</div>'; });
  }

  function loadArts() {
    var cid = S.cid;
    return call('/network/customers/' + cid + '/articles').then(function (list) { if (cid !== S.cid) return; S.arts = list || []; drawArtList(); }).catch(function () { /* list is optional */ });
  }

  function artCounts(sites) {
    var c = { pub: 0, draft: 0, quota: 0, taken: 0, redated: 0, fail: 0, off: 0 };
    sites.forEach(function (r) {
      if (r.status === 'error') c.fail++;
      else if (r.status === 'deleted' || r.status === 'unpublished') c.off++;
      else if (r.postStatus === 'publish') c.pub++;
      else { c.draft++; if (r.quotaStatus === 'daily_limit_reached') c.quota++; else if (r.quotaStatus === 'date_taken') c.taken++; }
      if (r.quotaStatus === 'redated') c.redated++;
    });
    return c;
  }

  function drawArtList() {
    var box = $('netArtList'); if (!box) return;
    if (!S.arts.length) { box.innerHTML = ''; return; }
    var busy = S.state && S.state.job && !S.state.job.finishedAt;
    var h = '<table class="net-tbl"><thead><tr><th>Article</th><th>Result per site</th><th></th></tr></thead><tbody>';
    S.arts.forEach(function (a) {
      var c = artCounts(a.sites);
      h += '<tr><td><b>' + esc(a.title) + '</b><br><span class="muted">' + esc(a.ref) + ' · ' + esc(when(a.updatedAt)) + '</span></td><td>' +
        (c.pub ? '<span class="badge ok">' + c.pub + ' published</span> ' : '') + (c.draft ? '<span class="badge">' + c.draft + ' draft' + (c.quota ? ' (' + c.quota + ' daily limit)' : '') + (c.taken ? ' (' + c.taken + ' date already taken - send again with a free date)' : '') + '</span> ' : '') + (c.redated ? '<span class="badge ok">' + c.redated + ' re-dated</span> ' : '') +
        (c.off ? '<span class="badge">' + c.off + ' unpublished/deleted</span> ' : '') + (c.fail ? '<span class="badge fail">' + c.fail + ' failed</span> ' : '') +
        (!a.sites.length ? '<span class="muted">waiting…</span> ' : '') + '<a href="#" data-art-toggle="' + esc(a.ref) + '">' + (S.aopen[a.ref] ? 'hide sites' : 'show sites') + '</a></td><td style="white-space:nowrap">' +
        '<button type="button" data-art-edit="' + esc(a.ref) + '">Edit</button> ' +
        '<button type="button" data-art-act="retry" data-ref="' + esc(a.ref) + '"' + (busy ? ' disabled' : '') + '>Retry missing</button> ' +
        '<button type="button" data-art-act="unpublish" data-ref="' + esc(a.ref) + '"' + (busy ? ' disabled' : '') + '>Unpublish</button> ' +
        '<button type="button" data-art-act="delete" data-ref="' + esc(a.ref) + '"' + (busy ? ' disabled' : '') + '>Delete</button></td></tr>';
      if (S.aopen[a.ref]) {
        h += '<tr><td colspan="3"><table class="net-tbl"><thead><tr><th>Site</th><th>Result</th><th>Post</th><th>Message / link</th></tr></thead><tbody>';
        a.sites.slice().sort(function (x, y) { return (x.status === 'error' ? 0 : 1) - (y.status === 'error' ? 0 : 1) || x.site.localeCompare(y.site); }).forEach(function (r) {
          h += '<tr><td>' + esc(r.site.replace(/^https?:\/\//, '')) + '</td><td><span class="badge ' + (r.status === 'error' ? 'fail' : 'ok') + '">' + esc(r.status) + '</span></td><td>' + esc(r.postStatus || '') + (r.quotaStatus ? ' <span class="badge">' + esc(r.quotaStatus.replace(/_/g, ' ')) + '</span>' : '') +
            '</td><td class="msg">' + (r.status === 'error' ? esc(r.message) : '') + (r.url ? ' <a href="' + esc(r.url) + '" target="_blank" rel="noopener">open</a>' : '') + '</td></tr>';
        });
        h += '</tbody></table></td></tr>';
      }
    });
    box.innerHTML = h + '</tbody></table>';
    Array.prototype.forEach.call(box.querySelectorAll('[data-art-toggle]'), function (x) { x.addEventListener('click', function (e) { e.preventDefault(); var r = x.getAttribute('data-art-toggle'); S.aopen[r] = !S.aopen[r]; drawArtList(); }); });
    Array.prototype.forEach.call(box.querySelectorAll('[data-art-edit]'), function (x) {
      x.addEventListener('click', function () {
        var ref = x.getAttribute('data-art-edit');
        var a = S.arts.filter(function (z) { return z.ref === ref; })[0]; if (!a) return;
        var f = a.fields || {}; f.ref = a.ref;
        fillForm(f, a.sites.map(function (r) { return r.site; }).join('\n'));
        $('netAForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    });
    Array.prototype.forEach.call(box.querySelectorAll('[data-art-act]'), function (x) {
      x.addEventListener('click', function () {
        var act = x.getAttribute('data-art-act'), ref = x.getAttribute('data-ref'), cid = S.cid;
        if (act === 'delete' && !window.confirm('Delete this article (move to trash) on every site where it was sent?')) return;
        if (act === 'unpublish' && !window.confirm('Take this article back to draft on every site where it was sent?')) return;
        call('/network/customers/' + cid + '/articles/' + encodeURIComponent(ref) + '/' + act, { method: 'POST', body: {} })
          .then(function () { if (cid === S.cid) { stop(); return load(false); } })
          .catch(function (err) { var m = $('netAMsg'); if (m) m.innerHTML = '<div class="net-fix">' + esc(err.message) + '</div>'; });
      });
    });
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
    if (bad.length && S.open.ping === undefined) S.open.ping = true;
    var h = '<div class="muted" style="font-size:12px;margin:4px 0">Last health check: <span class="badge ok">' + ok + ' answering</span> ' + (bad.length ? '<span class="badge fail">' + bad.length + ' not answering</span> ' : '') +
      'plugin versions: ' + Object.keys(ver).map(function (v) { return esc(v) + ' × ' + ver[v]; }).join(', ') + ' · <a href="#" data-net-toggle="ping">' + (S.open.ping ? 'hide' : 'show sites') + '</a></div>';
    if (S.open.ping) h += siteTable(rows, 'ping');
    return h;
  }

  // Automatic retry of hosting-level failures (503, database down): which sites the Engine will try again by itself, and which hosting
  // accounts it is leaving alone for a while. Retrying those by hand is not needed (and the "failed" option skips them).
  function hhmm(d) { try { return new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function retryBadge(r, c) {
    var max = (c && c.autoRetry && c.autoRetry.max) || 4;
    if (r.status === 'error' && r.nextRetryAt) return ' <span class="badge">automatic retry ' + esc(hhmm(r.nextRetryAt)) + ' (try ' + ((r.retries || 0) + 1) + ' of ' + max + ')</span>';
    if (r.status !== 'error' && r.retries > 0) return ' <span class="badge ok">recovered by automatic retry</span>';
    if (r.status === 'error' && r.retries >= max) return ' <span class="badge fail">gave up after ' + r.retries + ' automatic retries - retry by hand</span>';
    return '';
  }
  function autoHtml(st) {
    var c = st.config || {}, rows = S.only ? [].concat((st.results || {})[S.only] || []) : [].concat(st.ping || [], st.results ? [].concat(st.results.account || [], st.results.author || [], st.results.keys || []) : []);
    var pend = rows.filter(function (r) { return r.status === 'error' && r.nextRetryAt; });
    var rec = rows.filter(function (r) { return r.status !== 'error' && r.retries > 0; }).length;
    var h = '';
    if (c.autoRetry && !c.autoRetry.on) h += '<div class="muted" style="font-size:12px;margin:4px 0">Automatic retry is switched off on the server (NETWORK_AUTO_RETRY=off).</div>';
    if (pend.length) h += '<div class="muted" style="font-size:12px;margin:4px 0"><span class="badge">automatic retry</span> ' + pend.length + ' site(s) failed because of their hosting (503 / database). The Engine tries them again by itself, next at ' + esc(hhmm(Math.min.apply(null, pend.map(function (r) { return +new Date(r.nextRetryAt); })))) + ' - no manual retry needed.' + (rec ? ' ' + rec + ' already recovered.' : '') + '</div>';
    else if (rec) h += '<div class="muted" style="font-size:12px;margin:4px 0"><span class="badge ok">' + rec + ' site(s) recovered by automatic retry</span></div>';
    if ((c.paused || []).length) h += '<div class="muted" style="font-size:12px;margin:4px 0">Hosting accounts left alone for a while (they answered with errors): ' + c.paused.map(function (p) { return esc(p.host) + ' until ' + esc(hhmm(p.until)); }).join(', ') + '.</div>';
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
      h += '<tr><td>' + esc(r.site.replace(/^https?:\/\//, '')) + '</td><td><span class="badge ' + (r.status === 'error' ? 'fail' : 'ok') + '">' + esc(r.status) + '</span></td><td>' + (r.http || '—') + '</td><td class="msg">' + esc(msg) + extra + retryBadge(r, S.state && S.state.config) + '</td></tr>';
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
    if (o.scope === 'missing') return 'the sites that have no result yet';
    if (o.scope === 'failed') return 'the sites that failed or have no result';
    return c.guestLayer ? 'all ' + c.sites + ' predefined Guest Post sites of this plan' : 'all ' + c.sites + ' network sites';
  }

  function run(kind) {
    var o = opts(), cid = S.cid;
    var label = { account: 'create the login account', author: 'create the Verified Author', profile: 'create the Business Profile link', 'profile-remove': 'take the unverified business link offline', keys: 'create publishing keys' }[kind];
    if (o.scope !== 'custom' && !window.confirm('Send "' + label + '" for ' + (S.state.loginEmail || 'this customer') + ' to ' + scopeText(o) + '?')) return;
    var slot = kind === 'profile-remove' ? 'profile' : kind;
    S.busy[slot] = true; S.msg[slot] = '';
    S.watch = null;
    draw();
    call('/network/customers/' + cid + '/run', { method: 'POST', body: { kind: kind, scope: o.scope, sites: o.sites, options: o.options } })
      .then(function (res) {
        S.busy[slot] = false;
        // A run over many sites is finished by the Engine itself even if the hosting restarts it part-way; the page keeps watching its progress.
        if (o.scope !== 'custom' && (kind === 'account' || kind === 'author' || kind === 'profile') && res && res.sites > 1) {
          S.watch = { slot: slot, since: new Date(Date.now() - 30000).toISOString(), target: res.sites, auto: o.scope === 'all' || o.scope === 'missing', until: Date.now() + 3 * 3600 * 1000 };
        }
        if (cid === S.cid) { stop(); return load(false); }
      })
      .catch(function (err) { S.busy[slot] = false; S.watch = null; S.msg[slot] = esc(err.message); if (cid === S.cid) draw(); });
  }

  // While a run over all sites is in progress the page keeps refreshing, and stops watching once every site has answered.
  function watchProgress() {
    var w = S.watch, st = S.state;
    if (!w || !st) return;
    var rows = st.results[w.slot] || [];
    var answered = rows.filter(function (r) { return r.updatedAt && r.updatedAt >= w.since; }).length;
    w.answered = answered;
    if (answered >= w.target || Date.now() > w.until) S.watch = null;
  }

  function ping() {
    var o = opts(), cid = S.cid;
    call('/network/ping', { method: 'POST', body: { scope: o.scope, sites: o.sites } })
      .then(function () { if (cid === S.cid) { stop(); return load(false); } })
      .catch(function (err) { var b = $('netConfig'); if (b) b.insertAdjacentHTML('beforeend', '<div class="net-warn bad">' + esc(err.message) + '</div>'); });
  }

  function downloadKeys() {
    var cid = S.cid;
    if (!window.confirm('Download the publishing keys of this customer? Keep the file private: each key can post articles on its site.')) return;
    call('/network/customers/' + cid + '/keys').then(function (keys) {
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
    call('/network/customers/' + cid + '/publish-test', { method: 'POST', body: { site: site, title: 'Openink Engine test draft' } })
      .then(function (r) { if (m) m.textContent = (r.ok ? 'Saved as a draft (' + r.http + '). ' : 'Failed (' + r.http + '): ') + (r.message || '') + (r.url ? ' ' + r.url : ''); })
      .catch(function (err) { if (m) m.textContent = 'Failed: ' + err.message; });
  }

  return { render: render, stop: stop };
})();
