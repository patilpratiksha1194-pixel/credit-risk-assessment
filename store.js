/* Applications, the unfinished draft and preferences, kept in this browser's
   local storage. Nothing is sent to a server. Uploaded files are not kept,
   only the figures and notes read from them. */
(function () {
  "use strict";

  var KEY = "cra.v1";
  var listeners = [];
  var problem = ""; // message to show when saving or loading fails

  function empty() { return { apps: [], activity: [], draft: null, seq: 0, analyst: "", theme: "light" }; }

  function read() {
    var raw = null;
    try {
      raw = localStorage.getItem(KEY);
      if (!raw) return empty();
      var data = Object.assign(empty(), JSON.parse(raw));
      if (!Array.isArray(data.apps) || !Array.isArray(data.activity)) throw new Error("bad shape");
      return data;
    } catch (e) {
      problem = "Saved applications could not be read in this browser.";
      try { if (raw) localStorage.setItem(KEY + ".unreadable", raw); } catch (ignore) {}
      return empty();
    }
  }

  var data = read();

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
      problem = "";
    } catch (e) {
      problem = "This browser would not save. Your work lasts only while the page is open.";
    }
    listeners.forEach(function (f) { f(); });
  }

  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function now() { return new Date().toISOString(); }
  function find(id) { return data.apps.filter(function (a) { return a.id === id; })[0] || null; }

  function log(app, text) {
    data.activity.unshift({ at: now(), app: app ? app.id : null, ref: app ? app.ref : "", text: text });
    data.activity.length = Math.min(data.activity.length, 50);
  }

  function latestReview(app) {
    var last = app.reviews[app.reviews.length - 1];
    return last && !last.stale ? last : null;
  }

  function statusOf(app) {
    var r = latestReview(app);
    if (!r) return "Awaiting review";
    return r.action === "More information requested" ? "More information" : r.action;
  }

  function isCompleted(app) { var s = statusOf(app); return s === "Approved" || s === "Declined"; }

  /* Saves the draft as a submitted application. Editing an application and
     submitting it again keeps its reference and history, and makes the
     earlier analyst decision out of date if anything changed. */
  function submit(draft, sample) {
    var app = draft.id && find(draft.id);
    if (app) {
      var changed = JSON.stringify([app.type, app.values, app.docs]) !== JSON.stringify([draft.type, draft.values, draft.docs]);
      if (changed) {
        var last = latestReview(app);
        if (last) last.stale = true;
        app.type = draft.type;
        app.values = clone(draft.values);
        app.docs = clone(draft.docs);
        app.updatedAt = now();
        app.sample = false;
        log(app, "Application updated");
      }
    } else {
      data.seq += 1;
      app = {
        id: "a" + Date.now().toString(36) + data.seq,
        ref: "CR-" + ("000" + data.seq).slice(-4),
        type: draft.type, values: clone(draft.values), docs: clone(draft.docs),
        sample: !!sample, createdAt: now(), updatedAt: now(), reviews: []
      };
      data.apps.unshift(app);
      log(app, sample ? "Sample application added" : "Application submitted");
    }
    if (!sample) data.draft = null;
    save();
    return app;
  }

  function addReview(id, review) {
    var app = find(id);
    if (!app) return;
    app.reviews.push(review);
    app.updatedAt = now();
    log(app, review.action + " by " + review.analyst + (review.override ? " (override)" : ""));
    data.analyst = review.analyst;
    save();
  }

  function setAi(id, ai) {
    var app = find(id);
    if (!app) return;
    app.ai = ai;
    log(app, "AI assessment added");
    save();
  }

  function remove(id) {
    var app = find(id);
    if (!app) return;
    data.apps = data.apps.filter(function (a) { return a.id !== id; });
    if (data.draft && data.draft.id === id) data.draft = null;
    data.activity = data.activity.filter(function (x) { return x.app !== id; });
    log(null, app.ref + " deleted");
    save();
  }

  window.addEventListener("storage", function (e) {
    if (e.key !== KEY) return;
    data = read();
    listeners.forEach(function (f) { f(true); });
  });

  window.Store = {
    get apps() { return data.apps; },
    get activity() { return data.activity; },
    get draft() { return data.draft; },
    get analyst() { return data.analyst; },
    get theme() { return data.theme; },
    get problem() { return problem; },
    find: find, clone: clone, statusOf: statusOf, isCompleted: isCompleted, latestReview: latestReview,
    submit: submit, addReview: addReview, setAi: setAi, remove: remove,
    setDraft: function (draft) { data.draft = draft; save(); },
    setTheme: function (theme) { data.theme = theme; save(); },
    setAnalyst: function (name) { data.analyst = name; save(); },
    clear: function () { var theme = data.theme; data = empty(); data.theme = theme; save(); },
    onChange: function (f) { listeners.push(f); }
  };
})();
