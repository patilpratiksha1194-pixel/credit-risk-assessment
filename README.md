# AI-Powered Credit Risk Assessment

A Banking / FinTech tool that analyses borrower information, assesses risk and explains the lending decision.

**Demonstration only.** The scoring weights are set by hand, not trained on repayment data. Do not use it for real lending decisions.

## What it does

- **Assess a borrower:** chance of default, risk grade (A–E), and a decision: Approve, Manual review or Decline.
- **Explain:** a plain-language summary, each factor's effect on risk, and any lending-policy rules broken.
- **Guide:** the largest amount that could be approved and single changes that would improve the outcome.
- **Batch:** assess a CSV of borrowers and download the results.

Everything runs in the browser. No borrower data is sent to a server or stored.

## How the decision is made

1. Affordability: EMI, debt burden (FOIR) and loan-to-value (LTV).
2. A logistic scorecard: each factor raises or lowers risk from a 10% starting point.
3. Policy rules that decline regardless of score.
4. Under 10% chance of default: approve. 10% to under 25%: manual review. 25% or more: decline.

The explanations are produced by rules from the scorecard. No language model is used.

## Run it

Open `index.html` in a browser. There is nothing to install or build.

## Files

| File | Purpose |
|---|---|
| `index.html` | Page layout |
| `style.css` | Styling, light and dark |
| `engine.js` | Risk scoring, policy rules and explanations |
| `app.js` | Form, results and CSV batch |
