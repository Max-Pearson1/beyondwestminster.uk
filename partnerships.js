(() => {
  "use strict";
  // Public write-only Apps Script endpoint; the Sheet remains private.
  const endpoint = "https://script.google.com/macros/s/AKfycbzIjLCCsAvQWSun_cc9LDomkqkG2IuUsDwIlk8Muale0jjQG3FT7nJRITgMK8ZCdJOm/exec";
  // Set true to restore the online partnership enquiry form.
  const partnershipEnquiriesEnabled = false;
  if (!partnershipEnquiriesEnabled) return;
  const section = document.getElementById("enquire");
  const link = document.getElementById("partnership-enquiry-link");
  const layout = document.getElementById("partnership-layout");
  if (section) { section.hidden = false; section.style.display = ""; }
  if (link) link.href = "#enquire";
  if (layout) layout.style.gridTemplateColumns = "";
  const form = document.querySelector("#partnership-form");
  const fields = document.querySelector("#partnership-fields");
  const status = document.querySelector("#partnership-status");
  if (!form || !fields || !status) return;
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint)) return;
  form.action = endpoint;
  fields.disabled = false;
  status.textContent = "";
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (fields.disabled || !form.reportValidity()) return;
    if (form.elements.companyFax.value) {
      status.textContent = "Please try again or contact us by email.";
      return;
    }
    const body = new URLSearchParams(new FormData(form));
    body.set("responseMode", "api");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    fields.disabled = true;
    status.textContent = "Sending enquiry…";
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        body,
        redirect: "follow",
        credentials: "omit",
        signal: controller.signal
      });
      if (!response.ok) throw new Error("HTTP error");
      const result = await response.json();
      if (result.kind !== "submission" || typeof result.ok !== "boolean") {
        throw new Error("Unexpected response");
      }
      if (result.ok === true) {
        form.reset();
        status.textContent = "Thank you. Your enquiry has been received by the Beyond Westminster team.";
        document.dispatchEvent(new CustomEvent("bw:partnership-enquiry"));
      } else {
        status.textContent = typeof result.message === "string" ? result.message :
          "Your enquiry could not be confirmed. Please contact us by email.";
      }
    } catch (_) {
      status.textContent = "We couldn't confirm receipt of your enquiry. Please contact admin@beyondwestminster.uk before trying again, as it may already have been received.";
    } finally {
      clearTimeout(timer);
      fields.disabled = false;
    }
  });
})();
