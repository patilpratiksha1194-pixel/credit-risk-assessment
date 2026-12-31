/* The seven-step journey: type, details, documents, checks, risk, report,
   analyst review. Nothing is saved; reloading the page clears it. */
(function () {
  "use strict";

  var E = window.RiskEngine, B = window.BusinessRisk, D = window.Documents, J = window.Journeys;
  var $ = function (id) { return document.getElementById(id); };
  var STEPS = ["Borrower type", "Application", "Documents", "Document checks", "Risk assessment", "Credit report", "Analyst review"];

  var state = { type: null, values: {}, docs: {}, step: 0, reviews: [] };

  function el(tag, text, className) {
    var n = document.createElement(tag);
    if (text !== undefined && text !== null) n.textContent = text;
    if (className) n.className = className;
    return n;
  }
  function add(parent) {
    for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.append(arguments[i]);
    return parent;
  }
  function button(text, onClick, className) {
    var b = el("button", text, className);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }
  function list(items, className) {
    return add.apply(null, [el("ul", null, className)].concat(items.map(function (t) { return el("li", t); })));
  }
  function table(head, rows) {
    var t = el("table"), hr = el("tr"), body = el("tbody");
    head.forEach(function (h) { hr.append(el("th", h)); });
    rows.forEach(function (r) {
      var tr = el("tr");
      r.forEach(function (c) { tr.append(el("td", c)); });
      body.append(tr);
    });
    add(t, add(el("thead"), hr), body);
    return add(el("div", null, "table-wrap"), t);
  }

  function fields() {
    return [].concat.apply([], J.TYPES[state.type].groups.map(function (g) { return g[1]; }));
  }

  /* Any change to the application makes an earlier analyst decision out of date. */
  function changed() {
    if (state.reviews.length && !state.reviews[state.reviews.length - 1].stale)
      state.reviews[state.reviews.length - 1].stale = true;
  }

  function chooseType(type) {
    if (state.type !== type) {
      state.type = type;
      state.values = {};
      state.docs = {};
      state.reviews = [];
      fields().forEach(function (f) { state.values[f[0]] = f[2] === "select" ? f[3].options[0][0] : ""; });
    }
    go(1);
  }

  function loadSample(type) {
    chooseType(type);
    var s = J.SAMPLES[type];
    state.values = Object.assign({}, s.values);
    state.docs = {};
    state.reviews = [];
    Object.keys(s.docs).forEach(function (k) {
      state.docs[k] = D.analyseText(k, s.docs[k]);
      state.docs[k].name = "sample " + D.TYPES[k].label.split(" (")[0].toLowerCase();
    });
    go(1);
  }

  /* ---------- validation and assessment ---------- */

  function validate() {
    var errors = [], data = {};
    var v = state.values;
    fields().forEach(function (f) {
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
    if (state.type !== "individual") data.pastDefault = data.pastDefault === "yes";
    if (data.registeredMsme === "no") data.udyam = "";
    if (state.type === "company" && data.companyKind === "public" && data.directors < 3)
      errors.push("A public company needs at least 3 directors.");
    if (data.udyam && !/^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/i.test(data.udyam))
      errors.push("Udyam number should look like UDYAM-MH-26-0012345.");
    if (state.type === "individual" && !errors.length) {
      var check = E.validate(data);
      errors = check.errors;
      if (!errors.length) Object.assign(data, check.data);
    }
    return { data: data, errors: errors };
  }

  function requiredDocs() { return J.TYPES[state.type].docs(state.values); }

  /* Compares what was declared with what the documents show. */
  function documentChecks() {
    var missing = [], unread = [], flags = [], matches = [], notes = [];
    var v = state.values;
    requiredDocs().forEach(function (k) {
      var doc = state.docs[k], label = D.TYPES[k].label.split(" (")[0];
      if (!doc) return missing.push(label);
      if (doc.status !== "read") unread.push(label + ": " + doc.notes.join(" "));
      else doc.notes.forEach(function (n) { notes.push(label + ": " + n); });
    });

    function compare(what, declared, found, source) {
      declared = Number(declared);
      if (!isFinite(found) || !isFinite(declared) || declared === 0 && found === 0) return;
      var gap = Math.abs(found - declared) / Math.max(Math.abs(declared), 1);
      var line = what + ": declared " + E.inr(declared) + "; " + source + ": " + E.inr(found);
      if (gap > 0.15) flags.push(line + " (" + Math.round(gap * 100) + "% apart).");
      else matches.push(line + ".");
    }

    var declaredTurnover = v.turnover !== undefined ? v.turnover : v.revenue;
    var bank = state.docs.bank && state.docs.bank.bank;
    if (bank) {
      if (bank.months < 6) flags.push("Bank statements cover only " + bank.months + " month(s); 6 or more are expected.");
      if (bank.bounces) flags.push(bank.bounces + " returned or bounced payment(s) in the bank statements.");
      if (bank.avgDebits > bank.avgCredits) flags.push("More money left the account than came in, on average.");
      compare("Monthly EMIs", v.existingEmi, bank.avgEmi, "the bank statement");
      if (state.type === "individual") {
        if (v.employment === "salaried") {
          if (bank.avgSalary) compare("Monthly income", v.income, bank.avgSalary, "salary credits");
          else flags.push("No salary credits found in the bank statements.");
        } else compare("Monthly income", v.income, bank.avgCredits, "average bank credits");
      } else if (state.type === "proprietorship") {
        compare("Monthly revenue", v.monthlyRevenue, bank.avgCredits, "average bank credits");
      } else {
        compare("Annual turnover", declaredTurnover, bank.avgCredits * 12, "bank credits over a year");
      }
    }

    Object.keys(state.docs).forEach(function (k) {
      var doc = state.docs[k];
      if (requiredDocs().indexOf(k) < 0) return;
      if (doc.proof) return;
      var src = "the " + D.TYPES[k].label.split(" (")[0].replace(/^Income tax return$/, "ITR").toLowerCase();
      Object.keys(doc.values).forEach(function (key) {
        var found = doc.values[key].value;
        if (key === "netPay") compare("Monthly income", v.income, found, "the salary slip");
        else if (key === "itrIncome") { if (state.type === "individual") compare("Annual income", v.income * 12, found, "the ITR"); }
        else if (key === "gstTurnover") compare("Annual turnover", declaredTurnover, found, "GST returns");
        else if (key === "revenue") compare("Revenue or receipts", declaredTurnover, found, src);
        else if (v[key] !== undefined) compare(doc.values[key].label, v[key], found, src);
      });
      if (doc.udyam && v.udyam && v.registeredMsme === "yes") {
        if (doc.udyam === String(v.udyam).trim().toUpperCase()) matches.push("Udyam number matches the certificate.");
        else flags.push("Udyam number entered does not match the certificate (" + doc.udyam + ").");
      }
    });

    if (Number(v.currentAssets) > Number(v.totalAssets))
      flags.push("Current assets are larger than total assets.");
    return { missing: missing, unread: unread, flags: flags, matches: matches, notes: notes };
  }

  function assess() {
    var checked = validate();
    if (checked.errors.length) return { errors: checked.errors };
    var d = checked.data, r, max;
    if (state.type === "individual") {
      r = E.score(d);
      var m = r.metrics;
      r.ratios = [
        { label: "Debt burden (FOIR)", value: Math.round(m.foir * 100) + "%", benchmark: "50% or less", ok: m.foir <= 0.5 },
        { label: "Credit score", value: d.creditScore === null ? "No history" : String(d.creditScore), benchmark: "720 or more", ok: d.creditScore !== null && d.creditScore >= 720 }
      ];
      if (m.ltv !== null) r.ratios.push({ label: "Loan to value", value: Math.round(m.ltv * 100) + "%", benchmark: "80% or less", ok: m.ltv <= 0.8 });
      max = E.maxApprovable(d);
    } else {
      r = B.score(state.type, d);
      r.ratios = r.metrics.list;
      max = B.maxApprovable(state.type, d);
    }
    var checks = documentChecks();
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

  var LABEL = { Approve: "Recommend approval", "Manual review": "Needs analyst review", Decline: "Recommend decline" };

  function banner(a) {
    return el("p", LABEL[a.recommendation], "decision " + a.recommendation.split(" ")[0]);
  }

  function nextSteps(a) {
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
    }[state.type];
    if (verify) out.push(verify);
    out.push("A credit analyst must review and record the final decision.");
    return out;
  }

  /* ---------- screens ---------- */

  function needValid(card) {
    var a = assess();
    if (!a.errors.length) return a;
    var box = add(el("div", null, "errors card"), el("strong", "Complete the application first:"), list(a.errors));
    add(card, box, button("Go to application", function () { go(1); }));
    return null;
  }

  function stepType(card) {
    var grid = el("div", null, "types");
    Object.keys(J.TYPES).forEach(function (k) {
      var t = J.TYPES[k];
      if (t.hidden) return;
      var chosen = state.type === k || k === "individual" && state.type === "proprietorship";
      var actions = add(el("div", null, "actions"), button("Start", function () { chooseType(k); }, "primary"), button("Load sample", function () { loadSample(k); }));
      if (k === "individual") actions.append(button("Sole proprietor sample", function () { loadSample("proprietorship"); }));
      grid.append(add(el("div", null, "type" + (chosen ? " chosen" : "")), el("h3", t.label), el("p", t.blurb), actions));
    });
    add(card, grid, el("p", "MSME is a size classification, not a borrower type. Where it applies, mark it inside the journey.", "hint"));
  }

  function control(f) {
    var key = f[0], kind = f[2], x = f[3] || {}, input;
    if (kind === "select") {
      input = el("select");
      x.options.forEach(function (o) { var op = el("option", o[1]); op.value = o[0]; input.append(op); });
    } else {
      input = el("input");
      input.type = kind === "text" ? "text" : "number";
      if (kind === "text") input.maxLength = 80;
      else { input.step = "any"; input.inputMode = "decimal"; }
    }
    input.name = key;
    input.value = state.values[key] === undefined ? "" : state.values[key];
    input.addEventListener("input", function () {
      state.values[key] = input.value;
      if (key === "loanType") {
        var t = E.LOAN_TYPES[input.value];
        state.values.rate = t.rate;
        if (!state.values.tenure || state.values.tenure > t.maxTenure) state.values.tenure = t.maxTenure;
        go(1, true);
      } else if (key === "registeredMsme" || key === "guarantee") go(1, true);
      changed();
    });
    return add(el("label", f[1]), input);
  }

  /* Individuals can borrow for themselves or for a business they alone own. */
  function applyingAs(card) {
    var select = el("select");
    select.name = "applyingAs";
    [["individual", "A personal, home or vehicle loan"], ["proprietorship", "A business loan, as a sole proprietor"]].forEach(function (o) {
      var op = el("option", o[1]); op.value = o[0]; select.append(op);
    });
    select.value = state.type;
    select.addEventListener("change", function () {
      var old = state.values;
      chooseType(select.value);
      ["name", "amount", "purpose", "existingEmi", "lates", "pastDefault"].forEach(function (k) { state.values[k] = old[k]; });
      go(1, true);
    });
    card.append(add(el("label", "Applying for", "switch"), select));
  }

  function stepDetails(card) {
    var v = state.values;
    if (state.type === "individual" || state.type === "proprietorship") applyingAs(card);
    J.TYPES[state.type].groups.forEach(function (g) {
      var set = add(el("fieldset"), el("legend", g[0]));
      g[1].forEach(function (f) {
        if (f[0] === "collateral" && v.loanType === "personal") return;
        if ((f[0] === "investment" || f[0] === "udyam") && v.registeredMsme === "no") return;
        set.append(control(f));
      });
      card.append(set);
    });
  }

  function stepDocuments(card) {
    add(card, el("p", "Bank statements must be CSV. Other documents can be text-based PDF, TXT or CSV. Scans and photos are recorded but not read. Files stay in your browser.", "hint"));
    requiredDocs().forEach(function (k) {
      var doc = state.docs[k];
      var input = el("input");
      input.type = "file";
      input.accept = ".csv,.txt,.pdf,image/*";
      input.addEventListener("change", function () {
        var file = input.files[0];
        if (!file) return;
        status.textContent = "Reading " + file.name + "…";
        var type = state.type;
        D.readFile(k, file).then(function (result) {
          if (state.type !== type) return;
          state.docs[k] = result;
          changed();
          if (state.step === 2) go(2, true);
        });
      });
      var status = el("p", !doc ? "Not uploaded" : doc.name + " — " + (doc.status === "read" ? "read" : doc.notes.join(" ")), "status " + (!doc ? "" : doc.status));
      var row = add(el("div", null, "doc"), add(el("label", D.TYPES[k].label), input), status);
      if (doc) row.append(button("Remove", function () { delete state.docs[k]; changed(); go(2, true); }));
      card.append(row);
    });
  }

  function stepChecks(card) {
    var checks = documentChecks();
    function block(title, items, empty, cls) {
      add(card, el("h3", title), items.length ? list(items, cls) : el("p", empty, "hint"));
    }
    block("Missing documents", checks.missing, "All required documents are uploaded.", "bad-list");
    block("Flags", checks.flags, "No inconsistencies found in what could be read.", "bad-list");
    if (checks.unread.length) block("Check by hand", checks.unread, "");
    if (checks.notes.length) block("Notes", checks.notes, "");
    block("Figures that agree", checks.matches, "Nothing to compare yet.");

    var found = [];
    Object.keys(state.docs).forEach(function (k) {
      var doc = state.docs[k], source = D.TYPES[k].label.split(" (")[0];
      Object.keys(doc.values).forEach(function (key) { found.push([source, doc.values[key].label, E.inr(doc.values[key].value)]); });
      if (doc.udyam) found.push([source, "Udyam number", doc.udyam]);
      if (doc.bank) {
        var b = doc.bank;
        [["Months covered", String(b.months)], ["Average monthly credits", E.inr(b.avgCredits)], ["Average monthly debits", E.inr(b.avgDebits)],
         ["Average monthly EMIs", E.inr(b.avgEmi)], ["Average balance", b.avgBalance === null ? "Not given" : E.inr(b.avgBalance)],
         ["Bounced payments", String(b.bounces)]].forEach(function (x) { found.push([source, x[0], x[1]]); });
      }
    });
    add(card, el("h3", "Extracted from documents"), found.length ? table(["Document", "Item", "Value"], found) : el("p", "Nothing extracted yet.", "hint"));
    add(card, el("p", "Figures are found by matching labels, so confirm them against the originals.", "hint"));
  }

  function factorList(factors) {
    var biggest = Math.max.apply(null, factors.map(function (f) { return Math.abs(f.effect); }).concat(0.5));
    var ul = el("ul", null, "factors");
    factors.forEach(function (f) {
      var direction = f.effect > 0.02 ? "raises risk" : f.effect < -0.02 ? "lowers risk" : "neutral";
      var row = add(el("div", null, "row"), el("strong", f.label), el("span", f.value + " · " + direction));
      var track = el("div", null, "track");
      track.setAttribute("aria-hidden", "true");
      var bar = el("div", null, "bar " + (f.effect > 0 ? "up" : "down"));
      bar.style.width = (Math.abs(f.effect) / biggest * 50) + "%";
      track.append(bar);
      ul.append(add(el("li"), row, track, el("div", f.text, "text")));
    });
    return ul;
  }

  function stats(pairs) {
    var dl = el("dl", null, "stats");
    pairs.forEach(function (p) { dl.append(add(el("div"), el("dt", p[0]), el("dd", p[1]))); });
    return dl;
  }

  function headline(a) {
    return stats([
      ["Chance of default", (a.result.pd * 100).toFixed(1) + "%"], ["Risk grade", a.result.grade],
      ["Risk category", { A: "Low", B: "Low", C: "Moderate", D: "High", E: "Very high" }[a.result.grade]],
      ["New EMI", E.inr(a.result.metrics.emi)], ["Largest amount meeting scorecard", a.max ? E.inr(a.max) : "None"],
      ["MSME class", a.msme || "Not applicable"]
    ]);
  }

  function ratioTable(a) {
    return table(["Measure", "Value", "Comfortable level", "Status"],
      a.result.ratios.map(function (x) { return [x.label, x.value, x.benchmark, x.ok ? "Within" : "Outside"]; }));
  }

  function stepRisk(card) {
    var a = needValid(card);
    if (!a) return;
    add(card, banner(a), headline(a));
    if (a.holds.length) add(card, el("p", "Approval cannot be recommended yet where " + a.holds.join(", and ") + ".", "hint"));
    if (a.result.breaches.length) add(card, el("h3", "Policy rules broken"), list(a.result.breaches, "bad-list"));
    add(card, el("h3", "Financial ratios and repayment capacity"), ratioTable(a),
        el("h3", "What moved the risk"), factorList(a.result.factors));
  }

  function latestReview() {
    var last = state.reviews[state.reviews.length - 1];
    return last && !last.stale ? last : null;
  }

  function stepReport(card) {
    var a = needValid(card);
    if (!a) return;
    var d = a.data, review = latestReview();
    add(card, el("h3", "Application"), table(["Item", "Detail"], [
      ["Borrower", d.name || "Not named"], ["Borrower type", J.TYPES[state.type].label + (a.msme ? " (MSME: " + a.msme + ")" : "")],
      ["Loan requested", E.inr(d.amount) + " over " + d.tenure + " months at " + d.rate + "%"], ["Purpose", d.purpose || "Not stated"],
      ["Report date", new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })],
      ["Status", review ? review.action + " — " + review.analyst : "Awaiting analyst review. This is not a lending decision."]
    ]));
    add(card, el("h3", "System recommendation"), banner(a), headline(a));
    var up = a.result.factors.filter(function (f) { return f.effect > 0.1; }).slice(0, 4);
    var down = a.result.factors.filter(function (f) { return f.effect < -0.1; }).slice(0, 4);
    var say = function (f) { return f.label + " (" + f.value + "): " + f.text; };
    add(card, el("h3", "Main risk factors"), up.length ? list(up.map(say)) : el("p", "No major risk factors.", "hint"),
        el("h3", "Strengths"), down.length ? list(down.map(say)) : el("p", "No clear strengths.", "hint"));
    if (a.result.breaches.length) add(card, el("h3", "Policy rules broken"), list(a.result.breaches, "bad-list"));
    add(card, el("h3", "Supporting evidence"), ratioTable(a));
    var evidence = a.checks.flags.concat(a.checks.missing.map(function (m) { return "Missing: " + m + "."; }),
      a.checks.unread, a.checks.matches, a.checks.notes);
    add(card, evidence.length ? list(evidence) : el("p", "No document evidence.", "hint"));
    add(card, el("p", "Ratios and factors come from figures entered in the application; the lines above show which were compared with documents.", "hint"));
    add(card, el("h3", "Suggested next steps"), list(nextSteps(a)));
    if (review && review.note) add(card, el("h3", "Analyst note"), el("p", review.note));
    add(card, add(el("div", null, "actions"), button("Print or save as PDF", function () { window.print(); })));
  }

  function stepReview(card) {
    var a = needValid(card);
    if (!a) return;
    add(card, el("p", "System recommendation: " + LABEL[a.recommendation] + " (grade " + a.result.grade + ")."));
    var form = el("form", null, "review");
    var name = el("input"); name.type = "text"; name.maxLength = 60;
    var action = el("select");
    ["Approved", "Declined", "More information requested"].forEach(function (x) { action.append(el("option", x)); });
    action.value = a.recommendation === "Approve" ? "Approved" : a.recommendation === "Decline" ? "Declined" : "More information requested";
    var note = el("textarea"); note.rows = 4; note.maxLength = 1000;
    var error = el("p", "", "bad-text"); error.setAttribute("role", "alert");
    var submit = el("button", "Record decision", "primary"); submit.type = "submit";
    add(form, add(el("label", "Analyst name"), name), add(el("label", "Decision"), action),
        add(el("label", "Note (needed to override or to ask for information)"), note), error, submit);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var agrees = action.value === "Approved" && a.recommendation === "Approve" || action.value === "Declined" && a.recommendation === "Decline";
      if (!name.value.trim()) { error.textContent = "Enter the analyst's name."; return; }
      if (!agrees && !note.value.trim()) { error.textContent = "Add a note: this overrides the recommendation or asks for more information."; return; }
      var override = action.value === "Approved" && a.recommendation !== "Approve" || action.value === "Declined" && a.recommendation !== "Decline";
      state.reviews.push({ analyst: name.value.trim(), action: action.value, note: note.value.trim(), override: override,
                           recommended: LABEL[a.recommendation], at: new Date().toLocaleString("en-IN") });
      go(6, true);
    });
    card.append(form);
    if (state.reviews.length) {
      add(card, el("h3", "Review history"), table(["When", "Analyst", "Decision", "System said", "Note"],
        state.reviews.map(function (r) {
          return [r.at, r.analyst, r.action + (r.override ? " (override)" : "") + (r.stale ? " — out of date, application changed" : ""), r.recommended, r.note];
        })));
      add(card, el("p", "History is kept only while this page is open. Print the report to keep a copy.", "hint"));
    }
  }

  var SCREENS = [stepType, stepDetails, stepDocuments, stepChecks, stepRisk, stepReport, stepReview];

  function go(step, stay) {
    var focused = document.activeElement && document.activeElement.name;
    state.step = step;
    $("steps").replaceChildren.apply($("steps"), STEPS.map(function (label, i) {
      var b = button((i + 1) + ". " + label, function () { go(i); });
      b.disabled = i > 0 && !state.type;
      if (i === step) b.setAttribute("aria-current", "step");
      return add(el("li"), b);
    }));
    var card = $("screen");
    card.replaceChildren(el("h2", STEPS[step] + (state.type && step ? " · " + J.TYPES[state.type].label : "")));
    SCREENS[step](card);
    if (step > 0) {
      var nav = el("div", null, "actions nav-buttons");
      nav.append(button("Back", function () { go(step - 1); }));
      if (step < STEPS.length - 1) nav.append(button("Next: " + STEPS[step + 1], function () { go(step + 1); }, "primary"));
      card.append(nav);
    }
    if (stay && focused && card.querySelector("[name='" + focused + "']")) card.querySelector("[name='" + focused + "']").focus();
    else if (!stay) window.scrollTo(0, 0);
  }

  document.querySelectorAll("nav button").forEach(function (b) {
    b.addEventListener("click", function () {
      document.querySelectorAll("nav button").forEach(function (x) { x.removeAttribute("aria-current"); });
      b.setAttribute("aria-current", "page");
      ["assess", "batch", "about"].forEach(function (v) { $("view-" + v).hidden = v !== b.dataset.view; });
    });
  });

  go(0);
})();
