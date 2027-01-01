/* Borrower selection and the six-step assessment form. */
(function () {
  "use strict";

  var E = window.RiskEngine, D = window.Documents, J = window.Journeys, A = window.Assessment, S = window.Store, U = window.UI;
  var el = U.el, add = U.add, box = U.box, button = U.button;

  var STEPS = ["Borrower information", "Financial information", "Loan requirements", "Existing liabilities", "Supporting documents", "Review and submit"];

  var NAMES = {
    individual: "Individual", proprietorship: "Sole Proprietorship", partnership: "Partnership firm", llp: "LLP",
    company: "Company (private or public)", statutory: "Statutory company", trust: "Trust or cooperative society"
  };

  // Which step each question belongs to. Anything not listed is financial information.
  var BORROWER = ["name", "age", "employment", "yearsEmployed", "vintage", "partners", "partnerNames", "firmRegistered",
    "llpin", "companyKind", "cin", "directors", "directorNames", "act", "government", "guarantee", "rating",
    "entityKind", "regNumber", "officeBearers", "registeredMsme", "investment", "udyam"];
  var LOAN = ["loanType", "amount", "purpose", "tenure", "rate", "collateral"];
  var LIABILITIES = ["existingEmi", "totalDebt", "creditScore", "utilisation", "enquiries", "lates", "pastDefault"];

  function stepOf(key) {
    return BORROWER.indexOf(key) >= 0 ? 0 : LOAN.indexOf(key) >= 0 ? 2 : LIABILITIES.indexOf(key) >= 0 ? 3 : 1;
  }

  function visible(f, v) {
    if (f[0] === "collateral" && v.loanType === "personal") return false;
    if ((f[0] === "investment" || f[0] === "udyam") && v.registeredMsme === "no") return false;
    return true;
  }

  function fieldsFor(draft, step) {
    return A.fields(draft.type).filter(function (f) { return stepOf(f[0]) === step && visible(f, draft.values); });
  }

  /* ---------- starting an application ---------- */

  function hasWork() {
    var d = S.draft;
    if (!d) return false;
    var blank = A.blankValues(d.type);
    return Object.keys(d.docs).length > 0 || Object.keys(d.values).some(function (k) {
      return d.values[k] !== blank[k] && !(k === "registeredMsme");
    });
  }

  function replaceDraft(make) {
    function go() {
      window.AI.forget("draft");
      S.setDraft(make());
      location.hash = "#/assess/1";
    }
    if (hasWork()) U.confirm("Discard the unfinished application?", "The application you were filling in has not been submitted. Starting another one removes it.", "Discard and start", go);
    else go();
  }

  function start(type, preset) {
    replaceDraft(function () {
      return { id: null, type: type, values: Object.assign(A.blankValues(type), preset), docs: {} };
    });
  }

  function sampleDraft(type) {
    var s = J.SAMPLES[type], docs = {};
    Object.keys(s.docs).forEach(function (k) {
      docs[k] = D.analyseText(k, s.docs[k]);
      docs[k].name = "sample " + A.docLabel(k).toLowerCase();
    });
    return { id: null, type: type, values: Object.assign({}, s.values), docs: docs };
  }

  function loadSample(type) {
    replaceDraft(function () {
      var docs = J.SAMPLES[type].docs;
      Object.keys(docs).forEach(function (k) {
        window.AI.keep("draft", k, new File([docs[k]], "sample-" + k + (k === "bank" ? ".csv" : ".txt")));
      });
      return sampleDraft(type);
    });
  }

  function edit(id) {
    var app = S.find(id);
    if (!app) return;
    if (S.draft && S.draft.id === id) { location.hash = "#/assess/1"; return; }
    replaceDraft(function () { return { id: app.id, type: app.type, values: S.clone(app.values), docs: S.clone(app.docs) }; });
  }

  function typeCard(title, text, iconName, actions) {
    var c = box("type-card", box("type-icon", U.icon(iconName)), el("h3", title), el("p", text));
    c.append(actions);
    return c;
  }

  function startActions(type, preset, sample, sampleText) {
    var row = box("row", button("Start", function () { start(type, preset); }, "primary"));
    if (sample) row.append(button(sampleText || "Load sample", function () { loadSample(sample); }));
    return row;
  }

  function draftNotice(view) {
    var d = S.draft;
    if (!d || !hasWork()) return;
    view.append(U.alert("You have an unfinished application: " + NAMES[d.type] + (d.values.name ? ", " + d.values.name : "") + ".", "info",
      box("row", U.link("Resume", "#/assess/1", "btn"), button("Discard", function () {
        U.confirm("Discard the unfinished application?", "What you entered will be removed.", "Discard", function () { S.setDraft(null); window.Router.render(); });
      }))));
  }

  function selectPage(view) {
    draftNotice(view);
    view.append(box("type-grid",
      typeCard("Individual", "A salaried or self-employed person applying for a personal, home or vehicle loan.", "user",
        startActions("individual", {}, "individual")),
      typeCard("Sole Proprietorship", "A business owned by one person, assessed on business cash flow and the owner's record.", "store",
        startActions("proprietorship", {}, "proprietorship")),
      typeCard("MSME", "A micro, small or medium enterprise. Choose its legal structure on the next screen.", "factory",
        box("row", U.link("Start", "#/new/msme", "btn primary"), button("Load sample", function () { loadSample("partnership"); }))),
      typeCard("Private Limited Company", "A private limited company applying for a business or corporate loan. Public limited is also supported.", "building",
        startActions("company", {}, "company"))
    ));

    var other = U.panel("Other legal structures");
    [["partnership", "Two or more partners under a partnership deed."],
     ["llp", "A limited liability partnership."],
     ["statutory", "A corporation set up by an Act of Parliament or a State Legislature."],
     ["trust", "A registered trust or cooperative society."]].forEach(function (x) {
      other.append(box("list-row", box("grow", el("strong", NAMES[x[0]]), el("div", x[1], "muted")), startActions(x[0], {}, x[0])));
    });
    view.append(other);
    view.append(el("p", "To score many individuals at once, use bulk CSV assessment.", "muted"), U.link("Open bulk CSV assessment", "#/bulk", "btn"));
  }

  function msmePage(view) {
    var p = U.panel("Which legal structure is the enterprise?");
    p.append(el("p", "MSME is a size classification. The class (Micro, Small or Medium) is worked out from investment and turnover.", "muted"));
    ["proprietorship", "partnership", "llp", "company", "trust"].forEach(function (t) {
      var name = t === "company" ? "Private Limited Company" : NAMES[t];
      p.append(box("list-row", el("strong", name, "grow"), button("Start as MSME", function () { start(t, { registeredMsme: "yes" }); }, "primary")));
    });
    add(view, p, U.link("Back to borrower types", "#/new", "btn"));
  }

  /* ---------- the form ---------- */

  function save(draft) { S.setDraft(draft); }

  function control(draft, f) {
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
    input.value = draft.values[key] === undefined ? "" : draft.values[key];
    input.addEventListener("input", function () {
      draft.values[key] = input.value;
      if (key === "loanType") {
        var t = E.LOAN_TYPES[input.value];
        draft.values.rate = t.rate;
        if (!draft.values.tenure || draft.values.tenure > t.maxTenure) draft.values.tenure = t.maxTenure;
      }
      save(draft);
      if (key === "loanType" || key === "registeredMsme" || key === "guarantee") window.Router.render(true);
    });
    return add(el("label", null, "field"), el("span", f[1]), input);
  }

  /* Individuals can borrow for themselves or for a business they alone own. */
  function applyingAs(draft) {
    var select = el("select");
    select.name = "applyingAs";
    [["individual", "A personal, home or vehicle loan"], ["proprietorship", "A business loan, as a sole proprietor"]].forEach(function (o) {
      var op = el("option", o[1]); op.value = o[0]; select.append(op);
    });
    select.value = draft.type;
    select.addEventListener("change", function () {
      var old = draft.values;
      var values = A.blankValues(select.value);
      ["name", "amount", "purpose", "existingEmi", "lates", "pastDefault"].forEach(function (k) { values[k] = old[k]; });
      save({ id: draft.id, type: select.value, values: values, docs: {} });
      window.Router.render(true);
    });
    return add(el("label", null, "field narrow"), el("span", "Applying for"), select);
  }

  function stepFields(card, draft, step) {
    if (step === 0 && (draft.type === "individual" || draft.type === "proprietorship")) card.append(applyingAs(draft));
    var fields = fieldsFor(draft, step);
    var grid = box("form-grid");
    fields.forEach(function (f) { grid.append(control(draft, f)); });
    if (fields.length) card.append(grid);
    else card.append(el("p", "Nothing is needed here for this borrower type.", "muted"));
  }

  function stepDocuments(card, draft) {
    card.append(el("p", "Bank statements must be CSV. Other documents can be text-based PDF, TXT or CSV. Scans and photos are recorded but not read. Files stay in your browser; only the figures read from them are saved.", "muted"));
    A.requiredDocs(draft).forEach(function (k) {
      var doc = draft.docs[k];
      var input = el("input");
      input.type = "file";
      input.name = "file-" + k;
      input.accept = ".csv,.txt,.pdf,image/*";
      var status = box("doc-status");
      if (!doc) status.append(U.badge("Missing"));
      else {
        status.append(U.badge(doc.proof ? "Received" : doc.status === "read" ? "Read" : "Not read"), el("span", doc.name));
        if (doc.status !== "read" || doc.proof) status.append(el("div", doc.notes.join(" "), "muted"));
      }
      input.addEventListener("change", function () {
        var file = input.files[0];
        if (!file) return;
        status.replaceChildren(el("span", null, "spinner"), el("span", "Reading " + file.name + "…"));
        status.setAttribute("role", "status");
        var type = draft.type;
        D.readFile(k, file).then(function (result) {
          var current = S.draft;
          if (!current || current.type !== type || current.id !== draft.id) return;
          current.docs[k] = result;
          window.AI.keep(current.id || "draft", k, file);
          save(current);
          if (location.hash === "#/assess/5") window.Router.render(true);
          U.toast(result.status === "read" ? A.docLabel(k) + " added." : A.docLabel(k) + " added, but it could not be read.");
        });
      });
      var row = box("doc-row", add(el("label", null, "field grow"), el("span", D.TYPES[k].label), input), status);
      if (doc) row.append(button("Remove", function () { delete draft.docs[k]; window.AI.drop(draft.id || "draft", k); save(draft); window.Router.render(true); }));
      card.append(row);
    });
  }

  function display(f, value) {
    if (value === "" || value === undefined || value === null) return "Not given";
    if (f[2] === "select") {
      var hit = f[3].options.filter(function (o) { return o[0] === value; })[0];
      return hit ? hit[1] : String(value);
    }
    if (f[2] === "money") return isFinite(Number(value)) ? E.inr(Number(value)) : String(value);
    return String(value);
  }

  function stepReview(card, draft) {
    var a = A.assess(draft), checks = A.documentChecks(draft);
    if (a.errors.length) card.append(U.alert("Complete these before submitting:", "bad", U.list(a.errors)));
    [0, 1, 2, 3].forEach(function (step) {
      var fields = fieldsFor(draft, step);
      if (!fields.length) return;
      var dl = el("dl", null, "facts");
      fields.forEach(function (f) {
        dl.append(box(null, el("dt", f[1].replace(" (₹)", "")), el("dd", display(f, draft.values[f[0]]))));
      });
      add(card, box("section-head", el("h3", STEPS[step]), U.link("Edit", "#/assess/" + (step + 1))), dl);
    });
    card.append(box("section-head", el("h3", "Supporting documents"), U.link("Edit", "#/assess/5")));
    window.Results.checkSummary(card, checks);
  }

  function formPage(view, step) {
    var draft = S.draft;
    if (!draft) {
      view.append(U.emptyState("No application in progress", "Choose a borrower type to begin.", U.link("Choose borrower type", "#/new", "btn primary")));
      return;
    }
    var errors = A.assess(draft).errors;

    var progress = el("ol", null, "progress");
    progress.setAttribute("aria-label", "Progress");
    STEPS.forEach(function (label, i) {
      var a = U.link("", "#/assess/" + (i + 1), i === step ? "current" : i < step ? "done" : "");
      add(a, el("span", String(i + 1), "dot"), el("span", label, "step-name"));
      if (i === step) a.setAttribute("aria-current", "step");
      progress.append(add(el("li"), a));
    });
    var card = U.panel(STEPS[step]);
    card.querySelector(".panel-head").append(box("row", U.badge(NAMES[draft.type], "info"), draft.id ? U.badge("Editing " + S.find(draft.id).ref, "warn") : null));

    if (step < 4) stepFields(card, draft, step);
    else if (step === 4) stepDocuments(card, draft);
    else stepReview(card, draft);

    var nav = box("form-nav");
    nav.append(step ? U.link("Back", "#/assess/" + step, "btn") : U.link("Change borrower type", "#/new", "btn"));
    if (step < 5) nav.append(U.link("Next: " + STEPS[step + 1], "#/assess/" + (step + 2), "btn primary"));
    else {
      var submit = button(draft.id ? "Save and reassess" : "Submit for assessment", function () {
        submit.disabled = true;
        var app = S.submit(draft);
        window.AI.move("draft", app.id);
        U.toast(app.ref + " saved. Assessment ready.");
        location.hash = "#/app/" + app.id;
      }, "primary");
      submit.disabled = errors.length > 0;
      nav.append(submit);
    }
    card.append(nav);
    add(view, progress, card);
  }

  window.Wizard = {
    STEPS: STEPS, NAMES: NAMES, selectPage: selectPage, msmePage: msmePage, formPage: formPage,
    edit: edit, sampleDraft: sampleDraft
  };
})();
