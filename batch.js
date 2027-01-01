/* "Assess many": scores a CSV of individual borrowers. */
(function () {
  "use strict";

  var E = window.RiskEngine, parseCsv = window.Documents.parseCsv;
  var $ = function (id) { return document.getElementById(id); };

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

  window.Csv = { toCsv: toCsv, download: download };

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
        tag.append(el("span", r.decision, "badge " + { Approve: "good", "Manual review": "warn", Decline: "bad" }[r.decision]));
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

  $("demo-batch").addEventListener("click", function () { runBatch(SAMPLES); });
  $("template").addEventListener("click", function () {
    download("borrowers-template.csv", toCsv([COLUMNS].concat(SAMPLES.map(function (s) { return COLUMNS.map(function (c) { return s[c]; }); }))));
  });
  $("export").addEventListener("click", function () { download("risk-results.csv", toCsv(exportRows)); });
})();
