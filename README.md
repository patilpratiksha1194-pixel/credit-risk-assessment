# AI-Powered Credit Risk Assessment

A Banking / FinTech tool that analyses borrower information, assesses risk and explains the lending decision.

**Demonstration only.** The scoring weights are set by hand, not trained on repayment data. Do not use it for real lending decisions.

## What it does

Borrower types: **individual**, **sole proprietorship**, **company** (private or public), **partnership firm**, **LLP**, **statutory company**, and **trust or cooperative society**. MSME status can be added where it applies.

- **Overview:** application counts, recent applications, risk and borrower charts, activity.
- **New Assessment:** six steps, from borrower information to review and submit.
- **Applications:** search and filter, then open a result, credit report or analyst review.
- **Document Intelligence:** processing status, extracted and declared values, mismatches, missing items and source references.
- **Risk Analytics:** grades, recommendations, default probability and common risk factors.
- **Analyst Review:** decision queue and history.
- **Reports:** printable credit reports and a CSV summary.
- **Settings:** light or dark appearance, sample data, delete data, and how scoring works.

Bulk CSV scoring of individuals is reached from New Assessment or Applications.

Applications are saved in the browser's local storage. Nothing is sent to a server. Uploaded files are not kept, only the figures read from them. Choosing a PDF loads the open-source pdf.js reader from cdnjs.

## Limits

- The scorecard weights are set by hand and have not been tested against real loans.
- No AI model is used. Documents are read by matching labels; scans and photos are not read.
- Saved applications stay on one browser and are not shared between users. There are no logins.

## Run it

Open `index.html` in a browser. There is nothing to install or build.

## Files

| File | Purpose |
|---|---|
| `index.html`, `style.css` | Page shell, sidebar and design system |
| `engine.js` | Scorecard for individuals |
| `business.js` | Scorecard for other borrowers, MSME classes |
| `documents.js` | Document reading |
| `journeys.js` | Questions, documents and samples for each borrower type |
| `assess.js` | Validation, document checks and recommendation |
| `store.js` | Saved applications, draft and preferences |
| `ui.js` | Reusable interface pieces |
| `wizard.js` | Borrower selection and assessment form |
| `results.js` | Results, credit report and analyst review |
| `pages.js` | Overview, applications, documents, analytics, review, reports, settings |
| `batch.js` | Bulk CSV scoring |
| `app.js` | Page routing |
