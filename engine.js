/* Risk engine: a transparent scorecard. No DOM code here.
   Every factor adds or removes risk on the log-odds scale, so the explanation
   shown to the user is exactly what produced the number. The weights are
   hand-set for demonstration; they are not trained on repayment data. */
(function () {
  "use strict";

  var BASE_PD = 0.10; // default chance of the reference borrower

  var LOAN_TYPES = {
    home:     { label: "Home loan",     rate: 8.75, maxTenure: 360, secured: true,  maxLtv: 0.90, risk: -0.35 },
    vehicle:  { label: "Vehicle loan",  rate: 10.5, maxTenure: 84,  secured: true,  maxLtv: 1.00, risk: 0 },
    personal: { label: "Personal loan", rate: 14,   maxTenure: 60,  secured: false, risk: 0.25 },
    business: { label: "Business loan", rate: 16,   maxTenure: 60,  secured: false, risk: 0.20 }
  };

  var EMPLOYMENT = {
    salaried:     { label: "Salaried",                   risk: -0.15 },
    professional: { label: "Self-employed professional", risk: 0.05 },
    business:     { label: "Business owner",             risk: 0.20 },
    contract:     { label: "Contract or gig work",       risk: 0.45 }
  };

  var APPROVE_BELOW = 0.10;
  var DECLINE_FROM = 0.25;

  function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }
  function logit(p) { return Math.log(p / (1 - p)); }
  function sigmoid(z) { return 1 / (1 + Math.exp(-z)); }
  function pct(x) { return Math.round(x * 100) + "%"; }
  function inr(x) { return "₹" + Math.round(x).toLocaleString("en-IN"); }
  function blank(v) { return v === "" || v === null || v === undefined; }

  function emi(amount, annualRate, months) {
    var r = annualRate / 1200;
    if (r === 0) return amount / months;
    var f = Math.pow(1 + r, months);
    return amount * r * f / (f - 1);
  }

  var NUMBER_FIELDS = [
    ["age", "Age", 18, 80],
    ["income", "Monthly income", 1, 1e8],
    ["yearsEmployed", "Years in current work", 0, 60],
    ["existingEmi", "Existing monthly EMIs", 0, 1e8],
    ["amount", "Loan amount", 10000, 1e9],
    ["tenure", "Tenure in months", 6, 360],
    ["rate", "Interest rate", 0, 40],
    ["lates", "Late payments", 0, 50],
    ["enquiries", "Credit enquiries", 0, 50]
  ];

  /* Returns { data, errors }. Accepts strings (form or CSV) or numbers. */
  function validate(raw) {
    var errors = [];
    var d = {};
    var type = String(raw.loanType || "").trim().toLowerCase();
    var job = String(raw.employment || "").trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(LOAN_TYPES, type)) errors.push("Loan type must be home, vehicle, personal or business.");
    if (!Object.prototype.hasOwnProperty.call(EMPLOYMENT, job)) errors.push("Employment must be salaried, professional, business or contract.");
    d.loanType = type;
    d.employment = job;

    function number(key, label, lo, hi) {
      var n = blank(raw[key]) ? NaN : Number(raw[key]);
      if (!isFinite(n) || n < lo || n > hi) errors.push(label + " must be between " + lo.toLocaleString("en-IN") + " and " + hi.toLocaleString("en-IN") + ".");
      d[key] = n;
    }
    NUMBER_FIELDS.forEach(function (f) { number(f[0], f[1], f[2], f[3]); });

    // Blank credit score means "new to credit"; blank utilisation means no card.
    if (blank(raw.creditScore)) d.creditScore = null;
    else number("creditScore", "Credit score", 300, 900);
    if (blank(raw.utilisation)) d.utilisation = null;
    else number("utilisation", "Card utilisation", 0, 100);

    var def = String(blank(raw.pastDefault) ? "no" : raw.pastDefault).trim().toLowerCase();
    if (["yes", "no", "true", "false"].indexOf(def) < 0) errors.push("Past default must be yes or no.");
    d.pastDefault = def === "yes" || def === "true";

    if (type && LOAN_TYPES[type] && d.tenure > LOAN_TYPES[type].maxTenure)
      errors.push(LOAN_TYPES[type].label + " tenure cannot exceed " + LOAN_TYPES[type].maxTenure + " months.");

    if (LOAN_TYPES[type] && LOAN_TYPES[type].secured) number("collateral", "Value of the home or vehicle", 1, 1e10);
    else d.collateral = null;

    return { data: d, errors: errors };
  }

  function factorsFor(d, m) {
    var f = [];
    function add(id, label, value, effect, good, bad) {
      f.push({ id: id, label: label, value: value, effect: effect,
               text: effect < -0.02 ? good : effect > 0.02 ? bad : "Has little effect either way." });
    }

    if (d.creditScore === null) {
      add("score", "Credit score", "No history", 0.25, "", "No credit history, so repayment behaviour is unknown.");
    } else {
      add("score", "Credit score", String(d.creditScore), clamp((720 - d.creditScore) / 100 * 0.9, -1.4, 2.6),
          "A strong credit score shows reliable past repayment.",
          "The credit score is below the level of a typical approved borrower.");
    }

    add("foir", "Debt burden (FOIR)", pct(m.foir), clamp((m.foir - 0.40) * 3.5, -0.8, 2.0),
        "EMIs would take a comfortable share of monthly income.",
        "EMIs would take a large share of monthly income, leaving little buffer.");

    add("lates", "Late payments, last 12 months", String(d.lates), d.lates === 0 ? -0.25 : Math.min(d.lates * 0.45, 1.8),
        "No late payments in the last year.", "Recent late payments point to repayment stress.");

    add("default", "Past default or settlement", d.pastDefault ? "Yes" : "No", d.pastDefault ? 1.3 : -0.05,
        "No default or settlement on record.", "A past default or settlement is a serious warning sign.");

    if (d.utilisation !== null) {
      add("util", "Credit card utilisation", Math.round(d.utilisation) + "%", (d.utilisation - 30) / 100 * 1.2,
          "Card limits are used lightly.", "Heavy use of card limits suggests reliance on credit.");
    }

    add("enquiries", "Credit enquiries, last 6 months", String(d.enquiries), clamp((d.enquiries - 2) * 0.15, -0.3, 0.9),
        "Few recent applications for credit.", "Many recent applications suggest an urgent need for credit.");

    add("employment", "Employment type", EMPLOYMENT[d.employment].label, EMPLOYMENT[d.employment].risk,
        "This type of work usually gives steady income.", "Income from this type of work tends to vary more.");

    var y = d.yearsEmployed;
    add("tenureJob", "Years in current work", String(y), y < 1 ? 0.45 : y < 3 ? 0.1 : y < 7 ? -0.15 : -0.3,
        "A long, stable work history.", "A short time in the current work makes income less certain.");

    var inc = d.income;
    add("income", "Monthly income", inr(inc), inc < 25000 ? 0.3 : inc < 50000 ? 0.1 : inc <= 150000 ? -0.1 : -0.25,
        "Income gives room to absorb surprises.", "A lower income leaves less room to absorb surprises.");

    add("product", "Loan type", LOAN_TYPES[d.loanType].label, LOAN_TYPES[d.loanType].risk,
        "This product is backed by property, which lowers risk.", "Loans of this kind default more often than secured loans.");

    if (m.ltv !== null) {
      add("ltv", "Loan to value (LTV)", pct(m.ltv), clamp((m.ltv - 0.75) * 2, -0.6, 1.2),
          "The borrower puts in a solid down payment.", "The down payment is small compared with the asset's value.");
    }
    return f;
  }

  /* Lending policy: any breach declines the application whatever the score. */
  function policyBreaches(d, m) {
    var out = [];
    var maxAge = d.loanType === "home" ? 70 : 65;
    if (d.age < 21) out.push("Applicant is younger than 21.");
    if (m.ageAtEnd > maxAge) out.push("Applicant would be " + Math.ceil(m.ageAtEnd) + " when the loan ends (limit " + maxAge + ").");
    if (d.income < 15000) out.push("Monthly income is below " + inr(15000) + ".");
    if (m.foir > 0.65) out.push("EMIs would be " + pct(m.foir) + " of income (limit 65%).");
    if (d.creditScore !== null && d.creditScore < 550) out.push("Credit score is below 550.");
    var t = LOAN_TYPES[d.loanType];
    if (t.secured && m.ltv > t.maxLtv) out.push("Loan is " + pct(m.ltv) + " of the asset value (limit " + pct(t.maxLtv) + ").");
    return out;
  }

  function gradeFor(pd) {
    return pd < 0.05 ? "A" : pd < 0.10 ? "B" : pd < 0.18 ? "C" : pd < 0.30 ? "D" : "E";
  }

  var RANK = { Decline: 0, "Manual review": 1, Approve: 2 };

  /* Score a validated application. */
  function score(d) {
    var newEmi = emi(d.amount, d.rate, d.tenure);
    var m = {
      emi: newEmi,
      foir: (d.existingEmi + newEmi) / d.income,
      ltv: d.collateral ? d.amount / d.collateral : null,
      ageAtEnd: d.age + d.tenure / 12,
      totalInterest: newEmi * d.tenure - d.amount
    };
    var factors = factorsFor(d, m);
    var z = factors.reduce(function (s, x) { return s + x.effect; }, logit(BASE_PD));
    var pd = sigmoid(z);
    var breaches = policyBreaches(d, m);
    var decision = breaches.length || pd >= DECLINE_FROM ? "Decline" : pd >= APPROVE_BELOW ? "Manual review" : "Approve";
    // Thin-file applicants are never auto-approved.
    var thinFile = decision === "Approve" && d.creditScore === null;
    if (thinFile) decision = "Manual review";
    factors.sort(function (a, b) { return Math.abs(b.effect) - Math.abs(a.effect); });
    return { metrics: m, factors: factors, pd: pd, grade: gradeFor(pd), decision: decision, breaches: breaches, thinFile: thinFile };
  }

  function copy(d, changes) {
    var o = {};
    Object.keys(d).forEach(function (k) { o[k] = d[k]; });
    Object.keys(changes).forEach(function (k) { o[k] = changes[k]; });
    return o;
  }

  /* Largest amount (to the nearest ₹1,000) that would be approved, or 0. */
  function maxApprovable(d) {
    var lo = 10, hi = Math.floor(1e9 / 1000);
    if (score(copy(d, { amount: lo * 1000 })).decision !== "Approve") return 0;
    while (lo < hi) {
      var mid = Math.ceil((lo + hi) / 2);
      if (score(copy(d, { amount: mid * 1000 })).decision === "Approve") lo = mid;
      else hi = mid - 1;
    }
    return lo * 1000;
  }

  /* Single changes that would give a better decision. */
  function improvements(d, result) {
    if (result.decision === "Approve") return [];
    var ideas = [];
    var max = maxApprovable(d);
    if (max > 0 && max < d.amount) ideas.push({ text: "Borrow " + inr(max) + " or less", changes: { amount: max } });
    var longest = LOAN_TYPES[d.loanType].maxTenure;
    if (d.tenure < longest) {
      var t = Math.min(longest, d.tenure + (d.loanType === "home" ? 60 : 12));
      ideas.push({ text: "Spread repayment over " + t + " months", changes: { tenure: t } });
    }
    if (d.existingEmi > 0) ideas.push({ text: "Close existing loans first", changes: { existingEmi: 0 } });
    if (d.creditScore !== null && d.creditScore < 750) ideas.push({ text: "Raise the credit score to 750", changes: { creditScore: 750 } });
    if (d.lates > 0) ideas.push({ text: "Go 12 months with no late payments", changes: { lates: 0 } });
    if (d.utilisation !== null && d.utilisation > 30) ideas.push({ text: "Bring card utilisation down to 30%", changes: { utilisation: 30 } });
    return ideas.map(function (i) {
      var r = score(copy(d, i.changes));
      return { text: i.text, pd: r.pd, decision: r.decision };
    }).filter(function (i) {
      return RANK[i.decision] > RANK[result.decision];
    }).sort(function (a, b) {
      return RANK[b.decision] - RANK[a.decision] || a.pd - b.pd;
    });
  }

  /* Plain-language summary of the decision. */
  function explain(d, r) {
    var up = r.factors.filter(function (f) { return f.effect > 0.1; }).slice(0, 3);
    var down = r.factors.filter(function (f) { return f.effect < -0.1; }).slice(0, 3);
    function list(a) { return a.map(function (f) { return f.label.toLowerCase().replace("foir", "FOIR").replace("ltv", "LTV") + " (" + f.value + ")"; }).join(", "); }
    var parts = [];
    var head = { Approve: "This application can be approved.", "Manual review": "This application needs a credit officer to review it.", Decline: "This application should be declined." }[r.decision];
    parts.push(head + " The estimated chance of default is " + (r.pd * 100).toFixed(1) + "% (risk grade " + r.grade + ").");
    if (r.breaches.length) parts.push("It breaks lending policy: " + r.breaches.join(" "));
    if (r.thinFile) parts.push("The applicant has no credit history, so it cannot be approved automatically.");
    if (up.length) parts.push("Main things raising risk: " + list(up) + ".");
    if (down.length) parts.push("Main things lowering risk: " + list(down) + ".");
    parts.push("The new EMI would be " + inr(r.metrics.emi) + " a month, taking total EMIs to " + pct(r.metrics.foir) + " of income.");
    return parts.join(" ");
  }

  window.RiskEngine = {
    LOAN_TYPES: LOAN_TYPES, EMPLOYMENT: EMPLOYMENT, BASE_PD: BASE_PD,
    emi: emi, inr: inr, validate: validate, score: score, gradeFor: gradeFor,
    APPROVE_BELOW: APPROVE_BELOW, DECLINE_FROM: DECLINE_FROM,
    maxApprovable: maxApprovable, improvements: improvements, explain: explain
  };
})();
