// Install in the private Apps Script project. Do not publish the Sheet itself.
const SHEET_NAME = "Enquiries";
const TYPES = ["Opportunity provider", "Editorial collaboration", "Sponsorship", "Other"];
const RETURN_URL = "https://beyondwestminster.uk/partnerships.html";

function doGet(e) {
  if (e && e.parameter && e.parameter.responseMode === "api") {
    return jsonResponse_({kind: "health", version: 2});
  }
  return resultPage_(false, "Please use the partnership enquiry form on Beyond Westminster.");
}
function doPost(e) {
  const api = !!(e && e.parameter && e.parameter.responseMode === "api");
  const respond = (success, message) => api
    ? jsonResponse_({kind: "submission", ok: success, message: message})
    : resultPage_(success, message);
  let lock;
  try {
    if (!e || !e.postData || e.postData.length > 20000) return respond(false, "Invalid enquiry.");
    const p = e.parameter || {};
    const read = (key, max, required) => {
      const s = String(p[key] || "").trim();
      if ((required && !s) || s.length > max) throw new Error("VALIDATION");
      return s;
    };
    if (p.companyFax) return respond(false, "Please use the enquiry form or contact us by email.");
    const name = read("contactName", 100, true);
    const org = read("organisation", 150, true);
    const email = read("email", 254, true);
    const website = read("website", 400, false);
    const type = read("partnershipType", 50, true);
    const proposal = read("proposal", 2000, true);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        (website && !/^https?:\/\/[^\s/]+(?:\/[^\s]*)?$/i.test(website)) ||
        !TYPES.includes(type)) throw new Error("VALIDATION");

    const id = PropertiesService.getScriptProperties().getProperty("BW_ENQUIRIES_SHEET_ID");
    if (!id) throw new Error("CONFIG");
    lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) return respond(false, "The form is busy. Please try again shortly.");
    const cache = CacheService.getScriptCache();
    const emailKey = "enquiry:" + Utilities.base64EncodeWebSafe(
      Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, email.toLowerCase())
    );
    const count = Number(cache.get("minute-count") || 0);
    if (cache.get(emailKey) || count >= 25) return respond(false, "Please wait a minute before submitting again.");
    const sheet = SpreadsheetApp.openById(id).getSheetByName(SHEET_NAME);
    if (!sheet) throw new Error("CONFIG");
    const safe = s => /^[=+\-@\t\r\n]/.test(s) ? "'" + s : s;
    sheet.appendRow([new Date(), safe(name), safe(org), safe(email), safe(website), safe(type), safe(proposal), "New", "", "", ""]);
    SpreadsheetApp.flush();
    // Rate limiting is best-effort; failure here must not turn a saved row into an error.
    try {
      cache.put(emailKey, "1", 60);
      cache.put("minute-count", String(count + 1), 60);
    } catch (_) {}
    return respond(true, "Thank you. Your enquiry has been received by the Beyond Westminster team.");
  } catch (error) {
    return respond(false, error.message === "VALIDATION" ?
      "Please check that all required details are valid." :
      "We could not confirm that your enquiry was saved. Please contact us by email if the problem persists.");
  } finally {
    if (lock && lock.hasLock()) lock.releaseLock();
  }
}

function jsonResponse_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function resultPage_(success, message) {
  // Only fixed server-authored messages are passed here; never interpolate submitted fields.
  const title = success ? "Enquiry received" : "Enquiry not confirmed";
  return HtmlService.createHtmlOutput('<!doctype html><html lang="en-GB"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + title + ' | Beyond Westminster</title><style>body{margin:0;border-top:5px solid #842546;background:#faf9f6;color:#201e20;font:16px/1.6 system-ui,sans-serif}main{max-width:38rem;margin:4rem auto;padding:0 1.5rem}h1{font:500 2.6rem/1.1 Georgia,serif;color:#842546}a{color:#842546}</style></head><body><main><h1>' + title + '</h1><p>' + message + '</p><p><a href="' + RETURN_URL + '" target="_top">Return to Beyond Westminster</a></p><p><a href="mailto:admin@beyondwestminster.uk">Contact BW</a></p></main></body></html>');
}
