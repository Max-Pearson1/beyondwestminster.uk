(() => {
  "use strict";
  // Set to the deployed Apps Script /exec URL before merging this branch.
  const endpoint = "";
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
