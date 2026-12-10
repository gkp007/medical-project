# Labsmart reference-value observations

Read from the logged-in test account on 10 December 2026. These observations are transcription of source settings, not laboratory-approved clinical reference intervals. The source Test database explicitly requires laboratories to proofread and update its ranges before printing reports.

| Test | Source unit | Population | Stored bounds | Displayed in report as | Review |
| --- | --- | --- | --- | --- | --- |
| Hemoglobin | g/dl | Any, 0 years to 21 days | 17–23 | 17 - 23 | Source observation |
| Hemoglobin | g/dl | Any, 21 days to 10 years | 11.2–16.5 | 11.2 - 16.5 | Source observation |
| Hemoglobin | g/dl | Female, 10–120 years | 12–15 | 12 - 15 | Source observation |
| Hemoglobin | g/dl | Male, 10–120 years | 13–17 | 12-15 | Display conflicts with bounds |
| Serum Creatinine | mg/dl | Male, 0–120 years | 0.72–1.4 | 1.4 | Display omits lower bound |
| Serum Creatinine | mg/dl | Female, 0–120 years | 0.55–1.4 | 1.4 | Display omits lower bound |

The source also displays absolute differential counts in x10^3/μL, whereas the local catalog uses /cumm for corresponding parameters; do not import values without checking conversion, parameter identity and clinical approval.

Additional comparisons on 10 December 2026:

- Differential Leucocyte Count / Monocytes: Labsmart specifies 1–4% for ages 0–120 years, while the supplied workbook specifies 2–8% for adults. The adult workbook range was imported; do not overwrite without clinical review.
- Fasting Blood Sugar: Labsmart specifies 70–110 mg/dL for ages 13–120 years, while the workbook gives 70–99 mg/dL as the normal adult fasting category. Labsmart also warns of missing coverage around age 12. This parameter was not imported from the workbook because the category requires appropriate decision-limit and specimen handling.
- Labsmart data export leads to an add-on trial page; it was not activated. Only the indicated records have been checked; the full catalog has not been reviewed.

Source priority confirmed by user: workbook first; Labsmart only when the workbook has no value.

- Mean Platelet Volume (LS_6228744): Labsmart shows 6.5–12 fL for any sex, ages 0–120; the matching local parameter already has the same bounds and was left unchanged.
- Serum IgE (LS_6228819): Labsmart shows 1–190 IU/mL for any sex, ages 0–120. The local parameter is configured as mg/dL, which is not an equivalent unit without assay-specific conversion; no range or unit was changed.
