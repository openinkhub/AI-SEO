exec(open('/home/claude/tpl/helpers.py').read())

PUNCT = [',', '.', '?', '!', ':', ';', '(', ')', '-', '"', "'", '/', '&']
def clean(expr):
    # the text in lower case with punctuation turned into spaces, padded, so whole words can be searched like the Engine does
    e = f'LOWER({expr})'
    for ch in PUNCT: e = f'SUBSTITUTE({e},"{ch.replace(chr(34), chr(34) * 2)}"," ")'
    return f'" "&{e}&" "'
def anyword(words, expr):
    arr = '{' + ','.join('"' + w + '"' for w in words) + '}'
    return f'SUMPRODUCT(--ISNUMBER(SEARCH({arr},{expr})))>0'
INTENT_LOCAL = [' near me ', ' nearby ', ' open now ']
INTENT_TRANS = [' buy ', ' book ', ' booking ', ' hire ', ' order ', ' appointment ', ' quote ', ' get a ', ' call ', ' contact ', ' enquire ', ' enquiry ']
INTENT_COMM = [' best ', ' top ', ' vs ', ' versus ', ' compare ', ' comparison ', ' review ', ' reviews ', ' price ', ' prices ', ' pricing ', ' cost ', ' costs ', ' cheap ', ' affordable ',
               ' package ', ' packages ', ' service ', ' services ', ' company ', ' companies ', ' agency ', ' agencies ', ' alternative ', ' alternatives ',
               ' hospital ', ' doctor ', ' clinic ', ' surgeon ', ' specialist ']
CTA_WORDS = [' book ', ' call ', ' contact ', ' visit ', ' schedule ', ' consult ', ' enquire ', ' inquire ', ' appointment ', ' learn ', ' find out ', ' reach out ', ' check ', ' explore ', ' start ',
             ' discover ', ' read ', ' know ', ' understand ', ' see ', ' meet ', ' get in touch ']
GENERIC_ANCHORS = '{"click here","here","read more","learn more","link","this link","this page","website","more","this"}'
AUTH_PARTS = ['.gov', '.edu', '.org', '.ac.', '.nic.in', 'who.int', 'wikipedia.org', 'nhs.uk', 'mayoclinic', 'clevelandclinic', 'medlineplus', 'iso.org']
NCH = 29   # number of pre-publishing checks on the tracker

def build(N):
    P = PLANS[N]['pages']; LAY = PLANS[N]['layer']; PFX = f'gp{N}'
    PER = N // P                       # blogs per primary keyword
    wb = Workbook()
    # --- row geometry ---------------------------------------------------------------
    PK0 = 5; PKL = 4 + P                         # 01 Keywords: primary rows
    SKH = 7 + P; SK0 = 8 + P; SKL = 7 + P + N    # secondary header / first / last row
    PG0 = 4; PGL = 3 + P                         # 02 Website Pages rows
    MH = 6 + P; MR0 = 7 + P; MRL = 6 + P + N     # 03 Blog Master header / first / last row (summary table sits above)
    R0 = 4; RL = 3 + N                           # other one-row-per-blog sheets
    mrow = lambda i: MR0 + i - 1                 # Master row of blog i (1-based)
    K, PGS, M, LP = "'01 Keywords'", "'02 Website Pages'", "'03 Blog Master'", "'04 Link Plan'"
    TK = "'07 Tracker & Checks'"

    # ---------------- Lists ----------------
    ls = wb.active; ls.title = 'Lists'
    lists = {
        'A': ('Search intent', ['Transactional', 'Informational', 'Commercial', 'Navigational']),
        'B': ('Difficulty', ['Low', 'Low-Medium', 'Medium', 'High']),
        'C': ('Page type', ['Homepage', 'Pillar', 'Product', 'Service', 'Hub', 'Landing']),
        'D': ('Anchor type', ['Exact match', 'Partial match', 'Branded', 'Generic', 'Naked URL']),
        'E': ('Link type', ['DoFollow', 'NoFollow']),
        'F': ('Placement', ['First 100 words', 'Body', 'Conclusion', 'FAQ']),
        'G': ('Status', ['Pending', 'Outline', 'Draft', 'SEO review', 'Ready to upload', 'Uploaded', 'Published']),
        'H': ('Priority', ['Highest', 'High', 'Medium', 'Low']),
        'I': ('Yes / No', ['Yes', 'No']),
        'K': ('Article form', ['Review / best-of', 'Comparison', 'Pillar guide', 'Local guide', 'FAQ round-up', 'Explainer', 'How-to guide']),
        'J': ('Category (suggestions)', ['Pillar', 'Product / Model', 'Comparison', 'Location', 'Destination Guide', 'How-to Guide', 'Pricing / Cost', 'Safety', 'Community', 'FAQ']),
    }
    for col, (h, vals) in lists.items():
        ls[f'{col}1'] = h; ls[f'{col}1'].font = f_head; ls[f'{col}1'].fill = fill_head; ls.column_dimensions[col].width = 24
        for i, v in enumerate(vals, 2): ls[f'{col}{i}'] = v; ls[f'{col}{i}'].font = f_base
    ref = lambda col: f"=Lists!${col}$2:${col}${1 + len(lists[col][1])}"
    pgl = '"' + ','.join(str(i) for i in range(1, P + 1)) + '"'
    PLAN_LINE = f'Guest Post {N} (Layer {LAY}):  {N} blogs  |  {P} seed keyword + target URL pairs (repeats allowed)  |  up to {N} secondary keywords  |  {PER} blogs per pair'

    # ---------------- Dashboard ----------------
    ds = wb.create_sheet('Dashboard', 0)
    title(ds, f'Guest Post {N} - Topical Authority Blog Cluster: Dashboard', 'Fill the yellow cells.')
    ds.column_dimensions['A'].width = 40; ds.column_dimensions['B'].width = 52; ds.column_dimensions['C'].width = 4; ds.column_dimensions['D'].width = 60
    ds['A3'] = PLAN_LINE; ds['A3'].font = Font(name=F, size=10, bold=True, color='FFFFFF'); ds['A3'].fill = PatternFill('solid', start_color=BRASS)
    ds.merge_cells('A3:D3')
    rows = [('Customer / company name', None, 'in'), ('Customer website URL', None, 'in'), ('Plan', f'Guest Post {N} (Layer {LAY})', 'auto'),
            ('Month index (0 for M0, 1 for M1 ...)', 0, 'in'), ('Target location', None, 'in'), ('Target audience', None, 'in'), ('Project goal', None, 'in')]
    for i, (k, v, kind) in enumerate(rows):
        r = 4 + i
        a = ds.cell(r, 1, k); a.font = f_bold; a.border = box; a.fill = fill_band; a.alignment = wrap
        cell(ds, r, 2, v, kind)
    ds['B7'].number_format = '0'
    a = cell(ds, 11, 1, 'Customer website host (auto)', 'auto'); a.font = f_bold
    h = 'SUBSTITUTE(SUBSTITUTE(SUBSTITUTE(LOWER(TRIM(B5)),"https://",""),"http://",""),"www.","")'
    cell(ds, 11, 2, f'=IF(B5="","",IFERROR(LEFT({h},FIND("/",{h})-1),{h}))', 'auto')
    ds['D4'] = 'Every Target Web URL must be on this website host. The Engine checks that each published post links to it.'; ds['D4'].font = f_note; ds['D4'].alignment = wrap
    ds['A13'] = 'Progress'; ds['A13'].font = f_bold
    stats = [
        ('Blogs planned (one per guest-post site)', N, N),
        ('Seed (primary) keywords required', P, P),
        ('Seed (primary) keywords entered', f"=COUNTA({K}!$B${PK0}:$B${PKL})", None),
        ('Target URLs required', P, P),
        ('Target URLs entered', f"=COUNTA({PGS}!$D${PG0}:$D${PGL})", None),
        ('Secondary keywords entered (up to ' + str(N) + ')', f"=COUNTA({K}!$B${SK0}:$B${SKL})", None),
        ('Blogs with a title', f"=COUNTA({M}!$E${MR0}:$E${MRL})", None),
        (f'Blogs ready to upload (all {NCH} checks passed)', f'=COUNTIF({TK}!${L(10 + NCH)}${R0}:${L(10 + NCH)}${RL},"Ready")', None),
        ('Blogs uploaded', f'=COUNTIF({TK}!$E${R0}:$E${RL},"Uploaded")', None),
        ('Blogs published', f'=COUNTIF({TK}!$E${R0}:$E${RL},"Published")', None),
        ('Estimated total words', f"=SUM({M}!$Q${MR0}:$Q${MRL})", None),
    ]
    for i, (k, v, _) in enumerate(stats):
        r = 14 + i
        a = ds.cell(r, 1, k); a.font = f_base; a.border = box; a.alignment = wrap
        cell(ds, r, 2, v, 'auto', fmt='#,##0', align=Alignment(horizontal='left', vertical='top'))
    ds.freeze_panes = 'A4'

    # ---------------- 01 Keywords ----------------
    ks = wb.create_sheet('01 Keywords')
    title(ks, f'Keywords - {P} seed (primary) + up to {N} secondary', f'Seed (primary) keywords come from onboarding: exactly {P}, keyword #n goes with target URL #n. The same keyword may repeat. Secondary keywords support them: up to {N}, one per blog.')
    ks['A3'] = PLAN_LINE; ks['A3'].font = Font(name=F, size=10, bold=True, color='FFFFFF'); ks['A3'].fill = PatternFill('solid', start_color=BRASS); ks.merge_cells('A3:K3')
    widths = [6, 42, 18, 50, 16, 16, 14, 14, 14, 16, 4]
    for i, w in enumerate(widths, 1): ks.column_dimensions[L(i)].width = w
    heads = ['#', 'SEED (PRIMARY) KEYWORD', 'Target Page # (= #)', 'Target Web URL (auto)', 'Search Intent', 'Monthly Volume (est.)', 'Difficulty (est.)', 'Blogs assigned (auto)', 'Blogs expected', 'Status (auto)']
    for i, hd in enumerate(heads, 1):
        c = ks.cell(4, i, hd); c.font = f_head; c.alignment = center; c.border = box; c.fill = fill_auto_head if i in (3, 4, 8, 9, 10) else fill_head
    ks.row_dimensions[4].height = 36
    for i in range(1, P + 1):
        r = PK0 + i - 1
        cell(ks, r, 1, i, 'auto', align=center); cell(ks, r, 2); cell(ks, r, 3, i, 'auto', align=center)
        cell(ks, r, 4, f"=IF(INDEX({PGS}!$D${PG0}:$D${PGL},A{r})=\"\",\"\",INDEX({PGS}!$D${PG0}:$D${PGL},A{r}))", 'auto')
        cell(ks, r, 5); cell(ks, r, 6); cell(ks, r, 7)
        cell(ks, r, 8, f'=COUNTIF({M}!$I${MR0}:$I${MRL},A{r})', 'auto', align=center)
        cell(ks, r, 9, PER, 'auto', align=center)
        cell(ks, r, 10, f'=IF(B{r}="","",IF(H{r}=I{r},"OK",IF(H{r}<I{r},"Needs "&(I{r}-H{r})&" more","Over by "&(H{r}-I{r}))))', 'auto', align=center)
    ks.cell(SKH - 1, 1, f'SECONDARY KEYWORDS (up to {N}, one per blog)').font = f_bold
    heads2 = ['#', 'SECONDARY KEYWORD', 'Supports Primary #', 'Related seed keyword (auto)', 'Search Intent', 'Monthly Volume (est.)', 'Difficulty (est.)', 'Used in blogs (auto)', 'Coverage (auto)']
    for i, hd in enumerate(heads2, 1):
        c = ks.cell(SKH, i, hd); c.font = f_head; c.alignment = center; c.border = box; c.fill = fill_auto_head if i in (4, 8, 9) else fill_head
    ks.row_dimensions[SKH].height = 36
    for i in range(1, N + 1):
        r = SK0 + i - 1
        cell(ks, r, 1, i, 'auto', align=center); cell(ks, r, 2); cell(ks, r, 3, align=center)
        cell(ks, r, 4, f'=IF(OR(B{r}="",C{r}=""),"",IFERROR(INDEX($B${PK0}:$B${PKL},C{r}),""))', 'auto')
        cell(ks, r, 5); cell(ks, r, 6); cell(ks, r, 7)
        cell(ks, r, 8, f"=IF(B{r}=\"\",\"\",COUNTIF('08 Keyword Coverage'!$C{3 + i}:${L(2 + N)}{3 + i},\"✔\"))", 'auto', align=center)
        cell(ks, r, 9, f'=IF(B{r}="","",IF(H{r}=0,"Not used yet","Used"))', 'auto', align=center)
    dv_list(ks, f'E{PK0}:E{PKL}', ref('A')); dv_list(ks, f'G{PK0}:G{PKL}', ref('B'))
    dv_list(ks, f'E{SK0}:E{SKL}', ref('A')); dv_list(ks, f'F{SK0}:F{SKL}', ref('B'), strict=False) if False else None
    dv_list(ks, f'G{SK0}:G{SKL}', ref('B')); dv_list(ks, f'C{SK0}:C{SKL}', pgl)
    ks.conditional_formatting.add(f'J{PK0}:J{PKL}', FormulaRule(formula=[f'LEFT(J{PK0},2)="OK"'], fill=PatternFill('solid', start_color='CFEBD6')))
    ks.conditional_formatting.add(f'J{PK0}:J{PKL}', FormulaRule(formula=[f'OR(LEFT(J{PK0},5)="Needs",LEFT(J{PK0},4)="Over")'], fill=PatternFill('solid', start_color='FDE9C9')))
    ks.conditional_formatting.add(f'I{SK0}:I{SKL}', CellIsRule(operator='equal', formula=['"Not used yet"'], fill=PatternFill('solid', start_color='FDE9C9')))
    ks.freeze_panes = 'C5'

    # ---------------- 02 Website Pages ----------------
    ps = wb.create_sheet('02 Website Pages')
    title(ps, f'Website Pages - {P} target URL{"s" if P > 1 else ""} (defined by onboarding)', f'Exactly {P} rows. Page # = Seed keyword # on the Keywords sheet. The same URL may repeat. URLs start with https:// and are on the customer website.')
    header(ps, 3, [('#', 6), ('Page Name', 36), ('Page Type', 14), ('Target Web URL (https://...)', 56), ('Seed (primary) keyword (auto)', 36), ('Preferred Anchor Text(s)', 44), ('Priority', 12), ('Blogs linking here (auto)', 14), ('Blogs expected', 12)], auto_cols=(5, 8, 9))
    for i in range(1, P + 1):
        r = PG0 + i - 1
        cell(ps, r, 1, i, 'auto', align=center)
        for c in (2, 3, 4): cell(ps, r, c)
        cell(ps, r, 5, f'=IF({K}!B{PK0 + i - 1}="","",{K}!B{PK0 + i - 1})', 'auto'); cell(ps, r, 6); cell(ps, r, 7)
        cell(ps, r, 8, f'=COUNTIF({M}!$I${MR0}:$I${MRL},A{r})', 'auto', align=center); cell(ps, r, 9, PER, 'auto', align=center)
    dv_list(ps, f'C{PG0}:C{PGL}', ref('C')); dv_list(ps, f'G{PG0}:G{PGL}', ref('H'))
    dv = DataValidation(type='custom', formula1=f'=LEFT(D{PG0},4)="http"', allow_blank=True, showErrorMessage=True, errorTitle='Target URL', error='Start the address with https://'); ps.add_data_validation(dv); dv.add(f'D{PG0}:D{PGL}')
    ps.freeze_panes = 'C4'

    # ---------------- 03 Blog Master ----------------
    ms = wb.create_sheet('03 Blog Master')
    title(ms, f'Blog Cluster Master - {N} blogs (one per guest-post site)', 'Publishing fields for every blog. SEO title 30-60, meta 120-160, article at least 600 words (Engine SEO check).')
    ms['A3'] = PLAN_LINE; ms['A3'].font = Font(name=F, size=10, bold=True, color='FFFFFF'); ms['A3'].fill = PatternFill('solid', start_color=BRASS); ms.merge_cells('A3:H3')
    for i, hd in enumerate(['#', 'Seed (primary) keyword', 'Blogs assigned (auto)', 'Blogs expected', 'Target Web URL (auto)'], 1):
        c = ms.cell(4, i, hd); c.font = f_head; c.alignment = center; c.border = box; c.fill = fill_auto_head
    for i in range(1, P + 1):
        r = 4 + i
        cell(ms, r, 1, i, 'auto', align=center)
        cell(ms, r, 2, f'=IF({K}!B{PK0 + i - 1}="","(enter in 01 Keywords)",{K}!B{PK0 + i - 1})', 'auto')
        cell(ms, r, 3, f'=COUNTIF($I${MR0}:$I${MRL},A{r})', 'auto', align=center); cell(ms, r, 4, PER, 'auto', align=center)
        cell(ms, r, 5, f'=IF({PGS}!D{PG0 + i - 1}="","(enter in 02 Website Pages)",{PGS}!D{PG0 + i - 1})', 'auto')
    heads = [('Blog #', 7), ('Guest-post site (fixed)', 30), ('Post Ref (auto)', 30), ('Blog Topic', 34), ('Blog Title (H1 / post title)', 52), ('SEO Title (30-60 chars)', 44), ('Meta Description (120-160 chars)', 56),
             ('URL Slug', 34), (f'Primary # (1-{P})', 10), ('Primary Keyword (auto)', 32), ('Target Web URL (auto)', 46), ('Secondary Keyword (from list)', 32), ('Additional keywords (optional)', 30), ('Category', 20), ('Featured Image URL (not used: the picture is in the Word file)', 20),
             ('Image Alt Text (10-125 chars, describe the picture)', 30), ('Word Count Target (min 600)', 12), ('AEO Direct Answer (30-80 words)', 52), ('Excerpt / Key Takeaway (50-300 chars)', 46), ('Priority', 11), ('Word file name (auto)', 40),
             ('Search intent (auto, from keyphrase + title)', 18), ('Article form (must fit the intent)', 22)]
    header(ms, MH, heads, auto_cols=(3, 10, 11, 21, 22))
    for i, site in enumerate(SITES[:N], 1):
        r = mrow(i)
        slug = re.sub(r'[^a-z0-9]+', '-', site.replace('https://', '').lower()).rstrip('-')
        cell(ms, r, 1, i, 'auto', align=center); cell(ms, r, 2, site, 'pre'); cell(ms, r, 3, f'="{PFX}-m"&Dashboard!$B$7&"-{slug}"', 'auto')
        for c in range(4, 9): cell(ms, r, c)
        cell(ms, r, 9, (i - 1) // PER + 1, align=center)
        cell(ms, r, 10, f'=IFERROR(IF(INDEX({K}!$B${PK0}:$B${PKL},I{r})="","",INDEX({K}!$B${PK0}:$B${PKL},I{r})),"")', 'auto')
        cell(ms, r, 11, f'=IFERROR(IF(INDEX({PGS}!$D${PG0}:$D${PGL},I{r})="","",INDEX({PGS}!$D${PG0}:$D${PGL},I{r})),"")', 'auto')
        for c in range(12, 21): cell(ms, r, c)
        cell(ms, r, 17, 1000, fmt='#,##0')
        cell(ms, r, 21, f'=IF(H{r}="","",TEXT(A{r},"00")&"-"&H{r}&".docx")', 'auto')
        kt = clean(f'J{r}&" "&E{r}')
        cell(ms, r, 22, f'=IF(J{r}="","",IF({anyword(INTENT_LOCAL, kt)},"Local",IF({anyword(INTENT_TRANS, kt)},"Transactional",IF({anyword(INTENT_COMM, kt)},"Commercial","Informational"))))', 'auto', align=center)
        cell(ms, r, 23)
    dv_list(ms, f'I{MR0}:I{MRL}', pgl)
    dv_list(ms, f'L{MR0}:L{MRL}', f"={K}!$B${SK0}:$B${SKL}", strict=False)
    dv_list(ms, f'N{MR0}:N{MRL}', ref('J'), strict=False); dv_list(ms, f'T{MR0}:T{MRL}', ref('H'))
    dv_list(ms, f'W{MR0}:W{MRL}', ref('K'))
    ms.column_dimensions['O'].hidden = True
    dn = DataValidation(type='whole', operator='greaterThanOrEqual', formula1='600', allow_blank=True, showErrorMessage=True, errorTitle='Word count', error='At least 600 words.'); ms.add_data_validation(dn); dn.add(f'Q{MR0}:Q{MRL}')
    for col, lo, hi in (('F', 30, 60), ('G', 120, 160)):
        ms.conditional_formatting.add(f'{col}{MR0}:{col}{MRL}', FormulaRule(formula=[f'AND({col}{MR0}<>"",OR(LEN({col}{MR0})>{hi},LEN({col}{MR0})<{lo}))'], fill=PatternFill('solid', start_color='F8D7DA')))
    ms.freeze_panes = f'C{MR0}'

    # ---------------- 04 Link Plan ----------------
    lp = wb.create_sheet('04 Link Plan')
    title(lp, 'Link Plan - anchor text, target URL, outbound and source links (one row per blog)', 'Anchor Text + Target Web URL is the backlink to the customer. Outbound Link and Preferred Source Link point to other trusted sites. The backlink must be DoFollow.')
    heads = [('Blog #', 7), ('Guest-post site (auto)', 28), ('Primary Keyword (auto)', 30), ('Target Page # (auto)', 9), ('Target Web URL (auto)', 46), ('Anchor Text', 30), ('Anchor Type', 14), ('Link Type', 11), ('Placement', 15),
             ('Outbound Link URL (the ONLY external link)', 46), ('Outbound Anchor Text', 28), ('(not used)', 9), ('Source Name / Publisher (plain text, not linked)', 26), ('(not used)', 9), ('(not used)', 9), ('(not used)', 9)]
    header(lp, 3, heads, auto_cols=(2, 3, 4, 5, 15))
    for i in range(1, N + 1):
        r = R0 + i - 1; m = mrow(i)
        cell(lp, r, 1, i, 'auto', align=center); cell(lp, r, 2, f'={M}!B{m}', 'auto'); cell(lp, r, 3, f'={M}!J{m}', 'auto')
        cell(lp, r, 4, f'={M}!I{m}', 'auto', align=center); cell(lp, r, 5, f'={M}!K{m}', 'auto')
        cell(lp, r, 6); cell(lp, r, 7, 'Partial match'); cell(lp, r, 8, 'DoFollow'); cell(lp, r, 9, 'First 100 words')
        for c in (10, 11, 12, 13): cell(lp, r, c)
        cell(lp, r, 14, align=center)
        cell(lp, r, 15, f"=IF(N{r}=\"\",\"\",IFERROR(INDEX({PGS}!$D${PG0}:$D${PGL},N{r}),\"\"))", 'auto'); cell(lp, r, 16)
    dv_list(lp, f'N{R0}:N{RL}', pgl); dv_list(lp, f'G{R0}:G{RL}', ref('D')); dv_list(lp, f'H{R0}:H{RL}', ref('E')); dv_list(lp, f'I{R0}:I{RL}', ref('F'))
    for col in ('J', 'L'):
        d = DataValidation(type='custom', formula1=f'=LEFT({col}{R0},4)="http"', allow_blank=True, showErrorMessage=True, errorTitle='Link', error='Start the address with https://'); lp.add_data_validation(d); d.add(f'{col}{R0}:{col}{RL}')
    for c_ in 'LNOP': lp.column_dimensions[c_].hidden = True
    lp.freeze_panes = 'C4'

    # ---------------- 05 FAQ ----------------
    fq = wb.create_sheet('05 FAQ')
    title(fq, 'FAQ - five questions per blog (add more rows below a blog if needed)', 'Each answer 40-60 words, written to be quoted by AI answer engines. A blog needs at least 5 answered questions. The FAQ goes at the end of the article.')
    header(fq, 3, [('Blog #', 7), ('Guest-post site (auto)', 28), ('Q #', 6), ('Question', 56), ('Answer (40-60 words)', 90), ('Answer words (auto)', 11)], auto_cols=(2, 6))
    r = 4
    for b in range(1, N + 1):
        for q in range(1, 6):
            cell(fq, r, 1, b, 'auto', align=center); cell(fq, r, 2, f'={M}!B{mrow(b)}', 'auto'); cell(fq, r, 3, q, 'auto', align=center); cell(fq, r, 4); cell(fq, r, 5)
            cell(fq, r, 6, f'=IF(E{r}="","",LEN(TRIM(E{r}))-LEN(SUBSTITUTE(TRIM(E{r})," ",""))+1)', 'auto', align=center); r += 1
    fq_last = r - 1
    fq.freeze_panes = 'D4'
    fq.conditional_formatting.add(f'F4:F{fq_last}', FormulaRule(formula=['AND(F4<>"",OR(F4<40,F4>60))'], fill=PatternFill('solid', start_color='FDE9C9')))
    fq.conditional_formatting.add(f'A4:A{fq_last}', FormulaRule(formula=['MOD(A4,2)=0'], fill=PatternFill('solid', start_color='E8EBF1')))

    # ---------------- 06 Schema Plan ----------------
    sc = wb.create_sheet('06 Schema Plan')
    title(sc, 'Schema Markup Plan - per blog', 'Mark the structured data each blog should carry. Article, FAQPage and BreadcrumbList are on by default.')
    header(sc, 3, [('Blog #', 7), ('Blog Title (auto)', 52), ('Article', 10), ('FAQPage', 10), ('BreadcrumbList', 13), ('Product', 10), ('LocalBusiness', 13), ('HowTo', 10), ('Notes', 40)], auto_cols=(2,))
    for i in range(1, N + 1):
        r = R0 + i - 1
        cell(sc, r, 1, i, 'auto', align=center); cell(sc, r, 2, f'=IF({M}!E{mrow(i)}="","",{M}!E{mrow(i)})', 'auto')
        for c, v in zip(range(3, 9), ['Yes', 'Yes', 'Yes', 'No', 'No', 'No']): cell(sc, r, c, v, align=center)
        cell(sc, r, 9)
    dv_list(sc, f'C4:H{RL}', ref('I')); sc.freeze_panes = 'C4'

    # ---------------- 07 Tracker & Checks ----------------
    tk = wb.create_sheet('07 Tracker & Checks')
    title(tk, 'Content Tracker and Pre-publishing Checks', f'Fill Writer, Status and the published details. The grey check columns turn into a tick when the matching field passes the same rule the Engine audit uses. A blog is "Ready" when all {NCH} checks pass.')
    wcount = lambda x: f'(LEN(TRIM({x}))-LEN(SUBSTITUTE(TRIM({x})," ",""))+1)'
    hostc = 'Dashboard!$B$11'
    faqA, faqE, faqD, faqF = f"'05 FAQ'!$A$4:$A${fq_last}", f"'05 FAQ'!$E$4:$E${fq_last}", f"'05 FAQ'!$D$4:$D${fq_last}", f"'05 FAQ'!$F$4:$F${fq_last}"
    def checks_of(i, r, m):
        kw = f'LOWER(TRIM({M}!J{m}))'
        return [
            ('Title set', 8, f'{M}!E{m}<>""'),
            ('SEO title 30-60', 9, f'AND(LEN({M}!F{m})>=30,LEN({M}!F{m})<=60)'),
            ('Keyphrase in SEO title', 10, f'AND({M}!J{m}<>"",ISNUMBER(SEARCH({kw},LOWER({M}!F{m}))))'),
            ('Meta 120-160', 9, f'AND(LEN({M}!G{m})>=120,LEN({M}!G{m})<=160)'),
            ('Keyphrase in meta', 10, f'AND({M}!J{m}<>"",ISNUMBER(SEARCH({kw},LOWER({M}!G{m}))))'),
            ('Meta has an action word', 10, f'AND({M}!G{m}<>"",{anyword(CTA_WORDS, clean(f"{M}!G{m}"))})'),
            ('Keyphrase in blog title', 10, f'AND({M}!J{m}<>"",ISNUMBER(SEARCH({kw},LOWER({M}!E{m}))))'),
            ('Slug: lowercase, hyphens, up to 75', 11, f'AND({M}!H{m}<>"",{M}!H{m}=LOWER({M}!H{m}),ISERROR(SEARCH(" ",{M}!H{m})),ISERROR(SEARCH("_",{M}!H{m})),LEN({M}!H{m})<=75)'),
            ('Slug holds the whole keyphrase', 11, f'AND({M}!J{m}<>"",{M}!H{m}<>"",ISNUMBER(SEARCH(SUBSTITUTE({kw}," ","-"),{M}!H{m})))'),
            ('Excerpt 50-300 chars', 9, f'AND(LEN({M}!S{m})>=50,LEN({M}!S{m})<=300)'),
            ('AEO answer 30-80 words', 9, f'AND({M}!R{m}<>"",{wcount(f"{M}!R{m}")}>=30,{wcount(f"{M}!R{m}")}<=80)'),
            ('Word target 600+', 9, f'AND(ISNUMBER({M}!Q{m}),{M}!Q{m}>=600)'),
            ('Secondary keyword set', 10, f'{M}!L{m}<>""'),
            ('Secondary keyword used once', 10, f'AND({M}!L{m}<>"",COUNTIF({M}!$L${MR0}:$L${MRL},{M}!L{m})=1)'),
            ('SEO title and meta unique', 10, f'AND({M}!F{m}<>"",COUNTIF({M}!$F${MR0}:$F${MRL},{M}!F{m})=1,COUNTIF({M}!$G${MR0}:$G${MRL},{M}!G{m})=1)'),
            ('Article form fits the intent', 11, f'AND({M}!W{m}<>"",IF(OR({M}!V{m}="Commercial",{M}!V{m}="Transactional",{M}!V{m}="Local"),AND({M}!W{m}<>"How-to guide",ISERROR(SEARCH("how to",{M}!E{m}))),TRUE))'),
            ('Anchor text descriptive (1-8 words)', 11, f'AND({LP}!F{r}<>"",LEFT({LP}!E{r},4)="http",{wcount(f"{LP}!F{r}")}<=8,ISERROR(MATCH(LOWER(TRIM({LP}!F{r})),{GENERIC_ANCHORS},0)))'),
            ('Link is DoFollow', 9, f'{LP}!H{r}="DoFollow"'),
            ('Target URL on customer site', 11, f'AND({hostc}<>"",LEFT({LP}!E{r},4)="http",ISNUMBER(SEARCH({hostc},LOWER({LP}!E{r}))))'),
            ('Only ONE link to the customer', 11, f'AND({LP}!L{r}="",{LP}!N{r}="",{LP}!P{r}="")'),
            ('Outbound link on another site', 11, f'AND(LEFT({LP}!J{r},5)="https",{hostc}<>"",ISERROR(SEARCH({hostc},LOWER({LP}!J{r}))))'),
            ('Outbound source is authoritative', 11, f'AND({LP}!J{r}<>"",{anyword(AUTH_PARTS, f"LOWER({LP}!J{r})")})'),
            ('Source name written', 9, f'LEN(TRIM({LP}!M{r}))>=3'),
            ('Image alt 10-125, not just the keyphrase', 11, f'AND(LEN({M}!P{m})>=10,LEN({M}!P{m})<=125,LOWER(TRIM({M}!P{m}))<>{kw})'),
            ('FAQ 5+ answered', 9, f'COUNTIFS({faqA},A{r},{faqE},"<>")>=5'),
            ('FAQ answers 40-60 words', 10, f'COUNTIFS({faqA},A{r},{faqF},">=40",{faqF},"<=60")=COUNTIFS({faqA},A{r},{faqE},"<>")'),
            ('FAQ questions end with ?', 10, f'COUNTIFS({faqA},A{r},{faqD},"*~?")>=COUNTIFS({faqA},A{r},{faqE},"<>")'),
            ('Anchor text differs from outbound anchor', 11, f'LOWER(TRIM({LP}!F{r}))<>LOWER(TRIM({LP}!K{r}))'),
            ('Primary # valid', 8, f'AND(ISNUMBER({M}!I{m}),{M}!I{m}>=1,{M}!I{m}<={P})'),
        ]
    probe = checks_of(1, R0, mrow(1)); assert len(probe) == NCH, len(probe)
    heads = [('Blog #', 7), ('Guest-post site (auto)', 28), ('Blog Title (auto)', 44), ('Writer', 16), ('Status', 15), ('Draft Date', 12), ('Published URL', 40), ('Published Date', 12)] + \
            [(h, w) for h, w, _ in probe] + [(f'Checks passed (of {NCH})', 10), ('Ready?', 10)]
    header(tk, 3, heads, auto_cols=tuple([2, 3] + list(range(9, 11 + NCH))))
    c1, cN = L(9), L(8 + NCH); cP, cR = L(9 + NCH), L(10 + NCH)
    for i in range(1, N + 1):
        r = R0 + i - 1; m = mrow(i)
        cell(tk, r, 1, i, 'auto', align=center); cell(tk, r, 2, f'={M}!B{m}', 'auto'); cell(tk, r, 3, f'=IF({M}!E{m}="","",{M}!E{m})', 'auto')
        cell(tk, r, 4); cell(tk, r, 5, 'Pending'); cell(tk, r, 6, fmt='dd-mmm-yyyy'); cell(tk, r, 7); cell(tk, r, 8, fmt='dd-mmm-yyyy')
        for j, (_, _, cnd) in enumerate(checks_of(i, r, m)):
            cell(tk, r, 9 + j, f'=IF({cnd},"✔","✘")', 'auto', align=center)
        cell(tk, r, 9 + NCH, f'=COUNTIF({c1}{r}:{cN}{r},"✔")', 'auto', align=center)
        cell(tk, r, 10 + NCH, f'=IF({cP}{r}={NCH},"Ready",{cP}{r}&" / {NCH}")', 'auto', align=center)
    dv_list(tk, f'E4:E{RL}', ref('G'))
    tk.conditional_formatting.add(f'{c1}4:{cN}{RL}', CellIsRule(operator='equal', formula=['"✔"'], font=Font(name=F, color='1F7A3D', bold=True)))
    tk.conditional_formatting.add(f'{c1}4:{cN}{RL}', CellIsRule(operator='equal', formula=['"✘"'], font=Font(name=F, color='B3261E', bold=True)))
    tk.conditional_formatting.add(f'{cR}4:{cR}{RL}', CellIsRule(operator='equal', formula=['"Ready"'], fill=PatternFill('solid', start_color='CFEBD6'), font=Font(name=F, bold=True, color='1F7A3D')))
    tk.freeze_panes = 'D4'

    # ---------------- 08 Keyword Coverage (secondary keywords x blogs) ----------------
    cv = wb.create_sheet('08 Keyword Coverage')
    title(cv, f'Secondary Keyword Coverage - up to {N} keywords x {N} blogs (automatic)', 'A tick appears when a blog\'s Secondary Keyword is the keyword, or the keyword is listed in its Additional keywords. Every secondary keyword should be used at least once.')
    cv.column_dimensions['A'].width = 5; cv.column_dimensions['B'].width = 40
    for c, hd in ((1, '#'), (2, 'Secondary keyword')):
        x = cv.cell(3, c, hd); x.font = f_head; x.fill = fill_head; x.border = box; x.alignment = center
    for b in range(1, N + 1):
        x = cv.cell(3, 2 + b, f'B{b}'); x.font = f_head; x.fill = fill_head; x.border = box; x.alignment = center; cv.column_dimensions[L(2 + b)].width = 5
    for i in range(1, N + 1):
        r = 3 + i
        cell(cv, r, 1, i, 'auto', align=center); cell(cv, r, 2, f'=IF({K}!B{SK0 + i - 1}="","",{K}!B{SK0 + i - 1})', 'auto')
        for b in range(1, N + 1):
            m = mrow(b)
            cell(cv, r, 2 + b, f'=IF($B{r}="","",IF(OR(LOWER(TRIM({M}!$L${m}))=LOWER(TRIM($B{r})),ISNUMBER(SEARCH(LOWER($B{r}),LOWER({M}!$M${m})))),"✔",""))', 'auto', align=center)
    cv.freeze_panes = 'C4'
    cv.conditional_formatting.add(f'C4:{L(2 + N)}{3 + N}', CellIsRule(operator='equal', formula=['"✔"'], font=Font(name=F, color='1F7A3D', bold=True)))

    # ---------------- 09 Writer Brief (rules + one brief per blog) ----------------
    wbf = wb.create_sheet('09 Writer Brief')
    title(wbf, 'Writer Brief - what every article must contain to pass the Engine audit', 'Part 1: the rules (same numbers as the Engine pre-publish audit). Part 2: one brief per blog, filled from the other tabs. Write the Word file by this brief, then upload it.')
    for col, w in zip('ABCDE', (34, 62, 22, 18, 18)): wbf.column_dimensions[col].width = w
    for i, hd in enumerate(['Area', 'Rule', 'Engine check', 'Limit', '']):
        if hd: c = wbf.cell(4, 1 + i, hd); c.font = f_head; c.fill = fill_head; c.border = box; c.alignment = center
    rules = [
        ('Headings', 'The post title is the only H1. Do not put an H1 in the body. Start the body with H2; never skip a level (H2 then H4).', 'KPI-017/018', 'no H1 in body'),
        ('Headings', 'A subheading at least every 300 words (over 400 fails).', 'KPI-211', '300 words'),
        ('Keyphrase', 'The whole primary keyphrase is in the SEO title, meta description, address (slug), blog title, first paragraph and one H2/H3.', 'KPI-021', '5 places'),
        ('Keyphrase', 'The keyphrase is in 0.5-3% of the sentences (over 4% fails). No word repeated unnaturally (12+ times or 4.5%+ of the words).', 'KPI-022/338', '0.5-3%'),
        ('Keyphrase', 'Use the blog\'s secondary keyword and related terms (60%+). Name the main topic 2+ times and discuss 80%+ of the title and keyphrase terms.', 'KPI-019/020', '60% / 80%'),
        ('Length', 'At least 600 words for an in-depth topic (the audit fails under 300). Paragraphs up to 150 words.', 'KPI-023/039', '600+ words'),
        ('Readability', 'Up to 25% of sentences over 20 words. Flesch reading ease 60+ (40-59 acceptable). Up to 15% of words with 3+ syllables.', 'KPI-040/212/208', 'Flesch 60+'),
        ('Readability', 'Transition words in 30%+ of the sentences. Passive voice up to 10%. Never 3 sentences in a row starting with the same word.', 'KPI-042/209/210', '30% / 10%'),
        ('Opening', 'Answer first: a short first paragraph (up to 80 words) that answers the topic and holds the keyphrase.', 'KPI-032', '80 words'),
        ('Tone', 'Editorial, not salesy: no hard-sell wording ("best price guaranteed", "limited offer"). Inclusive language. 3+ concrete facts, figures or examples.', 'KPI-337/043/174', '3+ facts'),
        ('Ending', 'Close with a clear next step (book, call, contact, visit ...) before the FAQ.', 'KPI-046', 'CTA'),
        ('Links', 'EXACTLY ONE link to the customer page (the Target Web URL of the blog) and EXACTLY ONE external editorial link. No other links.', 'KPI-339', '1 + 1'),
        ('Links', 'Descriptive anchors (1-8 words, never "click here"), a different anchor for each link, inside the text (not in a heading), real https addresses, DoFollow.', 'KPI-049/050/052/206', ''),
        ('Links', 'The external link goes to an authoritative source (government, university, WHO, recognised body) and its name is written in the text (plain text).', 'KPI-027/157', ''),
        ('Image', 'ONE image per blog: the featured image, placed inside the Word file. Alt text 10-125 characters, not just the keyphrase; the file name carries a keyphrase word.', 'KPI-213/335/063/062', '1 image'),
        ('FAQ', 'A visible "Frequently Asked Questions" heading with 5 questions (each ends with ?) and 40-60 word answers. Question-style H2/H3 where they fit real questions.', 'KPI-036/163/152', '5 x 40-60'),
        ('AI answers', 'A direct answer of 30-80 words to quote (column AEO in 03 Blog Master) and a list, steps or table that makes answers easy to extract.', 'KPI-033/155', '30-80 words'),
        ('Search intent', 'A Commercial / Transactional / Local keyphrase gets a review, best-of, comparison, guide or FAQ article: never a How-to. Informational may be an explainer or how-to.', 'KPI-009', 'see col V, W'),
        ('Uniqueness', 'Not a copy of another blog of this customer (under 30% shared phrasing, 50% fails). Each blog has its own secondary keyword, SEO title and meta description.', 'KPI-024/045/005', '<30%'),
        ('Address', 'Slug: lowercase letters, digits and hyphens, up to 75 characters, holding the whole primary keyphrase (e.g. best-urologist-in-patna-kidney-stones).', 'KPI-006', '75 chars'),
        ('Before publishing', 'The Engine\'s 29-item internal review is signed off by a person (Layers 31-34), then Publish / Update live.', 'Internal review', '29 items'),
    ]
    r = 5
    for a_, b_, c_, d_ in rules:
        for j, v in enumerate((a_, b_, c_, d_)):
            x = wbf.cell(r, 1 + j, v); x.font = f_bold if j == 0 else f_base; x.border = box; x.alignment = wrap
        wbf.row_dimensions[r].height = 30 if len(b_) < 110 else 44
        r += 1
    r += 1
    wbf.cell(r, 1, 'Part 2 - brief per blog (automatic: fill the other tabs first)').font = f_bold; r += 1
    for i, hd in enumerate(['Blog #  /  site', 'Brief (auto)']):
        c = wbf.cell(r, 1 + i, hd); c.font = f_head; c.fill = fill_auto_head; c.border = box; c.alignment = center
    wbf.column_dimensions['B'].width = 120
    r += 1
    for i in range(1, N + 1):
        m = mrow(i); lr = R0 + i - 1
        cell(wbf, r, 1, f'=A{r - 0}' if False else f'={i}&"  /  "&{M}!B{m}', 'auto')
        txt = (f'="Primary keyphrase: "&{M}!J{m}&"   |   Search intent: "&{M}!V{m}&"   |   Article form: "&IF({M}!W{m}="","(choose in 03 Blog Master)",{M}!W{m})'
               f'&CHAR(10)&"Title (H1): "&{M}!E{m}&CHAR(10)&"SEO title: "&{M}!F{m}&CHAR(10)&"Slug: "&{M}!H{m}&"   |   Words: "&{M}!Q{m}&"   |   Secondary keyword: "&{M}!L{m}'
               f'&CHAR(10)&"Link to the customer (ONE, in the first 100 words): anchor ["&{LP}!F{lr}&"] -> "&{LP}!E{lr}'
               f'&CHAR(10)&"External editorial link (ONE): anchor ["&{LP}!K{lr}&"] -> "&{LP}!J{lr}&"   |   name the source in the text: "&{LP}!M{lr}'
               f'&CHAR(10)&"Image: ONE featured image in the Word file, alt text: "&{M}!P{m}'
               f'&CHAR(10)&"Direct answer (30-80 words): "&{M}!R{m}'
               f'&CHAR(10)&"Keyphrase must also be in: first paragraph, one H2/H3. FAQ: 5 questions with 40-60 word answers (tab 05 FAQ). No H1 in the body. Close with a next step."')
        cell(wbf, r, 2, txt, 'auto')
        wbf.row_dimensions[r].height = 150
        r += 1
    wbf.freeze_panes = 'A5'

    # ---------------- Start Here ----------------
    st = wb.create_sheet('Start Here', 0)
    for col, w in zip('ABCDE', (30, 26, 14, 78, 24)): st.column_dimensions[col].width = w
    st['A1'] = f'Guest Post {N} - Topical Authority Blog Cluster Template'; st['A1'].font = f_title
    st['A2'] = f'Pre-publishing template for Layer {LAY}. Plan the content from this workbook, then write and upload the articles.'; st['A2'].font = f_note
    st['A3'] = PLAN_LINE; st['A3'].font = Font(name=F, size=10, bold=True, color='FFFFFF'); st['A3'].fill = PatternFill('solid', start_color=BRASS); st.merge_cells('A3:E3')
    r = 5
    st.cell(r, 1, 'How the mapping works').font = f_bold; r += 1
    for s_ in [f'- {P} seed keyword + target URL pairs: keyword #n always points to page #n. The same keyword or the same URL may repeat across pairs.',
               f'- {N} blogs, one per guest-post site. Each blog supports one seed keyword (Primary #). Pre-filled: {PER} blogs per pair; you can change it.',
               f'- Up to {N} secondary keywords: each blog takes one as its Secondary Keyword (optionally more in "Additional keywords").',
               '- The blog\'s Target Web URL comes from its seed keyword, so keyword and URL can never disagree.']:
        c = st.cell(r, 1, s_); c.font = f_base; st.merge_cells(start_row=r, start_column=1, end_row=r, end_column=5); r += 1
    r += 1
    st.cell(r, 1, 'How to use').font = f_bold; r += 1
    steps = ['1. Dashboard: enter the customer, website URL and month. Business Details shows the registration details (industry, sector, model, location).',
             f'2. 02 Website Pages: enter the {P} target URL{"s" if P > 1 else ""} (https://, on the customer website).',
             f'3. 01 Keywords: enter the {P} seed keyword{"s" if P > 1 else ""} (top table), then up to {N} secondary keywords (second table).',
             '4. 03 Blog Master: for each guest-post site fill title, SEO title, meta description, slug (holds the whole keyphrase), secondary keyword, category, image alt text, word target, direct answer, excerpt and the Article form.',
             '5. 04 Link Plan: write the anchor text for the ONE link to the customer, the ONE outbound link (an authoritative source) and the source name. Keep the backlink DoFollow.',
             '6. 05 FAQ: five question-and-answer pairs per blog.   7. 06 Schema Plan: confirm structured data.',
             f'8. 07 Tracker & Checks: set writer and status. "Ready" means all {NCH} checks passed (the same rules as the Engine audit).   9. 08 Keyword Coverage fills itself.',
             '10. 09 Writer Brief: the rules and a brief for each blog. Write the Word file by it. Choose the Article form in 03 Blog Master (a Commercial keyphrase must not be a How-to).']
    for s_ in steps:
        c = st.cell(r, 1, s_); c.font = f_base; st.merge_cells(start_row=r, start_column=1, end_row=r, end_column=5); r += 1
    r += 1
    st.cell(r, 1, 'Colour key').font = f_bold; r += 1
    for k, fl, txt in (('Yellow', fill_in, 'Fill in'), ('Blue', fill_pre, 'Fixed by the plan (guest-post site)'), ('Grey', fill_auto, 'Automatic: do not type here')):
        a = st.cell(r, 1, k); a.fill = fl; a.font = f_base; a.border = box
        b = st.cell(r, 2, txt); b.font = f_base; st.merge_cells(start_row=r, start_column=2, end_row=r, end_column=4); r += 1
    r += 1
    st.cell(r, 1, 'Field guide').font = f_bold; r += 1
    for i, hd in enumerate(['Field', 'Sheet', 'Required', 'Rule', 'Engine field']):
        c = st.cell(r, 1 + i, hd); c.font = f_head; c.fill = fill_head; c.border = box; c.alignment = center
    r += 1
    guide = [
        ('Guest-post site', '03 Blog Master', 'Fixed', f'The {N} predefined sites of this plan. One blog per site; do not change.', 'site'),
        ('Post Ref', '03 Blog Master', 'Auto', f'{PFX}-m<month>-<site>. Identifies the post if it is re-sent.', 'ref'),
        ('Seed (primary) keyword', '01 Keywords', 'Yes', f'Exactly {P} (repeats allowed). Each maps to one target URL. Goes in the SEO title, meta, first 100 words and one H2/H3.', 'target_keyword_1'),
        ('Target Web URL', '02 Website Pages', 'Yes', f'Exactly {P} (repeats allowed). Full https:// address on the customer website.', 'backlink target'),
        ('Secondary keyword', '03 Blog Master', 'Yes', f'One per blog, from the list of up to {N} on 01 Keywords.', 'extra keyword'),
        ('Blog Title (H1)', '03 Blog Master', 'Yes', 'The post title. Do not repeat it as an H1 inside the article.', 'title'),
        ('SEO Title', '03 Blog Master', 'Yes', '30-60 characters and must contain the seed keyword.', 'seo_title'),
        ('Meta Description', '03 Blog Master', 'Yes', '120-160 characters and must contain the seed keyword.', 'meta_description'),
        ('URL Slug', '03 Blog Master', 'Yes', 'Lowercase letters, digits and hyphens, up to 75 characters, holding the WHOLE seed keyphrase. Also names the Word file.', 'slug / file name'),
        ('Search intent / Article form', '03 Blog Master', 'Yes', 'Intent is automatic. A Commercial, Transactional or Local keyphrase must not use the How-to guide form.', 'article form'),
        ('Category', '03 Blog Master', 'Yes', 'Category of the post on the guest-post site.', 'category'),
        ('Featured image + Alt text', '03 Blog Master', 'Yes', 'ONE picture per blog, placed inside the Word file. Alt text 10-125 characters that describe the picture (not only the keyphrase). The Image URL column is not used.', 'featured_image_alt'),
        ('Word Count Target', '03 Blog Master', 'Yes', 'At least 600 words; 1,000+ recommended.', 'content length'),
        ('Direct Answer, Excerpt', '03 Blog Master', 'Yes', 'A direct answer of 30-80 words for AI answer engines, and an excerpt of 50-300 characters.', 'article opening'),
        ('Anchor Text', '04 Link Plan', 'Yes', 'The clickable words of the backlink: 2-6 words, natural. Vary the anchor type across the cluster.', 'anchor'),
        ('Link Type', '04 Link Plan', 'Yes', 'DoFollow for the backlink.', 'rel'),
        ('Outbound Link', '04 Link Plan', 'Yes', 'The ONLY external link: an authoritative site (government, university, WHO), not a competitor, with its anchor text.', 'outbound link'),
        ('Source Name', '04 Link Plan', 'Yes', 'Plain-text name of that source; write it in the article text (not linked).', 'source name'),
        ('FAQ', '05 FAQ', 'Yes', 'At least 5 questions with 40-60 word answers.', 'faq'),
        ('Schema', '06 Schema Plan', 'Yes', 'Article, FAQPage and BreadcrumbList by default.', 'schema'),
    ]
    for g in guide:
        for i, v in enumerate(g):
            c = st.cell(r, 1 + i, v); c.font = f_base; c.border = box; c.alignment = wrap
        r += 1
    r += 1
    st.cell(r, 1, 'Example (Adventure Biking Club, blog on the Malshej Ghat trip)').font = f_bold; r += 1
    ex = [('Seed (primary) keyword / Primary #', 'Mumbai to Malshej Ghat Bike Trip / 1'),
          ('Target Web URL', 'https://adventurebikingclub.com/blog/bike-trips-from-mumbai'),
          ('Secondary keyword', 'best bike for Malshej Ghat'),
          ('Blog Title', 'Best Bike for Mumbai to Malshej Ghat Bike Trip - Himalayan 450, KTM 390 or Apache RTX 300?'),
          ('SEO Title (53)', 'Best Bike for Mumbai to Malshej Ghat Bike Trip 2027'),
          ('Meta Description', 'Planning a Mumbai to Malshej Ghat Bike Trip? Compare Himalayan 450, KTM 390 and Apache RTX 300 rental price, comfort and mileage before you book now.'),
          ('URL Slug', 'best-bike-mumbai-to-malshej-ghat'),
          ('Anchor Text / Anchor Type / Link Type', 'Himalayan 450 on rent / Partial match / DoFollow'),
          ('Outbound Link / Source Link', 'https://www.maharashtratourism.gov.in/ / https://www.maharashtratourism.gov.in/'),
          ('FAQ (1 of 5)', 'Q: How far is Malshej Ghat from Mumbai?  A: About 120 km, around three hours by bike. Start early, ride the NH61 route via Kalyan, and plan a tea stop at Murbad. ...'),
          ('Word file name (auto)', '05-best-bike-mumbai-to-malshej-ghat.docx')]
    for k, v in ex:
        a = st.cell(r, 1, k); a.font = f_base; a.border = box; a.alignment = wrap
        b = st.cell(r, 2, v); b.font = f_base; b.border = box; b.alignment = wrap; st.merge_cells(start_row=r, start_column=2, end_row=r, end_column=5); r += 1
    r += 1
    st.cell(r, 1, 'Engine audit before publishing (see 09 Writer Brief): metadata, slug, keyphrase placement and density, headings, length, readability, exactly one customer link and one external link, one image with alt text, 5 FAQ, direct answer, uniqueness, search intent.').font = f_note
    st.sheet_view.showGridLines = False

    # ---------------- Business Details (filled by the Engine from the registration form) ----------------
    bd = wb.create_sheet('Business Details')
    title(bd, f'Guest Post {N} - Business details', 'Filled by the Engine from the customer registration form. Read only: do not type here.')
    bd.column_dimensions['A'].width = 36; bd.column_dimensions['B'].width = 70
    for i, k in enumerate(['Industry', 'Business domain', 'Sector', 'Primary business category', 'Secondary business categories', 'Business model',
                           'Service area', 'Areas served', 'Country', 'State', 'Town / city']):
        a = bd.cell(4 + i, 1, k); a.font = f_bold; a.border = box; a.fill = fill_band; a.alignment = wrap
        cell(bd, 4 + i, 2, None, 'auto')
    bd['A16'] = 'Write every article so it fits this business: its industry and sector, how it earns (business model) and where it serves customers.'; bd['A16'].font = f_note
    bd.sheet_view.showGridLines = False

    order = ['Start Here', 'Dashboard', 'Business Details', '01 Keywords', '02 Website Pages', '03 Blog Master', '04 Link Plan', '05 FAQ', '06 Schema Plan', '07 Tracker & Checks', '08 Keyword Coverage', '09 Writer Brief', 'Lists']
    wb._sheets = [wb[n] for n in order]
    for ws in wb.worksheets:
        ws.sheet_properties.tabColor = NAVY if ws.title in ('Start Here', 'Dashboard', 'Business Details') else (BRASS if ws.title[:2] in ('01', '03', '04') else '8FA3C2')
    out = f'/home/claude/tpl/Guest-Post-{N}_Topical-Authority-Cluster-Template.xlsx'
    wb.save(out); return out

for n in (10, 20, 40, 60): print(build(n))
