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
