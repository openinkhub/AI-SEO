// Admin > "Publish on openinkhub.io": write an article, guest post or business profile and put it on the company website.
// The Engine sends it to the website's repository; the website tests and publishes itself a few minutes later. WebsitePublish.render(boxEl, api)
var WebsitePublish = (function () {
  var S = {}, timer = null, DARK = ' style="color:#6b4300"'; // the usual amber is too pale to read on its background
  var KIND = { 'article': 'Article', 'guest-post': 'Guest post', 'business-profile': 'Business profile' };
  var STATE = { draft: ['pending', 'Draft'], sent: ['pending', 'Being published'], live: ['ok', 'Live'] };
  function esc(s) { return (s == null ? '' : String(s)).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function $(id) { return document.getElementById(id); }
  function pack(o) { var b = new TextEncoder().encode(JSON.stringify(o)), s = ''; for (var i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return { data: btoa(s) }; }
  function say(t, bad) { var m = $('wpMsg'); if (m) { m.textContent = t; m.style.color = bad ? 'var(--fail)' : ''; } }
  function post(path, body) { return S.api('/website-posts' + path, { method: 'POST', body: body || {} }); }
  function badge(x) { var s = STATE[x.status]; return '<span class="badge ' + s[0] + '"' + (s[0] === 'pending' ? DARK : '') + '>' + s[1] + '</span>' + (x.changed ? ' <span class="badge pending"' + DARK + '>Changes not published</span>' : ''); }

  function render(box, api) { clearInterval(timer); S = { api: api, box: box }; showList(); }

  function showList(note) {
    clearInterval(timer); S.item = null;
    S.box.innerHTML = '<section class="card"><p class="muted">Loading…</p></section>';
    S.api('/website-posts').then(function (r) {
      S.meta = r;
      S.box.innerHTML = (r.ready ? '' : '<section class="card" role="alert"><h2>The website is not connected yet</h2><p class="lead">You can write and save drafts now. To publish, an administrator saves a GitHub access token once in <a href="#global-settings">Global API Settings</a>, under “openinkhub.io website (GitHub)”.</p></section>') +
        '<section class="card"><h2>New page</h2><p class="lead">Choose what you want to publish on openinkhub.io.</p><div class="row-actions">' +
        Object.keys(KIND).map(function (k) { return '<button type="button" class="primary" data-new="' + k + '">New ' + KIND[k].toLowerCase() + '</button>'; }).join('') + '</div></section>' +
        '<section class="card"><h2>Your pages</h2><p class="muted" id="wpMsg" role="status">' + esc(note || '') + '</p><div style="overflow-x:auto" tabindex="0" role="region" aria-label="Your pages">' + (r.items.length ? '<table><thead><tr><th>Title</th><th>Type</th><th>Status</th><th>Address</th><th>Action</th></tr></thead><tbody>' +
          r.items.map(function (x) {
            return '<tr><td>' + esc(x.title) + '</td><td>' + KIND[x.kind] + '</td><td>' + badge(x) + '</td><td>' + (x.status === 'live' ? '<a href="' + esc(x.address) + '" target="_blank" rel="noopener">' + esc(x.address) + '</a>' : esc(x.address)) + '</td>' +
              '<td><button type="button" data-open="' + esc(x.id) + '" aria-label="Open ' + esc(x.title) + '">Open</button></td></tr>';
          }).join('') + '</tbody></table>' : '<p class="muted">Nothing yet.</p>') + '</div></section>';
      each('[data-new]', function (b) { b.addEventListener('click', function () { edit({ kind: b.getAttribute('data-new'), status: 'draft', fields: { paid: true }, problems: [] }); }); });
      each('[data-open]', function (b) { b.addEventListener('click', function () { b.disabled = true; S.api('/website-posts/' + b.getAttribute('data-open')).then(edit).catch(function (e) { b.disabled = false; say(e.message, true); }); }); });
    }).catch(function (e) { S.box.innerHTML = '<section class="card"><p class="muted">Failed to load: ' + esc(e.message) + '</p></section>'; });
  }
  function each(sel, fn) { [].forEach.call(S.box.querySelectorAll(sel), fn); }

  function field(name, label, max, hint, wide, area) {
    var v = S.item.fields[name] || '', a = ' data-f="' + name + '" maxlength="' + max + '"';
    return '<label class="profile-field' + (wide ? ' wide' : '') + '"><span>' + label + (hint ? ' <small>(' + hint + ')</small>' : '') + '</span>' + (area ? '<textarea rows="' + area + '"' + a + '>' + esc(v) + '</textarea>' : '<input type="text"' + a + ' value="' + esc(v) + '">') + '</label>';
  }
  function choose(name, label, opts) {
    return '<label class="profile-field"><span>' + label + '</span><select class="tax-select" data-f="' + name + '"><option value="">Choose…</option>' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (S.item.fields[name] === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></label>';
  }
  function tick(name, label) { return '<p style="margin:8px 0"><label><input type="checkbox" data-t="' + name + '"' + (S.item.fields[name] ? ' checked' : '') + '> ' + label + '</label></p>'; }

  function edit(item) {
    clearInterval(timer); S.item = item; S.image = undefined; S.dirty = false;
    var k = item.kind, guest = k === 'guest-post', biz = k === 'business-profile', locked = !!item.firstSent, topics = Object.keys(S.meta.topics).map(function (t) { return [t, S.meta.topics[t]]; });
    var tools = [['h2', 'Heading'], ['h3', 'Small heading'], ['p', 'Normal text'], ['bold', 'Bold'], ['ul', 'List'], ['ol', 'Numbered list'], ['link', 'Link'], ['unlink', 'Remove link']];
    S.box.innerHTML = '<style>#wpForm input[type=checkbox]{width:auto;display:inline-block;margin:0 6px 0 2px;vertical-align:middle}#wpText{min-height:340px;max-height:640px;overflow:auto;border:1px solid var(--border);border-radius:8px;padding:12px 16px;background:#fff;line-height:1.6}#wpText:focus{outline:2px solid var(--accent-dark)}#wpText h2{font-size:20px}#wpText h3{font-size:17px}#wpText img{display:none}@media(max-width:700px){#wpForm .profile-grid{grid-template-columns:1fr}}</style>' +
      '<section class="card"><p style="margin:0 0 10px"><button type="button" id="wpBack">← All pages</button></p><h2>' + KIND[k] + ' <span id="wpState">' + badge(item) + '</span></h2><p class="lead" id="wpWhere"></p>' +
      '<form id="wpForm" autocomplete="off"><div class="profile-grid">' +
      field('title', 'Title', 110, '20 to 65 letters', true) +
      '<label class="profile-field wide"><span>Page address ' + (locked ? '<small>(cannot change after publishing)</small>' : '<small>(leave blank to make it from the title)</small>') + '</span><input type="text" id="wpSlug" maxlength="80" value="' + esc(item.slug || '') + '"' + (locked ? ' disabled' : '') + '></label>' +
      field('description', 'Short description for Google', 160, '70 to 155 letters', true, 2) +
      field('keyphrase', 'Main search phrase', 80) +
      (biz ? '' : choose('topic', 'Topic', topics)) +
      (k === 'article' ? choose('author', 'Written by', S.meta.authors.map(function (a) { return [a, a]; })) : '') +
      (guest ? field('writerName', 'Guest writer', 60) + field('writerSite', 'Writer’s company or website name', 60, 'optional') + field('writerUrl', 'Writer’s website', 300, 'optional, https://…') + field('writerBio', 'About the writer', 400, 'optional', true, 2) : '') +
      (biz ? field('bizName', 'Business name', 90) + field('activity', 'What the business does', 80, 'for example Bakery') + field('address', 'Street address', 200, 'optional') + field('city', 'City', 50) + field('state', 'State', 50, 'optional') + field('phone', 'Phone', 24) + field('email', 'Email', 120, 'shown to everyone') + field('website', 'Website', 300, 'https://…') + field('hours', 'Opening hours', 120, 'optional') + field('services', 'Services or products', 1500, 'one on each line', true, 4) : '') +
      '</div>' +
      '<p style="margin:16px 0 6px"><strong id="wpTextLabel">' + (biz ? 'About the business' : 'Text') + '</strong> <span class="muted">' + (biz ? 'At least 120 words.' : 'At least 800 words and 3 headings.') + ' You can paste from Word or Google Docs. <span id="wpCount"></span></span></p>' +
      '<div class="row-actions" role="toolbar" aria-label="Text tools" style="margin-bottom:6px">' + tools.map(function (t) { return '<button type="button" data-tool="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>' +
      '<div id="wpText" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="wpTextLabel"></div>' +
      '<div class="profile-grid" style="margin-top:14px"><label class="profile-field"><span>' + (biz ? 'Logo or photo' : 'Photo') + ' <small>(optional' + (biz ? '' : '; the cover picture is made for you') + ')</small></span><input type="file" id="wpFile" accept="image/png,image/jpeg,image/webp"></label>' + field('imageAlt', 'What the picture shows', 140) + '</div><div id="wpPic"></div>' +
      (guest ? tick('paid', 'The writer or a business paid for this post. It is then labelled “Sponsored”, and its links are marked as sponsored, as Google asks.') + tick('agreed', 'The writer agreed to this text and name being published on openinkhub.io.') : '') +
      (biz ? tick('paid', 'This is a paid listing. The page says so, and its links are marked as sponsored, as Google asks.') + tick('agreed', 'The owner agreed to these details being public on openinkhub.io.') : '') +
      tick('reviewed', esc(S.meta.reviewer) + ' has read this text. The page then says “Reviewed by ' + esc(S.meta.reviewer) + '”.') +
      '<div id="wpProblems"></div><div class="row-actions" style="margin-top:12px"><button type="submit">Save draft</button><button type="button" class="primary" id="wpGo">' + (locked && item.status !== 'draft' ? 'Publish changes' : 'Publish on the website') + '</button>' +
      (item.status !== 'draft' ? '<button type="button" class="btn-danger" id="wpDown">Take off the website</button>' : item.id ? '<button type="button" class="btn-danger" id="wpDel">Delete draft</button>' : '') + '</div><p class="muted" id="wpMsg" role="status"></p></form></section>';
    $('wpText').innerHTML = item.fields.html || ''; // already cleaned by the server
    where(); count(); pic(item.image ? 'data:image/webp;base64,' + item.image : ''); problems(item.problems);
    $('wpBack').addEventListener('click', function () { if (!S.dirty || window.confirm('Leave without saving your changes?')) showList(); });
    $('wpForm').addEventListener('input', function () { S.dirty = true; }); $('wpText').addEventListener('input', count);
    $('wpText').addEventListener('paste', paste);
    $('wpForm').addEventListener('submit', function (e) { e.preventDefault(); save().then(function () { say('Saved.'); }).catch(fail); });
    $('wpGo').addEventListener('click', go); $('wpFile').addEventListener('change', readPicture);
    if ($('wpDown')) $('wpDown').addEventListener('click', function () { act(window.confirm('Take this page off the website? Visitors and Google will then get “page not found”. The text stays here as a draft.'), '/take-down', 'Taken off. The page disappears from the website in a few minutes.'); });
    if ($('wpDel')) $('wpDel').addEventListener('click', function () { if (!window.confirm('Delete this draft for good?')) return; S.api('/website-posts/' + S.item.id, { method: 'DELETE' }).then(function () { showList('Draft deleted.'); }).catch(fail); });
    each('[data-tool]', function (b) { b.addEventListener('mousedown', function (e) { e.preventDefault(); }); b.addEventListener('click', function () { tool(b.getAttribute('data-tool')); }); });
    if (item.status === 'sent') watch();
  }

  function where() {
    var x = S.item, w = $('wpWhere'); if (!w) return;
    w.innerHTML = !x.address ? 'Not saved yet.' : x.status === 'live' ? 'Live at <a href="' + esc(x.address) + '" target="_blank" rel="noopener">' + esc(x.address) + '</a>' : 'Address: ' + esc(x.address);
    $('wpState').innerHTML = badge(x);
  }
  function count() { var t = $('wpText').innerText.trim(); $('wpCount').textContent = (t ? t.split(/\s+/).length : 0) + ' words now.'; }
  function problems(list) { $('wpProblems').innerHTML = list && list.length ? '<div style="border:1px solid var(--border);border-radius:8px;padding:10px 14px;margin-top:10px"><strong>Before you can publish:</strong><ul style="margin:6px 0 0;padding-left:20px">' + list.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul></div>' : ''; }
  function pic(src) {
    $('wpPic').innerHTML = src ? '<p><img src="' + esc(src) + '" alt="Your picture" style="max-width:220px;max-height:160px;border:1px solid var(--border);border-radius:8px;display:block;margin:8px 0"><button type="button" id="wpNoPic">Remove picture</button></p>' : '';
    if (src) $('wpNoPic').addEventListener('click', function () { S.image = null; S.dirty = true; $('wpFile').value = ''; pic(''); });
  }

  function tool(t) {
    var box = $('wpText'); box.focus();
    if (t === 'bold') document.execCommand('bold'); else if (t === 'ul') document.execCommand('insertUnorderedList'); else if (t === 'ol') document.execCommand('insertOrderedList');
    else if (t === 'unlink') document.execCommand('unlink');
    else if (t === 'link') { if (String(window.getSelection()).trim() === '') return say('Select the words for the link first.', true); var u = window.prompt('Address of the link (https://…)', 'https://'); if (u && /^(https?:\/\/.+|\/[^/].*)/i.test(u.trim())) document.execCommand('createLink', false, u.trim()); }
    else document.execCommand('formatBlock', false, '<' + t + '>');
    S.dirty = true; count();
  }
  // Keep headings, lists, links and bold from Word or Google Docs; drop their colours, fonts and pictures.
  function paste(e) {
    var d = e.clipboardData; if (!d) return; e.preventDefault();
    var html = d.getData('text/html'), text = d.getData('text/plain');
    if (!html) html = text.split(/\n\s*\n/).map(function (p) { return '<p>' + esc(p.trim()).replace(/\n/g, '<br>') + '</p>'; }).join('');
    var keep = { H1: 'h2', H2: 'h2', H3: 'h3', H4: 'h3', H5: 'h3', H6: 'h3', P: 'p', UL: 'ul', OL: 'ol', LI: 'li', STRONG: 'strong', B: 'strong', EM: 'em', I: 'em', A: 'a', BLOCKQUOTE: 'blockquote', TABLE: 'table', THEAD: 'thead', TBODY: 'tbody', TR: 'tr', TH: 'th', TD: 'td', BR: 'br' };
    function walk(n) {
      if (n.nodeType === 3) return esc(n.nodeValue);
      if (n.nodeType !== 1 || /^(SCRIPT|STYLE|HEAD|META|TITLE|LINK|IFRAME|OBJECT|SVG)$/i.test(n.nodeName)) return '';
      var inside = [].map.call(n.childNodes, walk).join(''), t = keep[n.nodeName];
      if (n.nodeName === 'B' && /font-weight:\s*normal/i.test(n.getAttribute('style') || '')) t = null; // Google Docs wraps everything in such a <b>
      if (t === 'br') return '<br>'; if (!t || (!inside.trim() && t !== 'td' && t !== 'th')) return inside;
      if (t === 'a') { var h = n.getAttribute('href') || ''; return /^https?:\/\//i.test(h) ? '<a href="' + esc(h) + '">' + inside + '</a>' : inside; }
      return '<' + t + '>' + inside + '</' + t + '>';
    }
    document.execCommand('insertHTML', false, walk(new DOMParser().parseFromString(html, 'text/html').body)); S.dirty = true; count();
  }

  // The browser makes a small WebP copy, at most 1200 pixels wide. Hidden photo data (place, camera) is lost on the way.
  function readPicture() {
    var f = $('wpFile').files[0]; if (!f) return;
    var img = new Image(), url = URL.createObjectURL(f);
    img.onerror = function () { URL.revokeObjectURL(url); say('The picture could not be read.', true); };
    img.onload = function () {
      var r = Math.min(1, 1200 / img.width), c = document.createElement('canvas'); c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      var d = c.toDataURL('image/webp', 0.82); if (d.indexOf('data:image/webp') !== 0) return say('This browser cannot prepare pictures. Use Chrome or Edge.', true);
      S.image = d.split(',')[1]; S.dirty = true; pic(d);
    };
    img.src = url;
  }

  function save() {
    var f = {}; each('[data-f]', function (x) { f[x.getAttribute('data-f')] = x.value; }); each('[data-t]', function (x) { f[x.getAttribute('data-t')] = x.checked; }); f.html = $('wpText').innerHTML;
    var b = { id: S.item.id, kind: S.item.kind, slug: $('wpSlug').value, fields: f }; if (S.image !== undefined) b.image = S.image;
    say('Saving…');
    return post('', pack(b)).then(function (r) { var isNew = !S.item.id; S.item = r; S.dirty = false; S.image = undefined; if (isNew) { edit(r); } else { $('wpSlug').value = r.slug; where(); problems(r.problems); } return r; });
  }
  function fail(e) { say(e.message, true); each('button', function (b) { b.disabled = false; }); }
  function go() {
    save().then(function (r) {
      if (r.problems.length) { say('Saved, but not published. See the list above.', true); return; }
      return act(window.confirm('Publish “' + r.title + '” on openinkhub.io? Everyone can read it there.'), '/publish', 'Sent. The website checks it first; this takes about 2 to 5 minutes. You can leave this page.');
    }).catch(fail);
  }
  function act(ok, path, done) {
    if (!ok) { say('Saved as a draft. Nothing was published.'); return; }
    each('button', function (b) { b.disabled = true; }); say('Sending…');
    return post('/' + S.item.id + path).then(function (r) { edit(r); say(done); }).catch(fail);
  }
  function watch() {
    var id = S.item.id, n = 0;
    timer = setInterval(function () {
      if (!$('wpForm') || !S.item || S.item.id !== id) return clearInterval(timer);
      S.api('/website-posts/' + id + '/live').then(function (r) {
        if (!$('wpForm') || !S.item || S.item.id !== id) return;
        if (r.status === 'live') { clearInterval(timer); S.item.status = 'live'; where(); say('Your page is live.'); }
        else if (++n >= 40) { clearInterval(timer); say('Not live after 10 minutes. The website may have refused it. Take it off the website, or ask your developer to check the last deployment in Cloudflare.', true); }
      }).catch(function () { n++; });
    }, 15000);
  }
  return { render: render };
})();
