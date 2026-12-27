/* Optional embedded services. Never fetch a provider script until its own permission is granted. */
(() => {
  "use strict";
  const services = {
    sender: { label: "Sender", url: "https://cdn.sender.net/accounts_resources/universal.js" },
    instagram: { label: "SnapWidget", url: "https://snapwidget.com/js/snapwidget-embed.js" }
  };
  const keys = kind => "bw.embed-" + kind + ".v1";
  const MAX_AGE = 24 * 60 * 60 * 1000;
  const memory = new Map();
  const active = new Map();
  const failed = new Set();

  function choice(kind) {
    if (memory.has(kind)) {
      const value = memory.get(kind);
      return value.allowed && Date.now() >= value.time && Date.now() - value.time < MAX_AGE;
    }
    try {
      const value = JSON.parse(sessionStorage.getItem(keys(kind)));
      if (value && value.choice === "allowed" && Number.isFinite(value.time) &&
          Date.now() >= value.time && Date.now() - value.time < MAX_AGE) return true;
    } catch (_) { /* If storage is unavailable, default to blocked. */ }
    return false;
  }
  function save(kind, allowed) {
    try {
      if (allowed) sessionStorage.setItem(keys(kind), JSON.stringify({ choice: "allowed", time: Date.now() }));
      else sessionStorage.removeItem(keys(kind));
      memory.delete(kind);
      return true;
    } catch (_) {
      memory.set(kind, { allowed, time: Date.now() });
      return false;
    }
  }
  function updatePreferences(kind) {
    const allowed = choice(kind);
    document.querySelectorAll('[data-bw-pref="' + kind + '"]').forEach(panel => {
      panel.querySelector("[data-bw-pref-state]").textContent = allowed ? "Allowed in this tab" : "Blocked";
      panel.querySelector("[data-bw-allow]").disabled = allowed;
      panel.querySelector("[data-bw-block]").disabled = !allowed;
    });
  }
  function stop(kind) {
    const record = active.get(kind);
    if (!record) return;
    if (kind === "sender") document.dispatchEvent(new Event("bw:newsletter-form-blocked"));
    record.script.remove();
    record.host.querySelector("[data-bw-embed-mount]").replaceChildren();
    // Removing a script element cannot stop code already executed; reload without it.
    location.reload();
  }
  function start(kind) {
    if (!choice(kind) || active.has(kind) || failed.has(kind)) return;
    const host = document.querySelector('[data-bw-embed="' + kind + '"]');
    if (!host) return;
    const mount = host.querySelector("[data-bw-embed-mount]");
    const notice = host.querySelector("[data-bw-embed-notice]");
    const controls = host.querySelector("[data-bw-embed-controls]");
    const status = host.querySelector("[data-bw-embed-status]");
    const widget = document.createElement("div");
    if (kind === "sender") {
      widget.className = "sender-form-field";
      widget.dataset.senderFormId = "1d352cd128602b11QzY";
      widget.style.textAlign = "left";
      window.Sender = "sender";
      window.sender = window.sender || function () {
        (window.sender.q = window.sender.q || []).push(arguments);
      };
      window.sender.l = Date.now();
      window.sender.on = function (event, callback) {
        window.sender.listeners = window.sender.listeners || {};
        (window.sender.listeners[event] = window.sender.listeners[event] || []).push(callback);
      };
      window.sender("e2d3b3b53b0156");
    } else {
      widget.className = "snapwidget-embed bw-instagram-widget";
      widget.dataset.widgetId = "60a56973-1112-4169-993c-af18397cd2e8";
    }
    mount.replaceChildren(widget);
    notice.hidden = true;
    mount.hidden = false;
    controls.hidden = false;
    status.hidden = false;
    status.textContent = "Loading " + services[kind].label + "…";
    const script = document.createElement("script");
    active.set(kind, { host, script });
    script.async = true;
    script.src = services[kind].url;
    script.onload = () => {
      if (!choice(kind)) { stop(kind); return; }
      host.dataset.bwEmbedLoaded = "true";
      status.hidden = true;
      if (kind === "sender") document.dispatchEvent(new Event("bw:newsletter-form-ready"));
    };
    script.onerror = () => {
      script.remove();
      active.delete(kind);
      failed.add(kind);
      delete host.dataset.bwEmbedLoaded;
      mount.replaceChildren();
      mount.hidden = true;
      notice.hidden = false;
      status.textContent = services[kind].label + " could not load. You can try again or use the subscription email link.";
      if (kind === "instagram") status.textContent = "Instagram content could not load. You can try again.";
    };
    document.head.appendChild(script);
  }
  function apply(kind, allowed) {
    const saved = save(kind, allowed);
    updatePreferences(kind);
    if (allowed) {
      failed.delete(kind);
      start(kind);
    } else {
      const record = active.get(kind);
      if (record && !saved) {
        // A blocked storage API may prevent us from remembering withdrawal.
        // Navigate to the privacy page, which never contains provider embeds.
        location.replace("/privacy.html#embedded-content");
        return;
      }
      if (record) { stop(kind); return; }
      const host = document.querySelector('[data-bw-embed="' + kind + '"]');
      if (host) {
        host.querySelector("[data-bw-embed-controls]").hidden = true;
        host.querySelector("[data-bw-embed-status]").hidden = true;
      }
    }
  }
  function sync() {
    for (const kind of Object.keys(services)) {
      updatePreferences(kind);
      if (choice(kind)) start(kind);
      else if (active.has(kind)) { stop(kind); return; }
    }
  }
  for (const kind of Object.keys(services)) {
    document.querySelectorAll('[data-bw-allow="' + kind + '"]').forEach(button => {
      button.hidden = false;
      button.addEventListener("click", () => apply(kind, true));
    });
    document.querySelectorAll('[data-bw-block="' + kind + '"]').forEach(button => {
      button.hidden = false;
      button.addEventListener("click", () => apply(kind, false));
    });
  }
  sync();
  window.addEventListener("pageshow", event => { if (event.persisted) sync(); });
  // Check expiry or changes on returning to an existing page.
  document.addEventListener("visibilitychange", () => { if (!document.hidden) sync(); });
  setInterval(sync, 60000);
})();
