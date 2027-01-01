/* One application's assessment, credit report and analyst review. */
(function () {
  "use strict";

  var E = window.RiskEngine, A = window.Assessment, S = window.Store, U = window.UI, J = window.Journeys;
  var el = U.el, add = U.add, box = U.box, button = U.button;

  function typeName(app) { return J.TYPES[app.type].label; }

  function extracted(app) {
    var found = [];
    Object.keys(app.docs).forEach(function (k) {
      var doc = app.docs[k], source = A.docLabel(k);
      Object.keys(doc.values).forEach(function (key) {
        var v = doc.values[key];
        found.push({ doc: k, source: source, item: v.label, value: E.inr(v.value), ref: v.line ? "Line " + v.line + ": " + v.text : doc.name });
      });
      if (doc.udyam) found.push({ doc: k, source: source, item: "Udyam number", value: doc.udyam, ref: doc.udyamLine ? "Line " + doc.udyamLine : doc.name });
      if (doc.bank) {
        var b = doc.bank;
        var ref = doc.name + (b.rows ? ", " + b.rows + " rows, " + b.from + " to " + b.to : "");
        [["Months covered", String(b.months)], ["Average monthly credits", E.inr(b.avgCredits)], ["Average monthly debits", E.inr(b.avgDebits)],
         ["Average monthly EMIs", E.inr(b.avgEmi)], ["Average balance", b.avgBalance === null ? "Not given" : E.inr(b.avgBalance)],
         ["Bounced payments", String(b.bounces)]].forEach(function (x) { found.push({ doc: k, source: source, item: x[0], value: x[1], ref: ref }); });
      }
    });
    return found;
  }

  function checkSummary(parent, checks) {
    function block(title, items, empty, cls) {
      add(parent, el("h4", title), items.length ? U.list(items, cls) : el("p", empty, "muted"));
    }
    block("Missing documents", checks.missing, "All required documents are uploaded.", "plain bad-text");
    block("Flags and mismatches", checks.flags, "No inconsistencies found in what could be read.", "plain bad-text");
    if (checks.unread.length) block("Check by hand", checks.unread, "");
    if (checks.notes.length) block("Notes", checks.notes, "");
    block("Figures that agree", checks.matches, "Nothing to compare yet.");
  }

  function factorList(factors) {
    var biggest = Math.max.apply(null, factors.map(function (f) { return Math.abs(f.effect); }).concat(0.5));
    var ul = el("ul", null, "factors");
    factors.forEach(function (f) {
      var direction = f.effect > 0.02 ? "raises risk" : f.effect < -0.02 ? "lowers risk" : "neutral";
      var row = box("factor-head", el("strong", f.label), el("span", f.value + " · " + direction, "muted"));
      var bar = box("bar " + (f.effect > 0 ? "up" : "down"));
      bar.style.width = (Math.abs(f.effect) / biggest * 50) + "%";
      var track = box("track", bar);
      track.setAttribute("aria-hidden", "true");
      ul.append(add(el("li"), row, track, el("div", f.text, "muted small")));
    });
    return ul;
  }

  function ratioTable(a) {
    return U.table(["Measure", "Value", "Comfortable level", "Status"],
      a.result.ratios.map(function (x) { return [x.label, x.value, x.benchmark, U.badge(x.ok ? "Within" : "Outside")]; }), "Financial ratios");
  }

  function headline(a) {
    return box("stats",
      U.stat("Risk grade", a.result.grade, A.CATEGORY[a.result.grade] + " risk", { good: "good", warn: "warn", bad: "bad" }[/[AB]/.test(a.result.grade) ? "good" : a.result.grade === "C" ? "warn" : "bad"]),
      U.stat("Default probability", (a.result.pd * 100).toFixed(1) + "%", "Illustrative, not validated"),
      U.stat("New monthly EMI", E.inr(a.result.metrics.emi), "On " + E.inr(a.data.amount) + " requested"),
      U.stat("Largest amount meeting scorecard", a.max ? E.inr(a.max) : "None", a.msme ? "MSME class: " + a.msme : "MSME: not applicable"));
  }

  var TONE = { Approve: "good", "Manual review": "warn", Decline: "bad" };
  function recommendation(a) {
    return box("recommendation " + TONE[a.recommendation],
      el("div", "System recommendation", "small"), el("div", A.LABEL[a.recommendation], "recommendation-text"),
      a.holds.length ? el("div", "Approval cannot be recommended yet where " + a.holds.join(", and ") + ".", "small") : null);
  }

  function indicators(a) {
    var items = [];
    a.result.breaches.forEach(function (t) { items.push(["bad", "Policy rule broken", t]); });
    a.checks.flags.forEach(function (t) { items.push(["bad", "Document flag", t]); });
    a.result.ratios.filter(function (x) { return !x.ok; }).forEach(function (x) { items.push(["warn", "Ratio outside level", x.label + ": " + x.value + " (comfortable: " + x.benchmark + ")"]); });
    if (a.result.thinFile) items.push(["warn", "Thin file", "No credit history, so it cannot be approved automatically."]);
    if (!items.length) return el("p", "No risk indicators raised.", "muted");
    var ul = el("ul", null, "indicators");
    items.forEach(function (i) { ul.append(add(el("li"), U.badge(i[1], i[0]), el("span", i[2]))); });
    return ul;
  }

  function documentStatus(app) {
    var rows = A.requiredDocs(app).map(function (k) {
      var doc = app.docs[k];
      var status = !doc ? "Missing" : doc.proof ? "Received" : doc.status === "read" ? "Read" : "Not read";
      return [A.docLabel(k), U.badge(status), doc ? doc.name : "Not uploaded"];
    });
    return U.table(["Document", "Status", "File"], rows, "Document verification status");
  }

  function explanation(app, a) {
    var up = a.result.factors.filter(function (f) { return f.effect > 0.1; }).slice(0, 4);
    var down = a.result.factors.filter(function (f) { return f.effect < -0.1; }).slice(0, 4);
    var say = function (f) { return f.label + " (" + f.value + "): " + f.text; };
    return box("two-col",
      box(null, el("h3", "Main risk factors"), up.length ? U.list(up.map(say)) : el("p", "No major risk factors.", "muted")),
      box(null, el("h3", "Strengths"), down.length ? U.list(down.map(say)) : el("p", "No clear strengths.", "muted")));
  }

  function history(app) {
    if (!app.reviews.length) return el("p", "No analyst decision has been recorded.", "muted");
    return U.table(["When", "Analyst", "Decision", "System said", "Note"], app.reviews.map(function (r) {
      return [r.at, r.analyst, r.action + (r.override ? " (override)" : "") + (r.stale ? " (out of date, application changed)" : ""), r.recommended, r.note || "None"];
    }), "Decision history");
  }

  function assessmentTab(view, app, a) {
    add(view, recommendation(a), headline(a), window.AI.panel(app, a));
    var p = U.panel("Risk indicators"); p.append(indicators(a)); view.append(p);
    var f = U.panel("Financial ratios"); f.append(ratioTable(a)); view.append(f);
    var k = U.panel("Key risk factors");
    add(k, el("p", "Bars to the right raise the estimated risk; bars to the left lower it.", "muted"), factorList(a.result.factors));
    view.append(k);
    var x = U.panel("Assessment explanation"); x.append(explanation(app, a)); view.append(x);
    var d = U.panel("Document verification status", U.link("Open in Document Intelligence", "#/documents/" + app.id));
    d.append(documentStatus(app));
    view.append(d);
    var h = U.panel("Analyst decision history", U.link("Review this application", "#/app/" + app.id + "/review"));
    h.append(history(app));
    view.append(h);
  }

  function reportTab(view, app, a) {
    var d = a.data, review = S.latestReview(app);
    var p = U.panel("Credit report " + app.ref, button("Print or save as PDF", function () { window.print(); }, "primary no-print"));
    p.classList.add("report");
    add(p, el("h3", "Application"), U.table(["Item", "Detail"], [
      ["Borrower", d.name || "Not named"], ["Borrower type", typeName(app) + (a.msme ? " (MSME: " + a.msme + ")" : "")],
      ["Loan requested", E.inr(d.amount) + " over " + d.tenure + " months at " + d.rate + "%"], ["Purpose", d.purpose || "Not stated"],
      ["Report date", new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })],
      ["Status", review ? review.action + " — " + review.analyst : "Awaiting analyst review. This is not a lending decision."]
    ]));
    add(p, el("h3", "System recommendation"), recommendation(a), headline(a), explanation(app, a), window.AI.reportSection(app, a));
    if (a.result.breaches.length) add(p, el("h3", "Policy rules broken"), U.list(a.result.breaches, "plain bad-text"));
    add(p, el("h3", "Supporting evidence"), ratioTable(a));
    var evidence = a.checks.flags.concat(a.checks.missing.map(function (m) { return "Missing: " + m + "."; }), a.checks.unread, a.checks.matches, a.checks.notes);
    add(p, evidence.length ? U.list(evidence) : el("p", "No document evidence.", "muted"));
    p.append(el("p", "Ratios and factors come from figures entered in the application; the lines above show which were compared with documents. Default probability is illustrative: the scorecard weights are set by hand.", "muted"));
    add(p, el("h3", "Suggested next steps"), U.list(A.nextSteps(app, a)));
    if (review && review.note) add(p, el("h3", "Analyst note"), el("p", review.note));
    view.append(p);
  }

  function reviewTab(view, app, a) {
    view.append(recommendation(a));
    var second = window.AI.recommendation(app, a);
    if (second) view.append(U.alert("Claude's second opinion: " + second + ".", "info", U.link("Read its reasons", "#/app/" + app.id)));
    var p = U.panel("Record a decision");
    p.append(el("p", "Grade " + a.result.grade + ", default probability " + (a.result.pd * 100).toFixed(1) + "% (illustrative). Current status: " + S.statusOf(app) + ".", "muted"));
    var form = el("form", null, "form-grid single");
    var name = el("input"); name.type = "text"; name.maxLength = 60; name.name = "analyst"; name.value = S.analyst;
    var action = el("select"); action.name = "action";
    ["Approved", "Declined", "More information requested"].forEach(function (x) { action.append(el("option", x)); });
    action.value = a.recommendation === "Approve" ? "Approved" : a.recommendation === "Decline" ? "Declined" : "More information requested";
    var note = el("textarea"); note.rows = 4; note.maxLength = 1000; note.name = "note";
    var error = el("p", "", "bad-text"); error.setAttribute("role", "alert");
    var submit = el("button", "Record decision", "btn primary"); submit.type = "submit";
    add(form, add(el("label", null, "field"), el("span", "Analyst name"), name), add(el("label", null, "field"), el("span", "Decision"), action),
        add(el("label", null, "field"), el("span", "Note (needed to override or to ask for information)"), note), error, box(null, submit));
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var agrees = action.value === "Approved" && a.recommendation === "Approve" || action.value === "Declined" && a.recommendation === "Decline";
      if (!name.value.trim()) { error.textContent = "Enter the analyst's name."; name.focus(); return; }
      if (!agrees && !note.value.trim()) { error.textContent = "Add a note: this overrides the recommendation or asks for more information."; note.focus(); return; }
      var override = action.value === "Approved" && a.recommendation !== "Approve" || action.value === "Declined" && a.recommendation !== "Decline";
      S.addReview(app.id, { analyst: name.value.trim(), action: action.value, note: note.value.trim(), override: override,
                            recommended: A.LABEL[a.recommendation], at: new Date().toLocaleString("en-IN") });
      window.Router.render();
      U.toast("Decision recorded for " + app.ref + ".");
    });
    p.append(form);
    view.append(p);
    var h = U.panel("Decision history"); h.append(history(app)); view.append(h);
  }

  function page(view, id, tab) {
    var app = S.find(id);
    if (!app) {
      view.append(U.emptyState("Application not found", "It may have been deleted.", U.link("See all applications", "#/applications", "btn primary")));
      return;
    }
    var a = A.assess(app);
    var top = box("app-head",
      box("grow", el("h2", app.values.name || "Not named"),
          el("div", app.ref + " · " + typeName(app) + " · submitted " + U.when(app.createdAt), "muted")),
      box("row no-print", app.sample ? U.badge("Sample") : null, U.badge(S.statusOf(app)),
          button("Edit application", function () { window.Wizard.edit(app.id); }),
          button("Delete", function () {
            U.confirm("Delete " + app.ref + "?", "The application and its decision history are removed from this browser. This cannot be undone.", "Delete", function () {
              S.remove(app.id);
              location.hash = "#/applications";
              U.toast(app.ref + " deleted.");
            });
          })));
    view.append(top);

    var tabs = el("nav", null, "tabs no-print");
    tabs.setAttribute("aria-label", "Application views");
    [["", "Assessment"], ["report", "Credit report"], ["review", "Analyst review"]].forEach(function (t) {
      var l = U.link(t[1], "#/app/" + app.id + (t[0] ? "/" + t[0] : ""));
      if ((tab || "") === t[0]) l.setAttribute("aria-current", "page");
      tabs.append(l);
    });
    view.append(tabs);

    if (a.errors.length) {
      view.append(U.alert("This application can no longer be assessed. Edit it and fix:", "bad", U.list(a.errors)));
      return;
    }
    if (tab === "report") reportTab(view, app, a);
    else if (tab === "review") reviewTab(view, app, a);
    else assessmentTab(view, app, a);
  }

  window.Results = { page: page, checkSummary: checkSummary, extracted: extracted, typeName: typeName };
})();
