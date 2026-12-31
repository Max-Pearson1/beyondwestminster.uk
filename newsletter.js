(() => {
  "use strict";
  // Public write-only endpoint; set after deploying and testing Apps Script.
  const endpoint = "https://script.google.com/macros/s/AKfycbxK7cvTmJZtDdtWkxRJ5Hz_0sMayU5vjsqpXHs8NWsNGIodt026wk_3BwTwSJcyRf3CUQ/exec";
  // Set true to resume public newsletter registrations.
  const registrationsEnabled = false;
  for (const notice of document.querySelectorAll("[data-newsletter-paused]")) {
    notice.hidden = registrationsEnabled;
    notice.style.display = registrationsEnabled ? "none" : "";
  }
  for (const section of document.querySelectorAll("[data-newsletter-signup]")) {
    section.hidden = !registrationsEnabled;
    section.style.display = registrationsEnabled ? "" : "none";
  }
  for (const form of document.querySelectorAll("[data-newsletter-form]")) {
    if (!registrationsEnabled) continue;
    const fields = form.querySelector("fieldset");
    const status = form.querySelector("[role=status]");
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint)) continue;
    fields.disabled = false;
    status.textContent = "";
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (fields.disabled || !form.reportValidity()) return;
      if (form.elements.website.value) return;
      const body = new URLSearchParams(new FormData(form));
      body.set("placement", form.dataset.placement);
      body.set("consentVersion", "2026-12-27-v1");
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30000);
      fields.disabled = true;
      status.textContent = "Submitting…";
      try {
        const response = await fetch(endpoint, {method: "POST", body, redirect: "follow", credentials: "omit", signal: controller.signal});
        if (!response.ok) throw Error("HTTP error");
        const result = await response.json();
        if (result.kind !== "bw-newsletter" || typeof result.ok !== "boolean") throw Error("Unexpected response");
        if (!result.ok) {
          status.textContent = "We couldn't complete your request. Please try again later or contact us.";
          return;
        }
        form.reset();
        status.textContent = "Request received. Check your inbox for a confirmation email. If you're already subscribed, no further action is needed.";
        document.dispatchEvent(new CustomEvent("bw:newsletter-request", {detail: {placement: form.dataset.placement}}));
      } catch (_) {
        status.textContent = "We couldn't confirm receipt. Please check your inbox before retrying, or contact us.";
      } finally {
        clearTimeout(timer);
        fields.disabled = false;
      }
    });
  }
  for (const form of document.querySelectorAll("[data-unsubscribe-form]")) {
    if (!registrationsEnabled) continue;
    const fields = form.querySelector("fieldset");
    const status = form.querySelector("[role=status]");
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint)) continue;
    fields.disabled = false;
    status.textContent = "";
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if(fields.disabled || !form.reportValidity() || form.elements.website.value) return;
      const body=new URLSearchParams(new FormData(form));
      body.set("action","requestUnsubscribe");
      const controller=new AbortController();
      const timer=setTimeout(()=>controller.abort(),30000);
      fields.disabled=true;
      status.textContent="Submitting…";
      try{
        const response=await fetch(endpoint,{method:"POST",body,redirect:"follow",credentials:"omit",signal:controller.signal});
        if(!response.ok)throw Error("HTTP error");
        const result=await response.json();
        if(result.kind!=="bw-newsletter"||result.ok!==true)throw Error("Unconfirmed");
        form.reset();
        status.textContent="Check your inbox for a verification email. You can also unsubscribe immediately using the link in any BW Briefing email.";
      }catch(_){
        status.textContent="We couldn't confirm receipt. Use the unsubscribe link in a newsletter or contact admin@beyondwestminster.uk.";
      }finally{clearTimeout(timer);fields.disabled=false;}
    });
  }
})();
