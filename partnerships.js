(() => {
  "use strict";
  // Public write-only Apps Script endpoint; the Sheet remains private.
  const endpoint = "https://script.google.com/macros/s/AKfycbygs8k2SCt0GRkRKrro1ZkSsVV6Kul0KHZf-vzmU7fG3jflv4JYEV3jwcsH6Pdp66hp/exec";
  const form = document.querySelector("#partnership-form");
  const fields = document.querySelector("#partnership-fields");
  const status = document.querySelector("#partnership-status");
  if (!form || !fields || !status) return;
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint)) return;
  form.action = endpoint;
  fields.disabled = false;
  status.textContent = "";
  form.addEventListener("submit", event => {
    if (!form.reportValidity()) { event.preventDefault(); return; }
    if (form.elements.companyFax.value) {
      event.preventDefault();
      status.textContent = "Please try again or contact us by email.";
      return;
    }
    status.textContent = "Sending enquiry…";
    // A standard POST opens the server response. Only the server can confirm
    // that a row was saved; there is no optimistic or opaque-fetch success.
  });
})();
