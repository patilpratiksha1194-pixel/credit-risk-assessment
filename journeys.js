/* The borrower journeys: which questions to ask, which documents to collect,
   and fictional sample applications. */
(function () {
  "use strict";

  // [key, label, kind, extra]  kind: text | money | number | select
  var BIG = { min: 0, max: 1e12 };
  var SIGNED = { min: -1e12, max: 1e12 };
  function money(key, label, range) { return [key, label + " (₹)", "money", range || BIG]; }
  function num(key, label, min, max) { return [key, label, "number", { min: min, max: max }]; }
  function pick(key, label, options) { return [key, label, "select", { options: options }]; }
  var YESNO = [["no", "No"], ["yes", "Yes"]];

  var LOAN = [
    money("amount", "Loan amount", { min: 10000, max: 1e11 }),
    ["purpose", "Loan purpose", "text"],
    num("tenure", "Tenure (months)", 6, 360),
    num("rate", "Interest rate (% a year)", 0, 40)
  ];
  var HISTORY = [num("lates", "Late repayments, last 12 months", 0, 50), pick("pastDefault", "Past default or settlement", YESNO)];
  function score(label) { return num("creditScore", label, 300, 900); }
  function vintage(label) { return num("vintage", label || "Years in operation", 0, 200); }
  var EMIS = money("existingEmi", "Existing monthly EMIs");
  var MSME = [
    pick("registeredMsme", "Registered as an MSME?", YESNO),
    money("investment", "Investment in plant and machinery"),
    ["udyam", "Udyam registration number", "text"]
  ];
  var ACCOUNTS = ["Performance, last financial year", [
    money("turnover", "Annual turnover or receipts"),
    money("netProfit", "Profit or surplus after tax, negative if a loss", SIGNED),
    money("depreciation", "Depreciation"),
    money("interest", "Interest paid"),
    money("operatingCashFlow", "Cash flow from operations", SIGNED)]];
  function debt(netWorthLabel) { return ["Debt", [money("totalDebt", "Total borrowings"), money("netWorth", netWorthLabel, SIGNED), EMIS]]; }
  var BALANCE = ["Balance sheet", [
    money("totalAssets", "Total assets"),
    money("currentAssets", "Current assets"),
    money("currentLiabilities", "Current liabilities", { min: 1, max: 1e12 }),
    money("totalDebt", "Total borrowings"),
    money("netWorth", "Net worth", SIGNED)]];
  var PNL = ["Profit and loss, cash flow", [
    money("revenue", "Revenue this year"),
    money("previousRevenue", "Revenue last year"),
    money("ebitda", "EBITDA", SIGNED),
    money("netProfit", "Profit after tax", SIGNED),
    money("operatingCashFlow", "Cash flow from operations", SIGNED),
    EMIS]];

  // Adds the Udyam certificate when the borrower is an MSME.
  function docs(list) { return function (v) { return v.registeredMsme === "yes" ? list.concat("udyam") : list; }; }

  var TYPES = {
    individual: {
      label: "Individual",
      blurb: "A salaried or self-employed person, including a sole proprietor borrowing for their business.",
      groups: [
        ["Applicant", [
          ["name", "Name or reference", "text"],
          num("age", "Age", 18, 80),
          pick("employment", "Employment", [["salaried", "Salaried"], ["professional", "Self-employed professional"], ["contract", "Contract or gig work"]]),
          num("yearsEmployed", "Years in current work", 0, 60),
          money("income", "Net monthly income", { min: 1, max: 1e8 }),
          EMIS]],
        ["Loan requested", [pick("loanType", "Loan type", [["personal", "Personal loan"], ["home", "Home loan"], ["vehicle", "Vehicle loan"]])]
          .concat(LOAN, [["collateral", "Home or vehicle value (₹)", "money", { optional: true, min: 1, max: 1e10 }]])],
        ["Credit history", [
          ["creditScore", "Credit score (blank if none)", "number", { optional: true, min: 300, max: 900 }],
          ["utilisation", "Card utilisation % (blank if no card)", "number", { optional: true, min: 0, max: 100 }],
          num("enquiries", "Credit enquiries, last 6 months", 0, 50)].concat(HISTORY)]
      ],
      docs: function (v) { return ["bank", v.employment === "salaried" ? "salarySlip" : "itr"]; }
    },

    // Reached from the Individual journey; not a separate borrower type.
    proprietorship: {
      label: "Individual (sole proprietor business)",
      hidden: true,
      groups: [
        ["Business", [["name", "Business name", "text"], vintage("Years in business")].concat(MSME)],
        ["Money in and out", [
          money("turnover", "Annual turnover"),
          money("monthlyRevenue", "Average monthly revenue"),
          money("monthlyExpenses", "Average monthly expenses, without EMIs"),
          EMIS]],
        ["Loan requested", LOAN],
        ["Credit history", [score("Owner's credit score")].concat(HISTORY)]
      ],
      docs: docs(["bank", "gst", "itr"])
    },

    partnership: {
      label: "Partnership firm",
      blurb: "A firm run by two or more partners under a partnership deed.",
      groups: [
        ["Firm", [["name", "Firm name", "text"], vintage(), num("partners", "Number of partners", 2, 50),
                  ["partnerNames", "Partner names", "text"], pick("firmRegistered", "Registered with the Registrar of Firms?", YESNO)].concat(MSME)],
        ACCOUNTS, debt("Partners' capital and reserves"),
        ["Loan requested", LOAN],
        ["Credit history", [score("Lowest partner credit score")].concat(HISTORY)]
      ],
      docs: docs(["deed", "bank", "gst", "itr", "balanceSheet", "pnl"])
    },

    llp: {
      label: "LLP",
      blurb: "A limited liability partnership registered with the Ministry of Corporate Affairs.",
      groups: [
        ["LLP", [["name", "LLP name", "text"], ["llpin", "LLPIN", "text"], vintage("Years since incorporation"),
                 num("partners", "Number of designated partners", 2, 50), ["partnerNames", "Designated partner names", "text"]].concat(MSME)],
        ACCOUNTS, debt("Partners' contribution and reserves"),
        ["Loan requested", LOAN],
        ["Credit history", [score("Lowest designated partner credit score")].concat(HISTORY)]
      ],
      docs: docs(["llpAgreement", "bank", "gst", "itr", "balanceSheet", "pnl"])
    },

    company: {
      label: "Company (private or public)",
      blurb: "A private limited or public limited company applying for a business or corporate loan.",
      groups: [
        ["Company", [["name", "Company name", "text"], pick("companyKind", "Company type", [["private", "Private limited"], ["public", "Public limited"]]),
                     ["cin", "CIN", "text"], vintage("Years since incorporation")].concat(MSME)],
        ["Directors", [num("directors", "Number of directors", 2, 15), ["directorNames", "Director names", "text"], score("Lowest director credit score")]],
        BALANCE, PNL,
        ["Loan requested", LOAN],
        ["Repayment history", HISTORY]
      ],
      docs: docs(["balanceSheet", "pnl", "cashflow", "bank", "itr", "gst"])
    },

    statutory: {
      label: "Statutory company",
      blurb: "A corporation set up by an Act of Parliament or a State Legislature.",
      groups: [
        ["Corporation", [["name", "Corporation name", "text"], ["act", "Act under which it was set up", "text"], vintage("Years since set up"),
                         pick("government", "Government", [["central", "Central"], ["state", "State"]]),
                         pick("guarantee", "Government guarantee for this loan?", YESNO),
                         pick("rating", "External credit rating", [["Unrated", "Unrated"], ["AAA", "AAA"], ["AA", "AA"], ["A", "A"], ["BBB", "BBB"], ["BB or lower", "BB or lower"]])]],
        BALANCE, PNL,
        ["Loan requested", LOAN],
        ["Repayment history", HISTORY]
      ],
      docs: function (v) {
        var list = ["actCopy", "balanceSheet", "pnl", "cashflow", "audit", "bank"];
        return v.guarantee === "yes" ? list.concat("guaranteeLetter") : list;
      }
    },

    trust: {
      label: "Trust or cooperative society",
      blurb: "A registered trust or cooperative society, such as a school trust or a dairy cooperative.",
      groups: [
        ["Organisation", [pick("entityKind", "Kind", [["trust", "Trust"], ["cooperative", "Cooperative society"]]),
                          ["name", "Name", "text"], ["regNumber", "Registration number", "text"], vintage("Years since registration"),
                          ["officeBearers", "Trustees or office-bearers", "text"]].concat(MSME)],
        ACCOUNTS, debt("Corpus, share capital and reserves"),
        ["Loan requested", LOAN],
        ["Credit history", [score("Lowest office-bearer credit score")].concat(HISTORY)]
      ],
      docs: docs(["registration", "resolution", "bank", "itr", "balanceSheet", "pnl"])
    }
  };

  /* Six months of made-up bank entries as CSV text. */
  function statement(inflow, label, outflow, emi, bounces) {
    var rows = ["Date,Description,Debit,Credit,Balance"], balance = outflow * 0.6;
    for (var m = 6; m <= 11; m++) {
      var mm = ("0" + m).slice(-2);
      balance += inflow; rows.push("01-" + mm + "-2026," + label + ",," + inflow + "," + Math.round(balance));
      if (emi) { balance -= emi; rows.push("05-" + mm + "-2026,Loan EMI," + emi + ",," + Math.round(balance)); }
      balance -= outflow - emi; rows.push("20-" + mm + "-2026,Payments," + (outflow - emi) + ",," + Math.round(balance));
    }
    for (var b = 0; b < bounces; b++) rows.push("06-" + ("0" + (7 + b)).slice(-2) + "-2026,EMI return - insufficient funds,,,");
    return rows.join("\n");
  }

  var SAMPLES = {
    individual: {
      values: { name: "Ravi (sample)", age: 29, employment: "salaried", yearsEmployed: 2, income: 55000, existingEmi: 8000,
                loanType: "personal", amount: 400000, purpose: "Home renovation", tenure: 48, rate: 14, collateral: "",
                creditScore: 705, utilisation: 45, enquiries: 2, lates: 1, pastDefault: "no" },
      docs: { bank: statement(55000, "Salary credit", 46000, 8000, 0), salarySlip: "Salary slip, November 2026\nNet Pay: 55,000" }
    },
    proprietorship: {
      values: { name: "Lakshmi Stores (sample)", vintage: 6, registeredMsme: "no", investment: "", udyam: "", turnover: 9600000,
                monthlyRevenue: 800000, monthlyExpenses: 690000, existingEmi: 25000, amount: 1500000, purpose: "Stock for festive season",
                tenure: 48, rate: 16, creditScore: 742, lates: 0, pastDefault: "no" },
      // Bank and GST figures are lower than declared, on purpose.
      docs: { bank: statement(590000, "Sales receipts", 540000, 25000, 1), gst: "GST summary FY 2025-26\nAggregate turnover: 78,40,000",
              itr: "ITR FY 2025-26\nGross total income: 11,20,000" }
    },
    partnership: {
      values: { name: "Shakti Components (sample)", vintage: 9, partners: 3, partnerNames: "A. Sample, B. Sample, C. Sample",
                firmRegistered: "yes", registeredMsme: "yes", investment: 42000000, udyam: "UDYAM-MH-26-0012345",
                turnover: 185000000, netProfit: 12500000, depreciation: 4800000, interest: 5200000, operatingCashFlow: 16000000,
                totalDebt: 48000000, netWorth: 39000000, existingEmi: 900000, amount: 20000000, purpose: "Working capital",
                tenure: 36, rate: 13, creditScore: 761, lates: 0, pastDefault: "no" },
      docs: { deed: "Partnership deed\nShakti Components", bank: statement(15300000, "Customer receipts", 14500000, 900000, 0),
              gst: "GST summary\nAggregate turnover: 18,42,00,000", itr: "ITR FY 2025-26\nGross total income: 1,31,00,000",
              balanceSheet: "Balance sheet\nTotal borrowings 4,80,00,000\nNet worth 3,90,00,000",
              pnl: "Profit and loss\nRevenue from operations 18,50,00,000\nProfit after tax 1,25,00,000",
              udyam: "Udyam Registration Certificate\nUDYAM-MH-26-0012345" }
    },
    llp: {
      values: { name: "Vertex Design LLP (sample)", llpin: "AAA-0000", vintage: 4, partners: 2, partnerNames: "A. Sample, B. Sample",
                registeredMsme: "no", investment: "", udyam: "", turnover: 24000000, netProfit: 2600000, depreciation: 500000,
                interest: 300000, operatingCashFlow: 2900000, totalDebt: 2500000, netWorth: 6000000, existingEmi: 80000,
                amount: 5000000, purpose: "New office", tenure: 48, rate: 14, creditScore: 733, lates: 0, pastDefault: "no" },
      // The GST return and LLP agreement are left out, on purpose.
      docs: { bank: statement(2000000, "Client receipts", 1850000, 80000, 0), itr: "ITR\nGross total income: 28,00,000",
              balanceSheet: "Balance sheet\nTotal borrowings 25,00,000\nNet worth 60,00,000",
              pnl: "Profit and loss\nRevenue from operations 2,40,00,000\nProfit after tax 26,00,000" }
    },
    company: {
      values: { name: "Nimbus Logistics Pvt Ltd (sample)", companyKind: "private", cin: "U00000MH2018PTC000000", vintage: 8,
                registeredMsme: "no", investment: "", udyam: "", directors: 2, directorNames: "A. Sample, B. Sample", creditScore: 694,
                totalAssets: 420000000, currentAssets: 130000000, currentLiabilities: 118000000, totalDebt: 210000000,
                netWorth: 82000000, revenue: 510000000, previousRevenue: 545000000, ebitda: 52000000, netProfit: 9000000,
                operatingCashFlow: 21000000, existingEmi: 2600000, amount: 60000000, purpose: "Fleet expansion", tenure: 60,
                rate: 12.5, lates: 1, pastDefault: "no" },
      docs: { balanceSheet: "Balance sheet as at 31 March 2026\nTotal assets 42,00,00,000\nTotal current assets 13,00,00,000\nTotal current liabilities 11,80,00,000\nTotal borrowings 21,00,00,000\nNet worth 8,20,00,000",
              pnl: "Statement of profit and loss\nRevenue from operations 51,00,00,000\nEBITDA 5,20,00,000\nFinance costs 2,40,00,000\nProfit after tax 90,00,000",
              cashflow: "Cash flow statement\nNet cash from operating activities 2,10,00,000",
              bank: statement(42000000, "Customer receipts", 41200000, 2600000, 0) }
    },
    statutory: {
      values: { name: "State Warehousing Corporation (sample)", act: "Sample State Act, 1962", vintage: 40, government: "state",
                guarantee: "yes", rating: "AA", totalAssets: 9000000000, currentAssets: 2400000000, currentLiabilities: 1500000000,
                totalDebt: 2000000000, netWorth: 4500000000, revenue: 3200000000, previousRevenue: 3000000000, ebitda: 620000000,
                netProfit: 280000000, operatingCashFlow: 450000000, existingEmi: 20000000, amount: 800000000,
                purpose: "New warehouses", tenure: 84, rate: 10, lates: 0, pastDefault: "no" },
      docs: { actCopy: "The Sample State Warehousing Corporations Act, 1962", audit: "Independent auditor's report FY 2025-26",
              guaranteeLetter: "Government guarantee letter",
              balanceSheet: "Balance sheet\nTotal assets 9,00,00,00,000\nTotal current assets 2,40,00,00,000\nTotal current liabilities 1,50,00,00,000\nTotal borrowings 2,00,00,00,000\nNet worth 4,50,00,00,000",
              pnl: "Profit and loss\nRevenue from operations 3,20,00,00,000\nEBITDA 62,00,00,000\nProfit after tax 28,00,00,000",
              cashflow: "Cash flow statement\nNet cash from operating activities 45,00,00,000",
              bank: statement(268000000, "Storage charges", 250000000, 20000000, 0) }
    },
    trust: {
      values: { entityKind: "trust", name: "Vidya Education Trust (sample)", regNumber: "E-0000 (sample)", vintage: 15,
                officeBearers: "A. Sample, B. Sample", registeredMsme: "no", investment: "", udyam: "", turnover: 60000000,
                netProfit: 4200000, depreciation: 3500000, interest: 1100000, operatingCashFlow: 7000000, totalDebt: 9000000,
                netWorth: 52000000, existingEmi: 250000, amount: 12000000, purpose: "School building", tenure: 84, rate: 11.5,
                creditScore: 748, lates: 0, pastDefault: "no" },
      docs: { registration: "Certificate of registration of public trust", resolution: "Board resolution to borrow",
              bank: statement(5000000, "Fee receipts", 4600000, 250000, 0), itr: "ITR\nGross total income: 6,00,00,000",
              balanceSheet: "Balance sheet\nTotal borrowings 90,00,000\nNet worth 5,20,00,000",
              pnl: "Income and expenditure account\nTotal receipts 6,00,00,000\nSurplus 42,00,000" }
    }
  };

  window.Journeys = { TYPES: TYPES, SAMPLES: SAMPLES };
})();
