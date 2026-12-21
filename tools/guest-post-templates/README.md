# Guest Post sheet templates (Layers 31-34)

`build2.py` (with `helpers.py`, `sites.txt`) generates `assets/guest-post-templates/Guest-Post-{10,20,40,60}_Topical-Authority-Cluster-Template.xlsx`.
The Engine fills these at download time (`src/layers/guest-sheet.service.ts`) and reads them back by cell position at upload, so the
column order of `03 Blog Master`, `04 Link Plan` and `05 FAQ` must not change without changing that service.
Do not add cell comments (exceljs cannot load them). Regenerate, then recalc with LibreOffice so cached values exist.

`Business Details` (read only) is filled at download from the registration form: industry, business domain, sector, primary and secondary categories, business model, service area, areas served, country, state, town.
