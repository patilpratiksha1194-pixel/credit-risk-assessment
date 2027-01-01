/* Shows the page that matches the address (the part after #). */
(function () {
  "use strict";

  var S = window.Store, U = window.UI, P = window.Pages, W = window.Wizard, R = window.Results;
  var $ = function (id) { return document.getElementById(id); };
  var last = null;

  // [title, sidebar item]
  var PAGES = {
    overview: ["Overview", "overview"], new: ["New Assessment", "new"], assess: ["New Assessment", "new"],
    applications: ["Applications", "applications"], app: ["Risk assessment", "applications"],
    documents: ["Document Intelligence", "documents"], analytics: ["Risk Analytics", "analytics"],
    review: ["Analyst Review", "review"], reports: ["Reports", "reports"], settings: ["Settings", "settings"],
    bulk: ["Bulk CSV assessment", "new"]
  };

  function render(keepPosition) {
    var parts = location.hash.replace(/^#\/?/, "").split("/");
    var name = PAGES.hasOwnProperty(parts[0]) ? parts[0] : "overview";
    var view = $("view");
    var focused = keepPosition && document.activeElement && document.activeElement.name;
    var scroll = window.scrollY;

    view.replaceChildren();
    $("bulk").hidden = name !== "bulk";
    if (S.problem) view.append(U.alert(S.problem, "bad"));

    if (name === "new") (parts[1] === "msme" ? W.msmePage : W.selectPage)(view);
    else if (name === "assess") W.formPage(view, Math.min(6, Math.max(1, parseInt(parts[1], 10) || 1)) - 1);
    else if (name === "app") R.page(view, parts[1], parts[2]);
    else if (name === "documents") P.documents(view, parts[1]);
    else if (name !== "bulk") P[name](view);

    $("page-title").textContent = PAGES[name][0];
    document.title = PAGES[name][0] + " · AI-Powered Credit Risk Assessment";
    document.querySelectorAll("#sidebar a[data-page]").forEach(function (a) {
      if (a.dataset.page === PAGES[name][1]) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    closeMenu();

    if (keepPosition) {
      window.scrollTo(0, scroll);
      var field = focused && view.querySelector("[name='" + focused + "']");
      if (field) field.focus();
    } else if (last !== null && last !== location.hash) {
      window.scrollTo(0, 0);
      $("page-title").focus();
    }
    last = location.hash;
  }

  function applyTheme() {
    // "system" leaves the attribute off, so the device setting decides.
    if (S.theme === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = S.theme;
  }

  function closeMenu() {
    document.body.classList.remove("menu-open");
    $("menu").setAttribute("aria-expanded", "false");
  }

  $("menu").addEventListener("click", function () {
    var open = document.body.classList.toggle("menu-open");
    $("menu").setAttribute("aria-expanded", String(open));
    if (open) $("sidebar").querySelector("a").focus();
  });
  $("scrim").addEventListener("click", closeMenu);
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && document.body.classList.contains("menu-open")) { closeMenu(); $("menu").focus(); }
  });
  // Choosing the page you are already on should still close the menu.
  $("sidebar").addEventListener("click", function (e) { if (e.target.closest("a")) closeMenu(); });

  $("skip").addEventListener("click", function (e) { e.preventDefault(); $("page-title").focus(); });

  window.Router = { render: render, applyTheme: applyTheme };
  window.addEventListener("hashchange", function () { render(); });
  S.onChange(function (fromOtherTab) { if (fromOtherTab) { applyTheme(); render(true); } });

  applyTheme();
  render();
})();
