/* Overview, applications, document intelligence, analytics, review queue,
   reports and settings. Every number here is counted from saved applications. */
(function () {
  "use strict";

  var E = window.RiskEngine, A = window.Assessment, S = window.Store, U = window.UI, J = window.Journeys;
  var W = window.Wizard, R = window.Results;
  var el = U.el, add = U.add, box = U.box, button = U.button;

  /* Each saved application with its current assessment. */
  function assessed() {
    return S.apps.map(function (app) {
      var a = A.assess(app);
      return { app: app, a: a.errors.length ? null : a, status: S.statusOf(app) };
    });
  }

  function isHigh(x) { return x.a && (x.a.result.grade === "D" || x.a.result.grade === "E"); }

  function loadSamples() {
    var have = S.apps.filter(function (a) { return a.sample; }).map(function (a) { return a.type; });
    var added = Object.keys(J.SAMPLES).filter(function (t) { return have.indexOf(t) < 0; });
    added.forEach(function (t) { S.submit(W.sampleDraft(t), true); });
    window.Router.render();
    U.toast(added.length ? added.length + " sample applications added." : "The samples are already loaded.");
  }

  function noApps(view, title) {
    view.append(U.emptyState(title || "No applications yet",
      "Nothing is shown until there are real entries. Start an assessment, or load the fictional samples to explore.",
      box("row center", U.link("New assessment", "#/new", "btn primary"), button("Load sample applications", loadSamples))));
  }

  function sampleNote(view) {
    var n = S.apps.filter(function (a) { return a.sample; }).length;
    if (n) view.append(U.alert("These figures include " + n + " fictional sample application(s). Remove them in Settings.", "info"));
  }

  function appLink(app) { return U.link(app.ref, "#/app/" + app.id, "ref"); }
  function borrower(app) { return box(null, el("div", app.values.name || "Not named"), app.sample ? U.badge("Sample") : null); }
  function grade(x) { return x.a ? U.badge(x.a.result.grade) : U.badge("Incomplete", "warn"); }
  function amount(app) { return E.inr(Number(app.values.amount) || 0); }
  function recommended(x) { return x.a ? U.badge(A.LABEL[x.a.recommendation]) : "Incomplete"; }

  function appTable(rows, caption) {
    return U.table(["Reference", "Borrower", "Type", "Amount", "Grade", "Recommendation", "Status"], rows.map(function (x) {
      return [appLink(x.app), borrower(x.app), R.typeName(x.app), amount(x.app), grade(x), recommended(x), U.badge(x.status)];
    }), caption);
  }

  /* ---------- overview ---------- */

  var GRADES = [["A", "good"], ["B", "good"], ["C", "warn"], ["D", "bad"], ["E", "bad"]];

  function gradeChart(all) {
    return U.barChart(GRADES.map(function (g) {
      return { label: "Grade " + g[0] + " · " + A.CATEGORY[g[0]], tone: g[1], value: all.filter(function (x) { return x.a && x.a.result.grade === g[0]; }).length };
    }), "Applications by risk grade");
  }

  function categoryChart(all) {
    return U.barChart(Object.keys(W.NAMES).map(function (t) {
      return { label: W.NAMES[t], value: all.filter(function (x) { return x.app.type === t; }).length };
    }).filter(function (r) { return r.value; }), "Applications by borrower category");
  }

  function activityList(items) {
    if (!items.length) return el("p", "No activity yet.", "muted");
    var ul = el("ul", null, "activity");
    items.forEach(function (x) {
      var who = x.app && S.find(x.app) ? U.link(x.ref, "#/app/" + x.app, "ref") : x.ref ? el("span", x.ref) : null;
      ul.append(add(el("li"), box(null, who, who ? " " : null, el("span", x.text)), el("div", U.when(x.at), "muted small")));
    });
    return ul;
  }

  function overview(view) {
    var all = assessed();
    sampleNote(view);
    view.append(box("stats",
      U.stat("Total applications", String(all.length), "Submitted in this browser"),
      U.stat("Awaiting review", String(all.filter(function (x) { return !S.isCompleted(x.app); }).length), "Includes requests for information", "warn"),
      U.stat("Completed assessments", String(all.filter(function (x) { return S.isCompleted(x.app); }).length), "Approved or declined by an analyst", "good"),
      U.stat("High-risk applications", String(all.filter(isHigh).length), "Grade D or E", "bad")));
    if (!all.length) return noApps(view);

    var recent = U.panel("Recent applications", U.link("View all", "#/applications"));
    recent.append(appTable(all.slice(0, 6), "Recent applications"));
    view.append(recent);

    var risk = U.panel("Risk distribution"); risk.append(gradeChart(all));
    var cat = U.panel("Borrower categories"); cat.append(categoryChart(all));
    var act = U.panel("Recent activity"); act.append(activityList(S.activity.slice(0, 8)));
    view.append(box("dash-grid", risk, cat, act));
  }

  /* ---------- applications ---------- */

  var filter = { text: "", status: "" };

  function applications(view) {
    var all = assessed();
    var draft = S.draft;
    if (draft) view.append(U.alert("An application is in progress and not yet submitted.", "info", box("row", U.link("Resume", "#/assess/1", "btn"))));
    if (!all.length) return noApps(view);

    var search = el("input"); search.type = "search"; search.value = filter.text; search.name = "search";
    var status = el("select"); status.name = "status";
    [["", "All statuses"], ["Awaiting review"], ["More information"], ["Approved"], ["Declined"]].forEach(function (o) {
      var op = el("option", o[1] || o[0]); op.value = o[0]; status.append(op);
    });
    status.value = filter.status;

    var results = box(null);
    function show() {
      filter.text = search.value; filter.status = status.value;
      var q = filter.text.trim().toLowerCase();
      var rows = all.filter(function (x) {
        return (!filter.status || x.status === filter.status) &&
               (!q || (x.app.ref + " " + (x.app.values.name || "") + " " + R.typeName(x.app)).toLowerCase().indexOf(q) >= 0);
      });
      results.replaceChildren(rows.length ? appTable(rows, "Applications") : U.emptyState("No matches", "Change the search or status filter."));
    }
    search.addEventListener("input", show);
    status.addEventListener("change", show);
    var p = U.panel("All applications", box("row", U.link("Bulk CSV", "#/bulk", "btn"), U.link("New assessment", "#/new", "btn primary")));
    add(p, box("filters", add(el("label", null, "field grow"), el("span", "Search by reference, name or type"), search),
                          add(el("label", null, "field"), el("span", "Status"), status)), results);
    show();
    view.append(p);
  }

  /* ---------- document intelligence ---------- */

  function documents(view, id) {
    var sources = S.apps.map(function (a) { return { key: a.id, label: a.ref + " · " + (a.values.name || "Not named"), app: a }; });
    if (S.draft) sources.unshift({ key: "draft", label: "Unsubmitted draft" + (S.draft.values.name ? " · " + S.draft.values.name : ""), app: S.draft });
    view.append(el("p", "Figures are found by matching labels in CSV, text and text-based PDF files. These checks do not use AI, and they do not read scans. The optional AI assessment on an application can. Confirm values against the originals.", "muted"));
    if (!sources.length) return noApps(view, "No documents yet");

    var current = sources.filter(function (s) { return s.key === id; })[0] || sources[0];
    var pickApp = el("select"); pickApp.name = "application";
    sources.forEach(function (s) { var o = el("option", s.label); o.value = s.key; pickApp.append(o); });
    pickApp.value = current.key;
    pickApp.addEventListener("change", function () { location.hash = "#/documents/" + pickApp.value; });
    view.append(add(el("label", null, "field narrow"), el("span", "Application"), pickApp));

    var app = current.app, checks = A.documentChecks(app), required = A.requiredDocs(app);
    var found = R.extracted(app);
    view.append(box("stats",
      U.stat("Documents received", required.filter(function (k) { return app.docs[k]; }).length + " of " + required.length, "Required for " + R.typeName(app)),
      U.stat("Missing", String(checks.missing.length), null, checks.missing.length ? "bad" : "good"),
      U.stat("Flags and mismatches", String(checks.flags.length), null, checks.flags.length ? "bad" : "good"),
      U.stat("To check by hand", String(checks.unread.length), null, checks.unread.length ? "warn" : "good")));

    var list = U.panel("Documents", current.key === "draft" ? U.link("Add or replace documents", "#/assess/5", "btn") :
      button("Add or replace documents", function () { W.edit(app.id); }));
    list.append(U.table(["Document", "Type", "Processing status", "Notes"], required.map(function (k) {
      var doc = app.docs[k];
      var status = !doc ? "Missing" : doc.proof ? "Received" : doc.status === "read" ? "Read" : "Not read";
      var kind = window.Documents.TYPES[k];
      return [box(null, el("strong", A.docLabel(k)), el("div", doc ? doc.name : "Not uploaded", "muted small")),
              kind.bank ? "Bank statement" : kind.proof ? "Legal or supporting paper" : kind.udyam ? "Certificate" : "Financial document",
              U.badge(status), doc && doc.notes.length ? doc.notes.join(" ") : "None"];
    }), "Documents and processing status"));
    view.append(list);

    var cmp = U.panel("Declared against extracted");
    cmp.append(checks.comparisons.length ? U.table(["Item", "Declared", "Extracted", "Result", "Source reference"], checks.comparisons.map(function (c) {
      return [c.what, E.inr(c.declared), E.inr(c.found),
              box(null, U.badge(c.mismatch ? "Mismatch" : "Match"), c.mismatch ? el("div", Math.round(c.gap * 100) + "% apart", "muted small") : null),
              box(null, el("div", A.docLabel(c.doc)), el("div", c.ref || "Not recorded", "muted small"))];
    }), "Declared against extracted values") : el("p", "Nothing to compare yet.", "muted"));
    view.append(cmp);

    var missing = U.panel("Missing information and flags");
    var items = checks.missing.map(function (m) { return "Missing document: " + m + "."; })
      .concat(A.validate(app).errors, checks.flags, checks.unread);
    missing.append(items.length ? U.list(items) : el("p", "Nothing is missing or flagged.", "muted"));
    view.append(missing);

    var all = U.panel("Extracted values");
    all.append(found.length ? U.table(["Document", "Item", "Value", "Source reference"], found.map(function (f) {
      return [f.source, f.item, f.value, f.ref];
    }), "Extracted values") : el("p", "Nothing extracted yet.", "muted"));
    view.append(all);
  }

  /* ---------- risk analytics ---------- */

  function tally(list) {
    var count = {};
    list.forEach(function (k) { count[k] = (count[k] || 0) + 1; });
    return Object.keys(count).map(function (k) { return { label: k, value: count[k] }; })
      .sort(function (a, b) { return b.value - a.value; });
  }

  function analytics(view) {
    var all = assessed().filter(function (x) { return x.a; });
    sampleNote(view);
    if (!all.length) return noApps(view, "Nothing to analyse yet");
    function chart(title, node, note) {
      var p = U.panel(title);
      if (note) p.append(el("p", note, "muted small"));
      p.append(node);
      return p;
    }
    var rec = U.barChart([["Approve", "good"], ["Manual review", "warn"], ["Decline", "bad"]].map(function (r) {
      return { label: A.LABEL[r[0]], tone: r[1], value: all.filter(function (x) { return x.a.recommendation === r[0]; }).length };
    }), "System recommendations");

    var byType = Object.keys(W.NAMES).map(function (t) {
      var these = all.filter(function (x) { return x.app.type === t; });
      if (!these.length) return null;
      var mean = these.reduce(function (s, x) { return s + x.a.result.pd; }, 0) / these.length * 100;
      return { label: W.NAMES[t] + " (" + these.length + ")", value: mean, display: mean.toFixed(1) + "%" };
    }).filter(Boolean);

    var raising = [].concat.apply([], all.map(function (x) {
      return x.a.result.factors.filter(function (f) { return f.effect > 0.1; }).map(function (f) { return f.label; });
    }));
    var outside = [].concat.apply([], all.map(function (x) {
      return x.a.result.ratios.filter(function (r) { return !r.ok; }).map(function (r) { return r.label; });
    }));
    function orNone(rows, label) { return rows.length ? U.barChart(rows.slice(0, 8), label) : el("p", "None so far.", "muted"); }

    view.append(box("two-col",
      chart("Risk distribution", gradeChart(all)),
      chart("System recommendations", rec),
      chart("Borrower categories", categoryChart(all)),
      chart("Average default probability", U.barChart(byType, "Average default probability by borrower type"), "Illustrative. Number of applications in brackets."),
      chart("Most common risk factors", orNone(tally(raising), "Factors raising risk"), "Applications in which the factor raises risk."),
      chart("Ratios outside comfortable level", orNone(tally(outside), "Ratios outside level"), "Applications outside the level.")));
  }

  /* ---------- analyst review queue ---------- */

  function review(view) {
    var waiting = assessed().filter(function (x) { return !S.isCompleted(x.app); });
    var decided = assessed().filter(function (x) { return S.isCompleted(x.app); });
    if (!S.apps.length) return noApps(view, "Nothing to review");
    var q = U.panel("Awaiting decision (" + waiting.length + ")");
    q.append(waiting.length ? U.table(["Reference", "Borrower", "Grade", "Recommendation", "Status", "Action"], waiting.map(function (x) {
      return [appLink(x.app), borrower(x.app), grade(x), recommended(x), U.badge(x.status), U.link("Review", "#/app/" + x.app.id + "/review", "btn")];
    }), "Applications awaiting a decision") : el("p", "Every application has a decision.", "muted"));
    view.append(q);
    var d = U.panel("Decided (" + decided.length + ")");
    d.append(decided.length ? U.table(["Reference", "Borrower", "Decision", "Analyst", "When"], decided.map(function (x) {
      var r = S.latestReview(x.app);
      return [appLink(x.app), borrower(x.app), box("row", U.badge(x.status), r.override ? U.badge("Override", "warn") : null), r.analyst, r.at];
    }), "Decided applications") : el("p", "No decisions recorded yet.", "muted"));
    view.append(d);
  }

  /* ---------- reports ---------- */

  function exportSummary() {
    var rows = [["reference", "name", "borrowerType", "amount", "illustrativeDefaultPercent", "grade", "recommendation", "status", "analyst", "sample"]];
    assessed().forEach(function (x) {
      var r = S.latestReview(x.app);
      rows.push([x.app.ref, x.app.values.name || "", R.typeName(x.app), x.app.values.amount,
        x.a ? (x.a.result.pd * 100).toFixed(1) : "", x.a ? x.a.result.grade : "", x.a ? A.LABEL[x.a.recommendation] : "",
        x.status, r ? r.analyst : "", x.app.sample ? "yes" : "no"]);
    });
    window.Csv.download("applications.csv", window.Csv.toCsv(rows));
    U.toast("Summary downloaded.");
  }

  function reports(view) {
    var all = assessed();
    if (!all.length) return noApps(view, "No reports yet");
    var p = U.panel("Credit reports", button("Download summary (CSV)", exportSummary, "primary"));
    p.append(U.table(["Reference", "Borrower", "Type", "Grade", "Status", "Report"], all.map(function (x) {
      return [appLink(x.app), borrower(x.app), R.typeName(x.app), grade(x), U.badge(x.status), U.link("Open report", "#/app/" + x.app.id + "/report", "btn")];
    }), "Credit reports"));
    view.append(p);
  }

  /* ---------- settings ---------- */

  function settings(view) {
    var pref = U.panel("Preferences");
    var theme = el("select"); theme.name = "theme";
    [["system", "Same as this device"], ["light", "Light"], ["dark", "Dark"]].forEach(function (o) { var op = el("option", o[1]); op.value = o[0]; theme.append(op); });
    theme.value = S.theme;
    theme.addEventListener("change", function () { S.setTheme(theme.value); window.Router.applyTheme(); });
    var name = el("input"); name.type = "text"; name.maxLength = 60; name.value = S.analyst; name.name = "analystName";
    name.addEventListener("change", function () { S.setAnalyst(name.value.trim()); U.toast("Analyst name saved."); });
    add(pref, box("form-grid single", add(el("label", null, "field"), el("span", "Appearance"), theme),
                                      add(el("label", null, "field"), el("span", "Default analyst name"), name)));
    view.append(pref, window.AI.settingsPanel());

    var data = U.panel("Data");
    data.append(el("p", "Applications are saved in this browser only. Nothing is sent anywhere unless you ask for an AI assessment. Anyone using this browser profile can see them. Do not enter real personal data.", "muted"));
    data.append(box("row", button("Load sample applications", loadSamples),
      button("Remove samples", function () {
        var n = S.apps.filter(function (a) { return a.sample; });
        n.forEach(function (a) { S.remove(a.id); });
        window.Router.render();
        U.toast(n.length + " sample application(s) removed.");
      }),
      button("Delete all data", function () {
        U.confirm("Delete all data?", S.apps.length + " application(s), any draft and the decision history are removed from this browser. This cannot be undone.", "Delete everything", function () {
          S.clear();
          window.Router.render();
          U.toast("All data deleted.");
        });
      }, "danger")));
    view.append(data);

    view.append(document.getElementById("about-content").content.cloneNode(true));
  }

  window.Pages = {
    overview: overview, applications: applications, documents: documents, analytics: analytics,
    review: review, reports: reports, settings: settings
  };
})();
