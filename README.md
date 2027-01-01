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

## AI second opinion (optional)

Add your own [Claude API](https://platform.claude.com) key in Settings, then choose **Get Claude's assessment** on an application. Claude (`claude-opus-5-6`) reads the application data and documents and returns a recommendation, reasons, concerns and conditions. It is not shown the scorecard's recommendation. Lending policy breaches and unverified documents still block approval, and the analyst makes the final decision.

The key is kept only until the tab is closed and is sent only to Anthropic. Running an assessment sends the application data and attached documents to Anthropic and is billed to your account. Names and registration numbers are left out of the application data, but documents are sent as they are.

## Data

Applications are saved in the browser's local storage. Nothing is sent anywhere unless you ask for an AI assessment. Uploaded files are not kept after the page is closed, only the figures read from them. Choosing a PDF loads the open-source pdf.js reader from cdnjs.

## Limits

- The scorecard weights are set by hand and have not been tested against real loans.
- The scorecard uses no AI: it reads documents by matching labels and does not read scans. Only the optional Claude assessment does.
- AI answers can be wrong and can differ between runs.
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
| `ai.js` | Optional Claude assessment |
| `batch.js` | Bulk CSV scoring |
| `app.js` | Page routing |
