# AI-Powered Credit Risk Assessment

A Banking / FinTech tool that analyses borrower information, assesses risk and explains the lending decision.

**Demonstration only.** The scoring weights are set by hand, not trained on repayment data. Do not use it for real lending decisions.

## What it does

Six borrower types: **individual** (including sole proprietors), **partnership firm**, **LLP**, **company** (private or public), **statutory company**, and **trust or cooperative society**. MSME size class can be added where it applies.

1. Select the borrower type.
2. Enter application details.
3. Upload financial documents.
4. Check documents: missing items, extracted figures and inconsistencies.
5. Assess risk: ratios, repayment capacity, chance of default and grade.
6. Read an explainable credit report with next steps.
7. A credit analyst approves, declines or asks for more information.

A separate tab scores a CSV of individual borrowers.

Everything runs in the browser. No borrower data is sent to a server or stored. Choosing a PDF loads the open-source pdf.js reader from cdnjs.

## Limits

- The scorecard weights are set by hand and have not been tested against real loans.
- No AI model is used. Documents are read by matching labels; scans and photos are not read.
- Analyst decisions last only while the page is open.

## Run it

Open `index.html` in a browser. There is nothing to install or build.

## Files

| File | Purpose |
|---|---|
| `index.html`, `style.css` | Page and styling |
| `engine.js` | Scorecard for individuals |
| `business.js` | Scorecard for other borrowers, MSME classes |
| `documents.js` | Document reading |
| `journeys.js` | Questions, documents and samples for each borrower type |
| `app.js` | The seven steps, report and review |
| `batch.js` | CSV scoring |
