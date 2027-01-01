/* Reusable interface pieces. Text is always set with textContent. */
(function () {
  "use strict";

  var SVG = "http://www.w3.org/2000/svg";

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
  function box(className) {
    var n = el("div", null, className);
    for (var i = 1; i < arguments.length; i++) if (arguments[i]) n.append(arguments[i]);
    return n;
  }
  function icon(name) {
    var s = document.createElementNS(SVG, "svg"), u = document.createElementNS(SVG, "use");
    s.setAttribute("class", "icon");
    s.setAttribute("aria-hidden", "true");
    u.setAttribute("href", "#i-" + name);
    s.append(u);
    return s;
  }
  function button(text, onClick, className) {
    var b = el("button", text, "btn" + (className ? " " + className : ""));
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }
  function link(text, href, className) {
    var a = el("a", text, className);
    a.href = href;
    return a;
  }
  function list(items, className) {
    var ul = el("ul", null, className || "plain");
    items.forEach(function (t) { ul.append(el("li", t)); });
    return ul;
  }

  /* head: [label]; rows: [[string or node]] */
  function table(head, rows, caption) {
    var t = el("table"), hr = el("tr"), body = el("tbody");
    if (caption) t.append(el("caption", caption, "sr-only"));
    head.forEach(function (h) { var th = el("th", h); th.scope = "col"; hr.append(th); });
    rows.forEach(function (r) {
      var tr = el("tr");
      r.forEach(function (c, i) {
        var td = el("td");
        td.dataset.label = head[i];
        if (c && c.nodeType) td.append(c); else td.textContent = c;
        tr.append(td);
      });
      body.append(tr);
    });
    add(t, add(el("thead"), hr), body);
    return box("table-wrap", t);
  }

  var TONES = {
    "Recommend approval": "good", "Needs analyst review": "warn", "Recommend decline": "bad",
    "Approved": "good", "Declined": "bad", "Awaiting review": "warn", "More information": "warn",
    "Read": "good", "Received": "info", "Not read": "warn", "Missing": "bad", "Match": "good",
    "Mismatch": "bad", "Within": "good", "Outside": "bad", "Draft": "info", "Sample": "info",
    A: "good", B: "good", C: "warn", D: "bad", E: "bad"
  };
  function badge(text, tone) { return el("span", text, "badge " + (tone || TONES[text] || "info")); }

  function panel(title, actions) {
    var p = el("section", null, "panel");
    if (title) p.append(box("panel-head", el("h2", title), actions));
    return p;
  }

  function stat(label, value, note, tone) {
    return box("stat" + (tone ? " " + tone : ""), el("div", label, "stat-label"), el("div", value, "stat-value"), note ? el("div", note, "stat-note") : null);
  }

  function emptyState(title, text, actions) {
    var e = box("empty", icon("inbox"), el("h3", title), el("p", text));
    if (actions) e.append(actions);
    return e;
  }

  function alert(text, tone, children) {
    var a = box("alert " + (tone || "info"));
    a.setAttribute("role", tone === "bad" ? "alert" : "status");
    a.append(el("div", text));
    if (children) a.append(children);
    return a;
  }

  /* Horizontal bars with the count printed beside each. rows: [{label, value, tone, display}] */
  function barChart(rows, label) {
    var biggest = Math.max.apply(null, rows.map(function (r) { return r.value; }).concat(1));
    var ul = el("ul", null, "chart");
    ul.setAttribute("aria-label", label);
    rows.forEach(function (r) {
      var shown = r.display === undefined ? String(r.value) : r.display;
      var bar = box("chart-bar " + (r.tone || ""));
      bar.style.width = (r.value / biggest * 100) + "%";
      var track = box("chart-track", bar);
      track.setAttribute("aria-hidden", "true");
      var li = add(el("li"), el("span", r.label, "chart-label"), track, el("span", shown, "chart-value"));
      li.title = r.label + ": " + shown;
      ul.append(li);
    });
    return ul;
  }

  function confirm(title, text, action, onYes) {
    var d = el("dialog", null, "dialog");
    function close() { d.close(); d.remove(); }
    add(d, el("h2", title), el("p", text),
        box("row end", button("Cancel", close), button(action, function () { close(); onYes(); }, "danger")));
    d.addEventListener("cancel", function () { d.remove(); });
    document.body.append(d);
    d.showModal();
  }

  var toastTimer;
  function toast(text) {
    var t = document.getElementById("toast");
    t.textContent = text;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 3500);
  }

  function when(iso) {
    return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  }

  window.UI = {
    el: el, add: add, box: box, icon: icon, button: button, link: link, list: list, table: table, badge: badge,
    panel: panel, stat: stat, emptyState: emptyState, alert: alert, barChart: barChart, confirm: confirm, toast: toast, when: when
  };
})();
