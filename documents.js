/* Reads uploaded documents in the browser and pulls out figures.
   This is pattern matching, not an AI model: it reads bank statement CSVs and
   text-based PDF or text files. Scans and photos are not read. */
(function () {
  "use strict";

  // Loaded only when a PDF is chosen. The file itself never leaves the browser.
  var PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/";

  var DOC_TYPES = {
    bank:         { label: "Bank statements (CSV, last 6 months or more)", bank: true },
    salarySlip:   { label: "Salary slips", fields: [["netPay", "Net monthly pay", /net\s*(pay|salary)|take[\s-]*home/i]] },
    itr:          { label: "Income tax return (ITR)", fields: [["itrIncome", "Total income in ITR", /(gross\s*)?total\s*income/i]] },
    gst:          { label: "GST returns", fields: [["gstTurnover", "Turnover in GST returns", /(taxable|aggregate|annual)\s*(turnover|value|outward supplies)/i]] },
    udyam:        { label: "Udyam registration certificate", udyam: true },
    // Legal papers: the app only records them; an analyst reads them.
    deed:         { label: "Partnership deed", proof: true },
    llpAgreement: { label: "LLP agreement", proof: true },
    actCopy:      { label: "Establishing Act or notification", proof: true },
    guaranteeLetter: { label: "Government guarantee letter", proof: true },
    audit:        { label: "Audit report", proof: true },
    registration: { label: "Registration certificate, trust deed or bye-laws", proof: true },
    resolution:   { label: "Resolution to borrow", proof: true },
    balanceSheet: { label: "Balance sheet", fields: [
                    ["totalAssets", "Total assets", /total\s*assets/i],
                    ["currentAssets", "Current assets", /total\s*current\s*assets/i],
                    ["currentLiabilities", "Current liabilities", /total\s*current\s*liabilities/i],
                    ["totalDebt", "Total borrowings", /total\s*(borrowings|debt)/i],
                    ["netWorth", "Net worth", /net\s*worth|total\s*equity(?!\s*and)|shareholders.?\s*funds|partners.?\s*(capital|funds)/i]] },
    pnl:          { label: "Profit and loss statement", fields: [
                    ["revenue", "Revenue from operations", /revenue\s*from\s*operations|(gross|total)\s*receipts/i],
                    ["ebitda", "EBITDA", /\bebitda\b/i],
                    ["interest", "Finance costs", /finance\s*costs?|interest\s*expense/i],
                    ["depreciation", "Depreciation", /depreciation/i],
                    ["netProfit", "Profit after tax", /profit\s*(\/\s*\(?loss\)?\s*)?after\s*tax|net\s*profit|^\s*(net\s*)?surplus\b/i]] },
    cashflow:     { label: "Cash flow statement", fields: [["operatingCashFlow", "Cash from operations", /net\s*cash\s*(flow\s*)?(generated\s*)?(from|used in)[^\d(]*operating/i]] }
  };

  /* "1,23,456.50" -> 123456.5; "(5,000)" -> -5000; anything else -> NaN */
  function toNumber(s) {
    var t = String(s || "").replace(/[₹,\s]|rs\.?|inr/gi, "");
    var neg = /^\(.*\)$/.test(t) || t.charAt(0) === "-";
    t = t.replace(/[()\-]/g, "");
    if (!/^\d+(\.\d+)?$/.test(t)) return NaN;
    return neg ? -Number(t) : Number(t);
  }

  /* First figure after the label on a line, skipping small note numbers. */
  function figureAfter(line, pattern) {
    var hit = pattern.exec(line);
    if (!hit) return NaN;
    var rest = line.slice(hit.index + hit[0].length);
    var tokens = rest.match(/\(?-?\d[\d,]*(\.\d+)?\)?/g) || [];
    for (var i = 0; i < tokens.length; i++) {
      var n = toNumber(tokens[i]);
      if (isFinite(n) && (tokens[i].indexOf(",") >= 0 || Math.abs(n) >= 1000)) return n;
    }
    return NaN;
  }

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

  /* Accepts 2026-05-01, 01-05-2026, 01/05/26 or 01-May-2026 (day first). */
  function monthKey(s) {
    var m;
    if ((m = /^(\d{4})-(\d{1,2})-\d{1,2}/.exec(s))) return m[1] + "-" + ("0" + m[2]).slice(-2);
    if ((m = /^\d{1,2}[-\/ ](\d{1,2}|[A-Za-z]{3,})[-\/ ](\d{2,4})/.exec(s))) {
      var mon = isNaN(m[1]) ? "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(m[1].slice(0, 3).toLowerCase()) / 3 + 1 : Number(m[1]);
      if (mon % 1 !== 0 || mon < 1 || mon > 12) return null;
      return (m[2].length === 2 ? "20" + m[2] : m[2]) + "-" + ("0" + mon).slice(-2);
    }
    return null;
  }

  function analyseBank(text) {
    var rows = parseCsv(text);
    if (rows.length < 2) return null;
    var head = rows[0].map(function (h) { return h.trim().toLowerCase(); });
    function col(re) { for (var i = 0; i < head.length; i++) if (re.test(head[i])) return i; return -1; }
    var date = col(/date/), desc = col(/desc|narration|particular|remark/), debit = col(/debit|withdrawal/),
        credit = col(/credit|deposit/), balance = col(/balance/);
    if (date < 0 || desc < 0 || debit < 0 || credit < 0) return null;

    var months = {}, credits = 0, salary = 0, debits = 0, emis = 0, bounces = 0, balances = [];
    rows.slice(1).forEach(function (r) {
      var key = monthKey((r[date] || "").trim());
      if (!key) return;
      months[key] = true;
      var text = r[desc] || "";
      var cr = toNumber(r[credit]) || 0, dr = toNumber(r[debit]) || 0;
      var bounced = /bounce|return|insufficient|dishono/i.test(text);
      if (bounced) bounces++;
      // Loan money and transfers between own accounts are not income.
      if (!bounced && !/loan\s*disb|own account|self transfer/i.test(text)) credits += cr;
      if (/salary/i.test(text)) salary += cr;
      debits += dr;
      if (!bounced && /\bemi\b/i.test(text)) emis += dr;
      var b = balance >= 0 ? toNumber(r[balance]) : NaN;
      if (isFinite(b)) balances.push(b);
    });
    var n = Object.keys(months).length;
    if (!n) return null;
    var keys = Object.keys(months).sort();
    return {
      rows: rows.length - 1, from: keys[0], to: keys[n - 1],
      months: n, avgCredits: credits / n, avgSalary: salary / n, avgDebits: debits / n, avgEmi: emis / n,
      bounces: bounces,
      avgBalance: balances.length ? balances.reduce(function (a, b) { return a + b; }, 0) / balances.length : null
    };
  }

  /* Result: { status: "read" | "unread", values: {key: {label, value}}, bank, udyam, notes } */
  function analyseText(type, text) {
    var def = DOC_TYPES[type];
    var out = { status: "unread", values: {}, notes: [] };
    if (def.bank) {
      out.bank = analyseBank(text);
      if (out.bank) out.status = "read";
      else out.notes.push("Needs a CSV with Date, Description, Debit and Credit columns.");
      return out;
    }
    if (def.proof) {
      out.status = "read";
      out.proof = true;
      out.notes.push("Received. An analyst should confirm its contents.");
      return out;
    }
    if (def.udyam) {
      var u = /UDYAM-[A-Z]{2}-\d{2}-\d{7}/i.exec(text);
      if (u) {
        out.udyam = u[0].toUpperCase();
        out.udyamLine = text.slice(0, u.index).split(/\r?\n/).length;
        out.status = "read";
      }
      else out.notes.push("No Udyam registration number found.");
      return out;
    }
    var lines = text.split(/\r?\n/);
    def.fields.forEach(function (f) {
      for (var i = 0; i < lines.length; i++) {
        var n = figureAfter(lines[i], f[2]);
        // line and text are the source reference shown beside the figure.
        if (isFinite(n)) { out.values[f[0]] = { label: f[1], value: n, line: i + 1, text: lines[i].trim().slice(0, 120) }; break; }
      }
    });
    if (Object.keys(out.values).length) out.status = "read";
    else out.notes.push("No labelled figures found. Check this document by hand.");
    if (/\bin\s+(lakhs?|crores?|thousands?|millions?)\b|₹\s*(lakhs?|crores?)/i.test(text))
      out.notes.push("The document mentions lakhs, crores or similar. Check the units of each figure.");
    return out;
  }

  function pdfText(file) {
    return import(PDFJS + "pdf.min.mjs").then(function (pdfjs) {
      pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + "pdf.worker.min.mjs";
      return file.arrayBuffer().then(function (buf) {
        return pdfjs.getDocument({ data: buf, isEvalSupported: false }).promise;
      });
    }).then(function (pdf) {
      var pages = [];
      for (var p = 1; p <= Math.min(pdf.numPages, 20); p++) pages.push(pdf.getPage(p).then(function (page) {
        return page.getTextContent();
      }).then(function (content) {
        // Rebuild lines from the positions of the text pieces.
        var lines = {};
        content.items.forEach(function (it) {
          var y = Math.round(it.transform[5] / 3);
          (lines[y] = lines[y] || []).push(it);
        });
        return Object.keys(lines).sort(function (a, b) { return b - a; }).map(function (y) {
          return lines[y].sort(function (a, b) { return a.transform[4] - b.transform[4]; })
                         .map(function (it) { return it.str; }).join(" ");
        }).join("\n");
      }));
      return Promise.all(pages).then(function (t) { return t.join("\n"); });
    });
  }

  function readFile(type, file) {
    function unread(note) { return { status: "unread", values: {}, notes: [note], name: file.name }; }
    if (file.size > 5 * 1024 * 1024) return Promise.resolve(unread("Over 5 MB, so it was not read."));
    var isPdf = /\.pdf$/i.test(file.name), isText = /\.(csv|txt)$/i.test(file.name);
    if (DOC_TYPES[type].proof) { var got = analyseText(type, ""); got.name = file.name; return Promise.resolve(got); }
    if (!isPdf && !isText) return Promise.resolve(unread("Scans and images are not read. Check this document by hand."));
    return (isPdf ? pdfText(file) : file.text()).then(function (text) {
      var out = analyseText(type, text);
      out.name = file.name;
      return out;
    }).catch(function () { return unread("The file could not be read."); });
  }

  window.Documents = { TYPES: DOC_TYPES, analyseText: analyseText, readFile: readFile, parseCsv: parseCsv, toNumber: toNumber };
})();
