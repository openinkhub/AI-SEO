exec(open('/home/claude/tpl/helpers.py').read())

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
        ('Blogs ready to upload (all 15 checks passed)', f'=COUNTIF({TK}!$Y${R0}:$Y${RL},"Ready")', None),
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
             ('URL Slug', 34), (f'Primary # (1-{P})', 10), ('Primary Keyword (auto)', 32), ('Target Web URL (auto)', 46), ('Secondary Keyword (from list)', 32), ('Additional keywords (optional)', 30), ('Category', 20), ('Featured Image URL', 38),
             ('Image Alt Text', 30), ('Word Count Target (min 600)', 12), ('AEO Direct Answer (1-2 sentences)', 52), ('Excerpt / Key Takeaway', 46), ('Priority', 11), ('Word file name (auto)', 40)]
    header(ms, MH, heads, auto_cols=(3, 10, 11, 21))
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
    dv_list(ms, f'I{MR0}:I{MRL}', pgl)
    dv_list(ms, f'L{MR0}:L{MRL}', f"={K}!$B${SK0}:$B${SKL}", strict=False)
    dv_list(ms, f'N{MR0}:N{MRL}', ref('J'), strict=False); dv_list(ms, f'T{MR0}:T{MRL}', ref('H'))
    dn = DataValidation(type='whole', operator='greaterThanOrEqual', formula1='600', allow_blank=True, showErrorMessage=True, errorTitle='Word count', error='At least 600 words.'); ms.add_data_validation(dn); dn.add(f'Q{MR0}:Q{MRL}')
    for col, lo, hi in (('F', 30, 60), ('G', 120, 160)):
        ms.conditional_formatting.add(f'{col}{MR0}:{col}{MRL}', FormulaRule(formula=[f'AND({col}{MR0}<>"",OR(LEN({col}{MR0})>{hi},LEN({col}{MR0})<{lo}))'], fill=PatternFill('solid', start_color='F8D7DA')))
    ms.freeze_panes = f'C{MR0}'

    # ---------------- 04 Link Plan ----------------
    lp = wb.create_sheet('04 Link Plan')
    title(lp, 'Link Plan - anchor text, target URL, outbound and source links (one row per blog)', 'Anchor Text + Target Web URL is the backlink to the customer. Outbound Link and Preferred Source Link point to other trusted sites. The backlink must be DoFollow.')
    heads = [('Blog #', 7), ('Guest-post site (auto)', 28), ('Primary Keyword (auto)', 30), ('Target Page # (auto)', 9), ('Target Web URL (auto)', 46), ('Anchor Text', 30), ('Anchor Type', 14), ('Link Type', 11), ('Placement', 15),
             ('Outbound Link URL (other site)', 46), ('Outbound Anchor Text', 28), ('Preferred Source Link (https://...)', 46), ('Source Name / Publisher', 26), ('2nd Page # (optional)', 9), ('2nd Target URL (auto)', 40), ('2nd Anchor Text', 28)]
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
    title(tk, 'Content Tracker and Pre-publishing Checks', 'Fill Writer, Status and the published details. The grey check columns turn into a tick when the matching field is complete. A blog is "Ready" when all 15 checks pass.')
    heads = [('Blog #', 7), ('Guest-post site (auto)', 28), ('Blog Title (auto)', 44), ('Writer', 16), ('Status', 15), ('Draft Date', 12), ('Published URL', 40), ('Published Date', 12),
             ('Title set', 8), ('SEO title 30-60', 9), ('Meta 120-160', 9), ('Primary keyword in SEO title', 10), ('Primary keyword in meta', 10), ('Secondary keyword set', 10), ('Anchor + Target URL', 10), ('Link is DoFollow', 9),
             ('Target URL on customer site', 11), ('Outbound link', 9), ('Source link', 9), ('FAQ 5+ answered', 9), ('Image URL + alt', 9), ('Word target 600+', 9), ('Slug valid', 8), ('Checks passed (of 15)', 10), ('Ready?', 10)]
    # columns: I..W are the 15 checks (9..23), X passed (24), Y ready (25)
    header(tk, 3, heads, auto_cols=tuple([2, 3] + list(range(9, 26))))
    for i in range(1, N + 1):
        r = R0 + i - 1; m = mrow(i)
        cell(tk, r, 1, i, 'auto', align=center); cell(tk, r, 2, f'={M}!B{m}', 'auto'); cell(tk, r, 3, f'=IF({M}!E{m}="","",{M}!E{m})', 'auto')
        cell(tk, r, 4); cell(tk, r, 5, 'Pending'); cell(tk, r, 6, fmt='dd-mmm-yyyy'); cell(tk, r, 7); cell(tk, r, 8, fmt='dd-mmm-yyyy')
        checks = [
            f'{M}!E{m}<>""',
            f'AND(LEN({M}!F{m})>=30,LEN({M}!F{m})<=60)',
            f'AND(LEN({M}!G{m})>=120,LEN({M}!G{m})<=160)',
            f'AND({M}!J{m}<>"",ISNUMBER(SEARCH(LOWER({M}!J{m}),LOWER({M}!F{m}))))',
            f'AND({M}!J{m}<>"",ISNUMBER(SEARCH(LOWER({M}!J{m}),LOWER({M}!G{m}))))',
            f'{M}!L{m}<>""',
            f'AND({LP}!F{r}<>"",LEFT({LP}!E{r},4)="http")',
            f'{LP}!H{r}="DoFollow"',
            f'AND(Dashboard!$B$11<>"",LEFT({LP}!E{r},4)="http",ISNUMBER(SEARCH(Dashboard!$B$11,LOWER({LP}!E{r}))))',
            f'LEFT({LP}!J{r},4)="http"',
            f'LEFT({LP}!L{r},4)="http"',
            f"COUNTIFS('05 FAQ'!$A$4:$A${fq_last},A{r},'05 FAQ'!$E$4:$E${fq_last},\"<>\")>=5",
            f'AND(LEFT({M}!O{m},4)="http",{M}!P{m}<>"")',
            f'AND(ISNUMBER({M}!Q{m}),{M}!Q{m}>=600)',
            f'AND({M}!H{m}<>"",{M}!H{m}=LOWER({M}!H{m}),ISERROR(SEARCH(" ",{M}!H{m})))',
        ]
        for j, cnd in enumerate(checks):
            cell(tk, r, 9 + j, f'=IF({cnd},"✔","✘")', 'auto', align=center)
        cell(tk, r, 24, f'=COUNTIF(I{r}:W{r},"✔")', 'auto', align=center)
        cell(tk, r, 25, f'=IF(X{r}=15,"Ready",X{r}&" / 15")', 'auto', align=center)
    dv_list(tk, f'E4:E{RL}', ref('G'))
    tk.conditional_formatting.add(f'I4:W{RL}', CellIsRule(operator='equal', formula=['"✔"'], font=Font(name=F, color='1F7A3D', bold=True)))
    tk.conditional_formatting.add(f'I4:W{RL}', CellIsRule(operator='equal', formula=['"✘"'], font=Font(name=F, color='B3261E', bold=True)))
    tk.conditional_formatting.add(f'Y4:Y{RL}', CellIsRule(operator='equal', formula=['"Ready"'], fill=PatternFill('solid', start_color='CFEBD6'), font=Font(name=F, bold=True, color='1F7A3D')))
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
             '4. 03 Blog Master: for each guest-post site fill title, SEO title, meta description, slug, secondary keyword, category, image, word target, direct answer and excerpt.',
             '5. 04 Link Plan: write the anchor text, the outbound link and the preferred source link. Keep the backlink DoFollow.',
             '6. 05 FAQ: five question-and-answer pairs per blog.   7. 06 Schema Plan: confirm structured data.',
             '8. 07 Tracker & Checks: set writer and status. "Ready" means all 15 checks passed.   9. 08 Keyword Coverage fills itself.']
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
        ('URL Slug', '03 Blog Master', 'Yes', 'Lowercase letters, digits and hyphens only. Also names the Word file.', 'slug / file name'),
        ('Category', '03 Blog Master', 'Yes', 'Category of the post on the guest-post site.', 'category'),
        ('Featured Image URL + Alt', '03 Blog Master', 'Yes', 'https:// address of the image and a descriptive alt text.', 'featured_image_url'),
        ('Word Count Target', '03 Blog Master', 'Yes', 'At least 600 words; 1,000+ recommended.', 'content length'),
        ('Direct Answer, Excerpt', '03 Blog Master', 'Yes', 'A 1-2 sentence answer for AI answer engines, and a short takeaway.', 'article opening'),
        ('Anchor Text', '04 Link Plan', 'Yes', 'The clickable words of the backlink: 2-6 words, natural. Vary the anchor type across the cluster.', 'anchor'),
        ('Link Type', '04 Link Plan', 'Yes', 'DoFollow for the backlink.', 'rel'),
        ('Outbound Link', '04 Link Plan', 'Yes', 'A link to a trusted other site (not a competitor) with its anchor text.', 'outbound link'),
        ('Preferred Source Link', '04 Link Plan', 'Yes', 'The source the article is based on (data, study, official page).', 'source link'),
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
    st.cell(r, 1, 'Engine SEO check at publishing (score 70+ needed): length, SEO title and meta length, keyword in title/meta/first 100 words/a subheading, density 0.5-2.5%, no H1 in the body, 2+ H2, image alt text, a link to the customer site, readability.').font = f_note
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

    order = ['Start Here', 'Dashboard', 'Business Details', '01 Keywords', '02 Website Pages', '03 Blog Master', '04 Link Plan', '05 FAQ', '06 Schema Plan', '07 Tracker & Checks', '08 Keyword Coverage', 'Lists']
    wb._sheets = [wb[n] for n in order]
    for ws in wb.worksheets:
        ws.sheet_properties.tabColor = NAVY if ws.title in ('Start Here', 'Dashboard', 'Business Details') else (BRASS if ws.title[:2] in ('01', '03', '04') else '8FA3C2')
    out = f'/home/claude/tpl/Guest-Post-{N}_Topical-Authority-Cluster-Template.xlsx'
    wb.save(out); return out

for n in (10, 20, 40, 60): print(build(n))
