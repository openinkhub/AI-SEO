# Guest Post sheet templates (Layers 31-34)

`build2.py` (with `helpers.py`, `sites.txt`) generates `assets/guest-post-templates/Guest-Post-{10,20,40,60}_Topical-Authority-Cluster-Template.xlsx`.
The Engine fills these at download time (`src/layers/guest-sheet.service.ts`) and reads them back by cell position at upload, so the
column order of `03 Blog Master`, `04 Link Plan` and `05 FAQ` must not change without changing that service.
Do not add cell comments (exceljs cannot load them). Regenerate, then recalc with LibreOffice so cached values exist.

`Business Details` (read only) is filled at download from the registration form: industry, business domain, sector, primary and secondary categories, business model, service area, areas served, country, state, town.

Pre-publishing checks (`07 Tracker & Checks`, 29 columns) use the same rules as the Engine audit (`src/layers/prepublish-audit.ts`, numbers from `audit-settings.ts`): when the rules change, change `checks_of()` in `build2.py` and the rule table of `09 Writer Brief`.
`03 Blog Master` has two columns after the old last one: V `Search intent (auto)` and W `Article form` (a Commercial / Transactional / Local keyphrase must not use the How-to form). `Featured Image URL` and the planner columns of `04 Link Plan` (L, N, O, P) are hidden: the picture is in the Word file and a guest post has exactly ONE customer link and ONE external link.
Regenerate: copy `build2.py` to `/home/claude/tpl/` (next to `helpers.py`, `sites.txt`), run it, recalc every file with LibreOffice, copy the four .xlsx into `assets/guest-post-templates/`.
