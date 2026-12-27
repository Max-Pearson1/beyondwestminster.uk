/* Basic Consent Mode: no Google Analytics request before a valid opt-in. */
(() => {
  "use strict";
  const ID = "G-8BV3QJB8L0";
  const KEY = "bw.analytics-consent.v1";
  const SIGNUP_KEY = "bw.newsletter-origin.v1";
  const SIGNUP_WINDOW = 2 * 60 * 60 * 1000;
  const MAX_AGE = 180 * 24 * 60 * 60 * 1000;
  const banner = document.getElementById("bw-cookie-banner");
  const settings = document.getElementById("bw-cookie-settings");
  const accept = document.getElementById("bw-cookie-accept");
  const decline = document.getElementById("bw-cookie-decline");
  let started = false;
  let openedFromSettings = false;

  function readChoice() {
    try {
      const record = JSON.parse(localStorage.getItem(KEY));
      if (record && ["accepted", "declined"].includes(record.choice) &&
          Number.isFinite(record.time) && Date.now() >= record.time &&
          Date.now() - record.time < MAX_AGE) return record.choice;
    } catch (_) { /* Storage unavailable: do not assume consent. */ }
    return null;
  }

  function saveChoice(choice) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ choice, time: Date.now() }));
    } catch (_) { /* Respect the choice for this page even without storage. */ }
  }

  function articlePath(path) {
    return path === "/article.html" || /^\/articles\/\d{1,10}(?:\.\d{1,20})?\.html$/.test(path);
  }

  function safeLocation() {
    const url = new URL(location.href);
    const articleId = url.pathname === "/article.html" ? url.searchParams.get("id") : null;
    url.search = "";
    url.hash = "";
    if (articleId && /^\d{1,10}(?:\.\d{1,20})?$/.test(articleId)) {
      url.searchParams.set("id", articleId);
    }
    return url.href;
  }

  function safeReferrer() {
    try {
      const url = new URL(document.referrer);
      if (!["http:", "https:"].includes(url.protocol)) return "";
      return url.origin + "/";
    } catch (_) { return ""; }
  }

  // Sender redirects here only after a successful form submission. Count at most
  // once per consenting form visit, with no subscriber name, email or ID.
  function newsletterConversion(gtag, pageLocation, pageReferrer) {
    const url = new URL(location.href);
    const placements = {
      "/": "home",
      "/index.html": "home",
      "/article.html": "article",
      "/newsletter.html": "newsletter"
    };
    const placement = articlePath(url.pathname) ? "article" : placements[url.pathname];
    try {
      if (placement &&
          document.querySelector('[data-bw-embed="sender"][data-bw-embed-loaded="true"]')) {
        sessionStorage.setItem(SIGNUP_KEY, JSON.stringify({
          placement,
          time: Date.now()
        }));
        return;
      }
      if (url.pathname !== "/newsletter-thanks.html" ||
          url.searchParams.get("source") !== "sender") return;
      const origin = JSON.parse(sessionStorage.getItem(SIGNUP_KEY));
      sessionStorage.removeItem(SIGNUP_KEY);
      if (!origin || !Object.values(placements).includes(origin.placement) ||
          !Number.isFinite(origin.time) || Date.now() < origin.time ||
          Date.now() - origin.time > SIGNUP_WINDOW) return;
      // Referrer checks reject a direct visit when a browser supplies a referrer
      // from an unrelated site; session storage guards against refreshes.
      if (document.referrer) {
        const referrer = new URL(document.referrer);
        const host = referrer.hostname;
        const sender = host === "sender.net" || host.endsWith(".sender.net");
        if (referrer.origin !== url.origin && !sender) return;
        if (referrer.origin === url.origin && !placements[referrer.pathname] && !articlePath(referrer.pathname)) return;
      }
      gtag("event", "newsletter_signup", {
        send_to: ID,
        form_placement: origin.placement,
        page_location: pageLocation,
        page_referrer: pageReferrer
      });
    } catch (_) { /* Unavailable storage: fail closed, never affect sign-up. */ }
  }

  function startAnalytics() {
    if (started) return;
    started = true;
    window["ga-disable-" + ID] = false;
    window.dataLayer = window.dataLayer || [];
    function gtag() { window.dataLayer.push(arguments); }
    window.gtag = gtag;
    gtag("consent", "default", {
      analytics_storage: "denied",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied"
    });
    gtag("consent", "update", {
      analytics_storage: "granted",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied"
    });
    gtag("js", new Date());
    const pageLocation = safeLocation();
    const pageReferrer = safeReferrer();
    gtag("config", ID, {
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      cookie_expires: 15552000,
      cookie_update: false,
      send_page_view: false,
      page_location: pageLocation,
      page_referrer: pageReferrer
    });
    // On article pages wait briefly for the published headline, then count one view.
    const article = document.getElementById("article-detail");
    let sentView = false;
    const pageView = () => {
      if (sentView || window["ga-disable-" + ID]) return;
      sentView = true;
      gtag("event", "page_view", {
        send_to: ID,
        page_location: pageLocation,
        page_referrer: pageReferrer,
        page_title: document.title
      });
    };
    if (article && article.hidden) {
      document.addEventListener("bw:article-ready", pageView, { once: true });
      setTimeout(pageView, 5000);
    } else {
      pageView();
    }
    newsletterConversion(gtag, pageLocation, pageReferrer);
    document.addEventListener("bw:newsletter-form-ready", () => {
      if (!window["ga-disable-" + ID]) newsletterConversion(gtag, pageLocation, pageReferrer);
    });
    document.addEventListener("bw:newsletter-form-blocked", () => {
      try { sessionStorage.removeItem(SIGNUP_KEY); } catch (_) { /* Storage unavailable. */ }
    });
    const script = document.createElement("script");
    script.async = true;
    script.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(ID);
    document.head.appendChild(script);
  }

  function clearAnalyticsCookies() {
    const cookies = document.cookie.split(";").map(item => item.trim().split("=")[0]);
    for (const name of cookies) {
      if (name !== "_ga" && name !== "_ga_" + ID.slice(2)) continue;
      for (const domain of ["", location.hostname, "beyondwestminster.uk"]) {
        document.cookie = name + "=; Max-Age=0; Path=/; SameSite=Lax" +
          (domain ? "; Domain=" + domain : "") + (location.protocol === "https:" ? "; Secure" : "");
      }
    }
  }

  function stopAnalytics() {
    window["ga-disable-" + ID] = true;
    clearAnalyticsCookies();
    try { sessionStorage.removeItem(SIGNUP_KEY); } catch (_) { /* Storage unavailable. */ }
  }

  function updateSpace() {
    document.body.style.setProperty("--bw-banner-height", banner.hidden ? "0px" : banner.offsetHeight + "px");
  }

  function openBanner(fromSettings) {
    openedFromSettings = fromSettings;
    banner.hidden = false;
    settings.setAttribute("aria-expanded", "true");
    updateSpace();
    if (fromSettings) decline.focus();
  }

  function closeBanner() {
    banner.hidden = true;
    settings.setAttribute("aria-expanded", "false");
    updateSpace();
    if (openedFromSettings) settings.focus();
    openedFromSettings = false;
  }

  function choose(choice) {
    saveChoice(choice);
    closeBanner();
    if (choice === "accepted") {
      startAnalytics();
    } else {
      stopAnalytics();
      // Unload the tag after withdrawal; never send a consent ping to Google.
      if (started && readChoice() !== "accepted") location.reload();
    }
  }

  const embedSettings = document.createElement("a");
  embedSettings.href = "/privacy.html#embedded-content";
  embedSettings.textContent = "Embedded content settings";
  settings.after(embedSettings);
  settings.hidden = false;
  settings.setAttribute("aria-expanded", "false");
  settings.addEventListener("click", () => openBanner(true));
  accept.addEventListener("click", () => choose("accepted"));
  decline.addEventListener("click", () => choose("declined"));
  banner.addEventListener("keydown", event => {
    if (event.key === "Escape" && openedFromSettings && readChoice()) closeBanner();
  });
  window.addEventListener("resize", updateSpace);
  if ("ResizeObserver" in window) new ResizeObserver(updateSpace).observe(banner);

  const initial = readChoice();
  if (initial === "accepted") {
    startAnalytics();
  } else {
    stopAnalytics();
    if (!initial) openBanner(false);
  }

  // A change in another tab, or a page restored from browser history.
  function syncChoice() {
    const choice = readChoice();
    if (choice === "accepted") {
      closeBanner();
      startAnalytics();
    } else {
      stopAnalytics();
      if (started) { location.reload(); return; }
      if (choice === "declined") closeBanner();
      else openBanner(false);
    }
  }
  window.addEventListener("storage", event => {
    if (event.key === KEY || event.key === null) syncChoice();
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) syncChoice();
  });
})();
