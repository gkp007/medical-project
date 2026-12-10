# Labsmart catalog export comparison

The export `labsmart-catalog-2026-12-10T00-51-57-479Z.json` was compared with `normal-values-audit.json`, generated at 2026-12-10T00:25:45.248Z. The audit is a snapshot, not a new database query. The workbook remains the preferred source where it provides a value. No database changes were made by this comparison.

## Export coverage

- 252 test records, 392 parameter editors, 24 panels and 8 package-list rows; zero reported request errors and nine warnings for tests without a parsed editor.
- Ordered panel members include Labsmart test IDs. This enables a panel-to-test-to-parameter hierarchy; package membership and all possible catalog settings were not fully extracted.
- The export includes both numeric and text editor forms. Only the selected type is applicable; numeric rows in a text editor may be hidden defaults.

## Comparison with the 350 missing-range audit rows

| Comparison result | Rows |
| --- | ---: |
| Matched numeric editor containing a bound or non-placeholder display | 112 |
| Matched numeric editor with empty bounds and placeholder display | 189 |
| Matched text editor with empty captured text | 19 |
| Parameter unmatched | 23 |
| Multiple parameter matches | 6 |
| Test ID absent in export | 1 |

These are matching counts, not counts of clinically usable ranges. The 189 empty numeric editors contain a `-` placeholder, which an earlier comparison incorrectly counted as a range. One of the 112 remaining numeric matches has only zero or empty bounds and needs investigation. Across matched rows, 165 units differ under a simple normalized string comparison; this includes harmless formatting differences and substantive mismatches, and does not establish unit equivalence. See `labsmart-export-comparison.json` for the individual source values, IDs and paths.

The export itself demonstrates that display text can conflict with numeric bounds: Hemoglobin's male row contains bounds 13–17 while the display override is `12-15`. Preserve both rather than silently choosing one. Other method, specimen, age boundary, one-sided limit, pregnancy and unit semantics also require validation before import.

Further source inspection found an apparent cross-parameter mismatch in the Labsmart **Estimated glomerular filtration rate** test: its `Creatinine` field is `mg/dL` with bounds 90–300 and display `>90`, while its `eGFR` field is `ml/min/1.73m^2` with bounds 0.55–1.02 for children. These appear transposed and must not be imported automatically. Labsmart's Blood Sugar PP also stores 0–140 while displaying `< 180 mg/dl`. Matching a name and unit alone therefore does not establish that an exported reference is usable.

## Work remaining

1. Resolve unmatched and duplicate parameters by inspecting test details and stable field identities; investigate the nine tests with no exported normal-value editor and confirm whether they use different result types.
2. Inspect text editors and zero-bound rows to determine whether their values are truly empty, placeholders or affected by extraction. Expand extraction to package membership and other relevant catalog settings, and verify coverage against the live UI.
3. Match workbook entries to parameters and populations first; apply Labsmart only for gaps. Retain source and original unit, bounds, display text and age/sex. Do not infer conversions or overwrite approved values on a name match alone.
4. Implement and test nested panel masters and pregnancy-aware context selection, together with the evaluator for one-sided thresholds, before importing records that depend on those features. Verify with laboratory review where units, methods, populations or displayed values disagree.
5. Run a fresh database audit after any approved import and compare each source record against the saved result and generated report.
