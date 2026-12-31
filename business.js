/* Scorecard for business and institutional borrowers, plus MSME
   classification. Same log-odds method as engine.js; the weights are
   hand-set for demonstration, not trained on repayment data. */
(function () {
  "use strict";

  var E = window.RiskEngine;
  var BASE_PD = 0.12;

  function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }
  function times(x) { return x.toFixed(2) + "x"; }
  function pct(x) { return (x * 100).toFixed(1) + "%"; }

  /* MSME limits effective 1 April 2025: both tests must be met. */
  var CRORE = 1e7;
  var CLASSES = [["Micro", 2.5, 10], ["Small", 25, 100], ["Medium", 125, 500]];

  function msmeClass(investment, turnover) {
    for (var i = 0; i < CLASSES.length; i++)
      if (investment <= CLASSES[i][1] * CRORE && turnover <= CLASSES[i][2] * CRORE) return CLASSES[i][0];
    return "Not an MSME";
  }

  var SCORE_LABEL = {
    proprietorship: "Owner's credit score",
    partnership: "Lowest partner credit score",
    llp: "Lowest designated partner credit score",
    company: "Lowest director credit score",
    trust: "Lowest office-bearer credit score"
  };

  // External ratings are used for statutory corporations instead of a personal score.
  var RATING = { "AAA": -1.0, "AA": -0.7, "A": -0.35, "BBB": 0, "BB or lower": 0.9, "Unrated": 0.3 };

  function has(v) { return typeof v === "number"; }

  /* Key ratios. `benchmark` is the level usually treated as comfortable. */
  function ratios(d) {
    var newEmi = E.emi(d.amount, d.rate, d.tenure);
    var annualEmi = (d.existingEmi + newEmi) * 12;
    var turnover = has(d.turnover) ? d.turnover : d.revenue;
    var cash, profit;
    if (has(d.monthlyRevenue)) {
      cash = profit = (d.monthlyRevenue - d.monthlyExpenses) * 12;
    } else {
      cash = has(d.ebitda) ? d.ebitda : d.netProfit + d.depreciation + d.interest;
      profit = d.netProfit;
    }
    var m = {
      emi: newEmi,
      turnover: turnover,
      dscr: cash / annualEmi,
      margin: turnover > 0 ? profit / turnover : 0,
      loanToTurnover: turnover > 0 ? d.amount / turnover : 99,
      debtEquity: has(d.netWorth) ? (d.netWorth > 0 ? d.totalDebt / d.netWorth : Infinity) : null,
      currentRatio: has(d.currentAssets) ? d.currentAssets / d.currentLiabilities : null,
      growth: d.previousRevenue > 0 ? turnover / d.previousRevenue - 1 : null
    };
    var list = [
      { label: "Debt service coverage (DSCR)", value: times(m.dscr), benchmark: "1.50x or more", ok: m.dscr >= 1.5 },
      { label: "Profit or surplus margin", value: pct(m.margin), benchmark: "8% or more", ok: m.margin >= 0.08 },
      { label: "Loan to annual turnover", value: pct(m.loanToTurnover), benchmark: "25% or less", ok: m.loanToTurnover <= 0.25 }
    ];
    if (m.debtEquity !== null) list.push({ label: "Debt to net worth", value: isFinite(m.debtEquity) ? times(m.debtEquity) : "Net worth not positive", benchmark: "2.00x or less", ok: m.debtEquity <= 2 });
    if (m.currentRatio !== null) list.push({ label: "Current ratio", value: times(m.currentRatio), benchmark: "1.33x or more", ok: m.currentRatio >= 1.33 });
    if (m.growth !== null) list.push({ label: "Revenue growth", value: pct(m.growth), benchmark: "0% or more", ok: m.growth >= 0 });
    m.list = list;
    return m;
  }

  function score(type, d) {
    var m = ratios(d);
    var factors = [];
    function add(label, value, effect, good, bad) {
      factors.push({ label: label, value: value, effect: effect,
                     text: effect < -0.02 ? good : effect > 0.02 ? bad : "Has little effect either way." });
    }

    add("Debt service coverage", times(m.dscr), clamp((1.5 - m.dscr) * 1.6, -1.0, 2.4),
        "Cash earned comfortably covers all repayments.", "Cash earned leaves little or no cover for repayments.");
    add("Profit or surplus margin", pct(m.margin), clamp((0.08 - m.margin) * 6, -0.5, 1.2),
        "A healthy margin absorbs bad months.", "A thin or negative margin leaves little buffer.");
    add("Years of operation", d.vintage + " years", d.vintage < 2 ? 0.8 : d.vintage < 5 ? 0.15 : d.vintage < 10 ? -0.2 : -0.4,
        "A long operating history.", "A short operating history.");
    add("Loan size against turnover", pct(m.loanToTurnover), clamp((m.loanToTurnover - 0.25) * 1.5, -0.3, 1.0),
        "The loan is small compared with yearly receipts.", "The loan is large compared with yearly receipts.");

    if (has(d.creditScore)) {
      add(SCORE_LABEL[type], String(d.creditScore), clamp((720 - d.creditScore) / 100 * 0.8, -1.1, 2.2),
          "A strong personal repayment record.", "The personal credit score is below a comfortable level.");
    }
    if (d.rating) {
      add("External credit rating", d.rating, RATING[d.rating],
          "A good rating from a rating agency.", "The rating is weak or missing.");
    }
    if (d.guarantee) {
      add("Government guarantee", d.guarantee === "yes" ? "Yes" : "No", d.guarantee === "yes" ? -0.8 : 0.1,
          "A government guarantee backs repayment.", "No government guarantee backs repayment.");
    }
    add("Late repayments, last 12 months", String(d.lates), d.lates === 0 ? -0.25 : Math.min(d.lates * 0.45, 1.8),
        "No late repayments in the last year.", "Recent late repayments point to cash pressure.");
    add("Past default or settlement", d.pastDefault ? "Yes" : "No", d.pastDefault ? 1.3 : -0.05,
        "No default or settlement on record.", "A past default or settlement is a serious warning sign.");

    if (m.debtEquity !== null) {
      add("Debt to net worth", isFinite(m.debtEquity) ? times(m.debtEquity) : "Net worth not positive",
          clamp((m.debtEquity - 2) * 0.35, -0.5, 1.6),
          "Borrowing is modest compared with own funds.", "Borrowing is high compared with own funds.");
    }
    if (m.currentRatio !== null) {
      add("Current ratio", times(m.currentRatio), clamp((1.33 - m.currentRatio) * 0.9, -0.4, 0.9),
          "Short-term assets cover short-term dues well.", "Short-term dues are close to or above short-term assets.");
    }
    if (m.growth !== null) {
      add("Revenue growth", pct(m.growth), clamp(-m.growth * 1.5, -0.3, 0.8),
          "Receipts are growing.", "Receipts have fallen since last year.");
    }
    if (has(d.operatingCashFlow)) {
      add("Operating cash flow", E.inr(d.operatingCashFlow), d.operatingCashFlow > 0 ? -0.15 : 0.8,
          "Operations generate cash.", "Operations are not generating cash.");
    }

    var breaches = [];
    if (m.dscr < 1) breaches.push("Cash available does not cover all repayments (DSCR " + times(m.dscr) + ").");
    if (d.vintage < 2) breaches.push("The borrower has operated for less than 2 years.");
    if (has(d.netWorth) && d.netWorth <= 0) breaches.push("Net worth is zero or negative.");
    if (has(d.creditScore) && d.creditScore < 550) breaches.push("Credit score is below 550.");

    var z = factors.reduce(function (s, f) { return s + f.effect; }, Math.log(BASE_PD / (1 - BASE_PD)));
    var pd = 1 / (1 + Math.exp(-z));
    var decision = breaches.length || pd >= E.DECLINE_FROM ? "Decline" : pd >= E.APPROVE_BELOW ? "Manual review" : "Approve";
    factors.sort(function (a, b) { return Math.abs(b.effect) - Math.abs(a.effect); });
    return { metrics: m, factors: factors, pd: pd, grade: E.gradeFor(pd), decision: decision, breaches: breaches };
  }

  /* Largest loan (nearest ₹10,000) the scorecard would recommend, or 0. */
  function maxApprovable(type, d) {
    function ok(units) {
      var copy = Object.assign({}, d, { amount: units * 10000 });
      return score(type, copy).decision === "Approve";
    }
    var lo = 1, hi = 1000000;
    if (!ok(lo)) return 0;
    while (lo < hi) {
      var mid = Math.ceil((lo + hi) / 2);
      if (ok(mid)) lo = mid; else hi = mid - 1;
    }
    return lo * 10000;
  }

  window.BusinessRisk = { msmeClass: msmeClass, score: score, maxApprovable: maxApprovable };
})();
