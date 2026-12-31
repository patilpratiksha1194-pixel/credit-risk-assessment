/* Screen behaviour: form, results, CSV batch. Scoring lives in engine.js. */
(function () {
  "use strict";

  var E = window.RiskEngine;
  var $ = function (id) { return document.getElementById(id); };
  var form = $("form");

  var COLUMNS = ["name", "age", "employment", "yearsEmployed", "income", "existingEmi", "loanType", "amount",
                 "tenure", "rate", "collateral", "creditScore", "utilisation", "lates", "enquiries", "pastDefault"];

  // All sample borrowers are fictional.
  var SAMPLES = [
    ["Asha (sample)", 34, "salaried", 8, 140000, 12000, "home", 4500000, 240, 8.75, 6500000, 790, 18, 0, 1, "no"],
    ["Ravi (sample)", 29, "salaried", 2, 55000, 8000, "personal", 400000, 48, 14, "", 705, 45, 1, 2, "no"],
    ["Kiran (sample)", 41, "contract", 0.5, 32000, 11000, "personal", 500000, 36, 16, "", 590, 85, 3, 6, "yes"],
    ["Meera (sample)", 24, "salaried", 1.5, 42000, 0, "vehicle", 600000, 60, 10.5, 800000, "", "", 0, 1, "no"],
    ["Imran (sample)", 46, "business", 12, 220000, 45000, "business", 2000000, 48, 16, "", 748, 35, 0, 3, "no"]
  ].map(function (row) {
    var o = {};
    COLUMNS.forEach(function (c, i) { o[c] = row[i]; });
    return o;
  });

  function el(tag, text, className) {
    var n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (className) n.className = className;
    return n;
  }

  function readForm() {
    var o = {};
    COLUMNS.forEach(function (c) { o[c] = form.elements[c].value; });
    return o;
  }

  function toggleCollateral() {
    var t = E.LOAN_TYPES[form.elements.loanType.value];
    $("collateral-field").hidden = !t.secured;
    form.elements.tenure.max = t.maxTenure;
  }

  function load(sample) {
    COLUMNS.forEach(function (c) { form.elements[c].value = sample[c]; });
    toggleCollateral();
    render();
  }

  var summaryText = "";

  function render() {
    var v = E.validate(readForm());
    var errors = $("errors");
    errors.hidden = !v.errors.length;
    $("output").hidden = !!v.errors.length;
    errors.replaceChildren();
    if (v.errors.length) {
      errors.append(el("strong", "Please check these fields:"));
      var ul = el("ul");
      v.errors.forEach(function (e) { ul.append(el("li", e)); });
      errors.append(ul);
      return;
    }

    var d = v.data;
    var r = E.score(d);
    var max = E.maxApprovable(d);

    $("decision").textContent = r.decision;
    $("decision").className = "decision " + r.decision.split(" ")[0];
    $("pd").textContent = (r.pd * 100).toFixed(1) + "%";
    $("grade").textContent = r.grade;
    $("emi").textContent = E.inr(r.metrics.emi);
    $("foir").textContent = Math.round(r.metrics.foir * 100) + "%";
    $("interest").textContent = E.inr(r.metrics.totalInterest);
    $("max").textContent = max ? E.inr(max) : "None";

    var summary = E.explain(d, r);
    $("summary").textContent = summary;
    $("breaches").replaceChildren.apply($("breaches"), r.breaches.map(function (b) { return el("li", b); }));

    var biggest = Math.max.apply(null, r.factors.map(function (f) { return Math.abs(f.effect); }).concat(0.5));
    $("factors").replaceChildren.apply($("factors"), r.factors.map(function (f) {
      var li = el("li");
      var row = el("div", undefined, "row");
      var direction = f.effect > 0.02 ? "raises risk" : f.effect < -0.02 ? "lowers risk" : "neutral";
      row.append(el("strong", f.label), el("span", f.value + " · " + direction));
      var track = el("div", undefined, "track");
      track.setAttribute("aria-hidden", "true");
      var bar = el("div", undefined, "bar " + (f.effect > 0 ? "up" : "down"));
      bar.style.width = (Math.abs(f.effect) / biggest * 50) + "%";
      track.append(bar);
      li.append(row, track, el("div", f.text, "text"));
      return li;
    }));

    var ideas = E.improvements(d, r);
    $("improve-card").hidden = r.decision === "Approve";
    $("improve").replaceChildren.apply($("improve"), ideas.length
      ? ideas.map(function (i) {
          return el("li", i.text + " → " + i.decision + " (" + (i.pd * 100).toFixed(1) + "% chance of default)");
        })
      : [el("li", "No single change is enough to improve this decision. Several would be needed.")]);

    var name = form.elements.name.value.trim();
    summaryText = "Credit assessment" + (name ? " for " + name : "") + "\nDecision: " + r.decision + "\n\n" + summary;
    $("copied").textContent = "";
  }

  /* ---------- Batch ---------- */

  function parseCsv(text) {
    var rows = [], row = [], cell = "", quoted = false;
    text = text.replace(/^\uFEFF/, "");
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (c === '"') quoted = false;
        else cell += c;
      } else if (c === '"') quoted = true;
      else if (c === ",") { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); rows.push(row); row = []; cell = "";
      } else cell += c;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return x.trim() !== ""; }); });
  }

  function toCsv(rows) {
    return rows.map(function (r) {
      return r.map(function (x) {
        var s = String(x);
        if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheets running it as a formula
        return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(",");
    }).join("\r\n");
  }

  function download(filename, text) {
    var url = URL.createObjectURL(new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" }));
    var a = el("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  var exportRows = [];

  function runBatch(records) {
    var tbody = $("batch-table").querySelector("tbody");
    var counts = { Approve: 0, "Manual review": 0, Decline: 0, Invalid: 0 };
    exportRows = [["name", "loanType", "amount", "defaultChancePercent", "grade", "decision", "explanation"]];
    tbody.replaceChildren();
    records.forEach(function (rec, i) {
      var name = rec.name || "Row " + (i + 1);
      var v = E.validate(rec);
      var tr = el("tr");
      if (v.errors.length) {
        counts.Invalid++;
        var td = el("td", "Not assessed: " + v.errors.join(" "));
        td.colSpan = 6;
        tr.append(el("td", name), td);
        exportRows.push([name, rec.loanType || "", rec.amount || "", "", "", "Not assessed", v.errors.join(" ")]);
      } else {
        var r = E.score(v.data);
        counts[r.decision]++;
        // Explain the outcome: approvals show the biggest strength, others the biggest risk.
        var approved = r.decision === "Approve";
        var top = r.factors.filter(function (f) { return approved ? f.effect < -0.1 : f.effect > 0.1; })[0];
        var reason = r.breaches[0] || (r.thinFile ? "No credit history." : top ? top.text : "No single factor stands out.");
        var tag = el("td");
        tag.append(el("span", r.decision, "tag " + r.decision.split(" ")[0]));
        tr.append(el("td", name), el("td", E.LOAN_TYPES[v.data.loanType].label), el("td", E.inr(v.data.amount)),
                  el("td", (r.pd * 100).toFixed(1) + "%"), el("td", r.grade), tag, el("td", reason));
        exportRows.push([name, v.data.loanType, v.data.amount, (r.pd * 100).toFixed(1), r.grade, r.decision, E.explain(v.data, r)]);
      }
      tbody.append(tr);
    });
    $("batch-table").hidden = false;
    $("export").hidden = false;
    $("batch-status").textContent = records.length + " borrowers: " + counts.Approve + " approve, " +
      counts["Manual review"] + " manual review, " + counts.Decline + " decline" +
      (counts.Invalid ? ", " + counts.Invalid + " not assessed" : "") + ".";
  }

  function batchError(message) {
    $("batch-table").hidden = true;
    $("export").hidden = true;
    $("batch-status").textContent = message;
  }

  $("csv").addEventListener("change", function () {
    var file = this.files[0];
    this.value = "";
    if (!file) return;
    if (file.size > 1024 * 1024) return batchError("That file is over 1 MB. Please split it.");
    file.text().then(function (text) {
      var rows = parseCsv(text);
      if (rows.length < 2) return batchError("The file needs a header row and at least one borrower.");
      var head = rows[0].map(function (h) { return h.trim(); });
      var optional = ["name", "collateral", "creditScore", "utilisation", "pastDefault"];
      var missing = COLUMNS.filter(function (c) { return optional.indexOf(c) < 0 && head.indexOf(c) < 0; });
      if (missing.length) return batchError("Missing columns: " + missing.join(", ") + ". Download the template to see the format.");
      runBatch(rows.slice(1).map(function (r) {
        var o = {};
        head.forEach(function (h, i) { if (COLUMNS.indexOf(h) >= 0) o[h] = (r[i] || "").trim(); });
        return o;
      }));
    }).catch(function () { batchError("The file could not be read."); });
  });

  function sampleRows() {
    return [COLUMNS].concat(SAMPLES.map(function (s) { return COLUMNS.map(function (c) { return s[c]; }); }));
  }

  $("demo-batch").addEventListener("click", function () { runBatch(SAMPLES); });
  $("template").addEventListener("click", function () { download("borrowers-template.csv", toCsv(sampleRows())); });
  $("export").addEventListener("click", function () { download("risk-results.csv", toCsv(exportRows)); });

  /* ---------- Wiring ---------- */

  document.querySelectorAll("nav button").forEach(function (b) {
    b.addEventListener("click", function () {
      document.querySelectorAll("nav button").forEach(function (x) { x.removeAttribute("aria-current"); });
      b.setAttribute("aria-current", "page");
      ["assess", "batch", "about"].forEach(function (v) { $("view-" + v).hidden = v !== b.dataset.view; });
    });
  });

  document.querySelectorAll("[data-sample]").forEach(function (b) {
    b.addEventListener("click", function () { load(SAMPLES[Number(b.dataset.sample)]); });
  });

  form.addEventListener("submit", function (e) { e.preventDefault(); });
  form.addEventListener("input", function (e) {
    if (e.target.name === "loanType") {
      var t = E.LOAN_TYPES[e.target.value];
      form.elements.rate.value = t.rate;
      form.elements.tenure.value = Math.min(Number(form.elements.tenure.value) || t.maxTenure, t.maxTenure);
      toggleCollateral();
    }
    render();
  });

  $("copy").addEventListener("click", function () {
    var done = function (m) { $("copied").textContent = m; };
    if (!navigator.clipboard) return done("Copying is not available here.");
    navigator.clipboard.writeText(summaryText).then(function () { done("Copied."); }, function () { done("Could not copy."); });
  });
  $("print").addEventListener("click", function () { window.print(); });

  load(SAMPLES[1]);
})();
