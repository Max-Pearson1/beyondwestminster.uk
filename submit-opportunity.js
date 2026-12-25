(() => {
  "use strict";
  const form = document.querySelector("#opp-submit-form");
  form.addEventListener("submit", event => {
    event.preventDefault();
    const data = new FormData(form);
    try {
      if (new URL(data.get("URL")).protocol !== "https:") throw new Error();
    } catch (_) {
      document.querySelector("#opp-submit-status").textContent = "Please enter an official HTTPS link.";
      return;
    }
    const body = [...data].map(([key, value]) => key + ": " + (value || "Rolling")).join("\n\n");
    window.location.href = "mailto:admin@beyondwestminster.uk?subject=" + encodeURIComponent("BW Opportunities submission") + "&body=" + encodeURIComponent(body);
    document.querySelector("#opp-submit-status").textContent = "Review and send the message in your email app. It is not submitted until you send it.";
  });
})();