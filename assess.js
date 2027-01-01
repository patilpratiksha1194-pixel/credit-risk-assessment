/* Validation, document checks and the recommendation for one application.
   No DOM code here. An application is { type, values, docs }. */
(function () {
  "use strict";

  var E = window.RiskEngine, B = window.BusinessRisk, D = window.Documents, J = window.Journeys;

  var LABEL = { Approve: "Recommend approval", "Manual review": "Needs analyst review", Decline: "Recommend decline" };
  var CATEGORY = { A: "Low", B: "Low", C: "Moderate", D: "High", E: "Very high" };

  function fields(type) {
    return [].concat.apply([], J.TYPES[type].groups.map(function (g) { return g[1]; }));
  }

  function blankValues(type) {
    var values = {};
    fields(type).forEach(function (f) { values[f[0]] = f[2] === "select" ? f[3].options[0][0] : ""; });
    return values;
  }

  function docLabel(key) { return D.TYPES[key].label.split(" (")[0]; }

  function validate(app) {
    var errors = [], data = {};
    var v = app.values;
    fields(app.type).forEach(function (f) {
      var key = f[0], label = f[1].replace(/ \(.*\)$/, ""), kind = f[2], x = f[3] || {};
      var raw = v[key];
      var empty = raw === "" || raw === undefined || raw === null;
      if (kind === "money" || kind === "number") {
        if (key === "collateral" && v.loanType === "personal") { data[key] = ""; return; }
        if (key === "investment" && v.registeredMsme === "no") { data[key] = 0; return; }
        if (key === "partners" || key === "directors") {
          if (!empty && Number(raw) % 1 !== 0) errors.push(label + " must be a whole number.");
        }
        if (empty) {
          if (!x.optional) errors.push(label + " is needed.");
          data[key] = "";
          return;
        }
        var n = Number(raw);
        if (!isFinite(n) || n < x.min || n > x.max) errors.push(label + " must be between " + x.min.toLocaleString("en-IN") + " and " + x.max.toLocaleString("en-IN") + ".");
        data[key] = n;
      } else data[key] = empty ? "" : String(raw).trim();
    });
    if (app.type !== "individual") data.pastDefault = data.pastDefault === "yes";
    if (data.registeredMsme === "no") data.udyam = "";
    if (app.type === "company" && data.companyKind === "public" && data.directors < 3)
      errors.push("A public company needs at least 3 directors.");
    if (data.udyam && !/^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/i.test(data.udyam))
      errors.push("Udyam number should look like UDYAM-MH-26-0012345.");
    if (app.type === "individual" && !errors.length) {
      var check = E.validate(data);
      errors = check.errors;
      if (!errors.length) Object.assign(data, check.data);
    }
    return { data: data, errors: errors };
  }

  function requiredDocs(app) { return J.TYPES[app.type].docs(app.values); }

  /* Compares what was declared with what the documents show. */
  function documentChecks(app) {
    var missing = [], unread = [], flags = [], matches = [], notes = [], comparisons = [];
    var v = app.values, docs = app.docs, required = requiredDocs(app);
    required.forEach(function (k) {
      var doc = docs[k], label = docLabel(k);
      if (!doc) return missing.push(label);
      if (doc.status !== "read") unread.push(label + ": " + doc.notes.join(" "));
      else doc.notes.forEach(function (n) { notes.push(label + ": " + n); });
    });

    function compare(docKey, what, declared, found, source, ref) {
      declared = Number(declared);
      if (!isFinite(found) || !isFinite(declared) || declared === 0 && found === 0) return;
      var gap = Math.abs(found - declared) / Math.max(Math.abs(declared), 1);
      var line = what + ": declared " + E.inr(declared) + "; " + source + ": " + E.inr(found);
      if (gap > 0.15) flags.push(line + " (" + Math.round(gap * 100) + "% apart).");
      else matches.push(line + ".");
      comparisons.push({ doc: docKey, what: what, declared: declared, found: found, gap: gap, mismatch: gap > 0.15, ref: ref });
    }

    var declaredTurnover = v.turnover !== undefined ? v.turnover : v.revenue;
    var bank = docs.bank && docs.bank.bank;
    if (bank) {
      if (bank.months < 6) flags.push("Bank statements cover only " + bank.months + " month(s); 6 or more are expected.");
      if (bank.bounces) flags.push(bank.bounces + " returned or bounced payment(s) in the bank statements.");
      if (bank.avgDebits > bank.avgCredits) flags.push("More money left the account than came in, on average.");
      var ref = bank.rows ? "Average of " + bank.months + " months, " + bank.rows + " rows" : "Average of " + bank.months + " months";
      compare("bank", "Monthly EMIs", v.existingEmi, bank.avgEmi, "the bank statement", ref);
      if (app.type === "individual") {
        if (v.employment === "salaried") {
          if (bank.avgSalary) compare("bank", "Monthly income", v.income, bank.avgSalary, "salary credits", ref);
          else flags.push("No salary credits found in the bank statements.");
        } else compare("bank", "Monthly income", v.income, bank.avgCredits, "average bank credits", ref);
      } else if (app.type === "proprietorship") {
        compare("bank", "Monthly revenue", v.monthlyRevenue, bank.avgCredits, "average bank credits", ref);
      } else {
        compare("bank", "Annual turnover", declaredTurnover, bank.avgCredits * 12, "bank credits over a year", ref);
      }
    }

    Object.keys(docs).forEach(function (k) {
      var doc = docs[k];
      if (required.indexOf(k) < 0) return;
      if (doc.proof) return;
      var src = "the " + docLabel(k).replace(/^Income tax return$/, "ITR").toLowerCase();
      Object.keys(doc.values).forEach(function (key) {
        var item = doc.values[key], found = item.value;
        var where = item.line ? "Line " + item.line + ": " + item.text : "";
        if (key === "netPay") compare(k, "Monthly income", v.income, found, "the salary slip", where);
        else if (key === "itrIncome") { if (app.type === "individual") compare(k, "Annual income", v.income * 12, found, "the ITR", where); }
        else if (key === "gstTurnover") compare(k, "Annual turnover", declaredTurnover, found, "GST returns", where);
        else if (key === "revenue") compare(k, "Revenue or receipts", declaredTurnover, found, src, where);
        else if (v[key] !== undefined) compare(k, item.label, v[key], found, src, where);
      });
      if (doc.udyam && v.udyam && v.registeredMsme === "yes") {
        if (doc.udyam === String(v.udyam).trim().toUpperCase()) matches.push("Udyam number matches the certificate.");
        else flags.push("Udyam number entered does not match the certificate (" + doc.udyam + ").");
      }
    });

    if (Number(v.currentAssets) > Number(v.totalAssets))
      flags.push("Current assets are larger than total assets.");
    return { missing: missing, unread: unread, flags: flags, matches: matches, notes: notes, comparisons: comparisons };
  }

  function assess(app) {
    var checked = validate(app);
    if (checked.errors.length) return { errors: checked.errors };
    var d = checked.data, r, max;
    if (app.type === "individual") {
      r = E.score(d);
      var m = r.metrics;
      r.ratios = [
        { label: "Debt burden (FOIR)", value: Math.round(m.foir * 100) + "%", benchmark: "50% or less", ok: m.foir <= 0.5 },
        { label: "Credit score", value: d.creditScore === null ? "No history" : String(d.creditScore), benchmark: "720 or more", ok: d.creditScore !== null && d.creditScore >= 720 }
      ];
      if (m.ltv !== null) r.ratios.push({ label: "Loan to value", value: Math.round(m.ltv * 100) + "%", benchmark: "80% or less", ok: m.ltv <= 0.8 });
      max = E.maxApprovable(d);
    } else {
      r = B.score(app.type, d);
      r.ratios = r.metrics.list;
      max = B.maxApprovable(app.type, d);
    }
    var checks = documentChecks(app);
    var holds = [];
    if (checks.missing.length) holds.push("required documents are missing");
    if (checks.unread.length) holds.push("some documents must be checked by hand");
    if (checks.flags.length) holds.push("the documents raise " + checks.flags.length + " flag(s)");
    // The scorecard never recommends approval on unverified information.
    var recommendation = r.decision === "Approve" && holds.length ? "Manual review" : r.decision;

    var msme = null;
    if (d.registeredMsme === "yes") msme = B.msmeClass(d.investment, r.metrics.turnover);
    return { errors: [], data: d, result: r, checks: checks, recommendation: recommendation, holds: holds, max: max, msme: msme };
  }

  function nextSteps(app, a) {
    var out = [];
    a.checks.missing.forEach(function (m) { out.push("Collect the missing document: " + m + "."); });
    if (a.checks.unread.length) out.push("Check the unread documents by hand.");
    if (a.checks.flags.length) out.push("Ask the borrower to explain each document flag.");
    if (a.result.breaches.length) out.push("The application breaks lending policy. An approval would need a documented exception.");
    if (a.recommendation !== "Approve") {
      if (a.max > 0 && a.max < a.data.amount) out.push("Consider a smaller loan: up to " + E.inr(a.max) + " meets the scorecard.");
      a.result.ratios.filter(function (x) { return !x.ok; }).forEach(function (x) {
        out.push("Review " + x.label + " (" + x.value + ", comfortable level: " + x.benchmark + ").");
      });
    }
    var verify = {
      partnership: "Verify the partnership deed, and that all partners agree to the loan.",
      llp: "Verify the LLPIN and designated partners against company registry records.",
      company: "Verify the CIN and directors against company registry records.",
      statutory: "Confirm the Act gives power to borrow this amount, and verify any government guarantee.",
      trust: "Confirm the deed or bye-laws allow borrowing and the resolution is properly passed."
    }[app.type];
    if (verify) out.push(verify);
    out.push("A credit analyst must review and record the final decision.");
    return out;
  }

  window.Assessment = {
    LABEL: LABEL, CATEGORY: CATEGORY, fields: fields, blankValues: blankValues, docLabel: docLabel,
    validate: validate, requiredDocs: requiredDocs, documentChecks: documentChecks, assess: assess, nextSteps: nextSteps
  };
})();
