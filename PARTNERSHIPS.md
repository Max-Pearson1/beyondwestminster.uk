# BW partnership enquiries

The public Work with us page posts directly to a separately deployed Google Apps Script web app. The private Google Sheet must **not** be published or made accessible by link. No Sheet credentials or ID belong in the website.

## Deploy before merging

1. Open the private BW Partnership Enquiries Google Sheet and select Extensions → Apps Script.
2. Replace the default Code.gs with the contents of `apps-script/partnership-enquiries.gs`.
3. In Apps Script Project Settings → Script properties, add `BW_ENQUIRIES_SHEET_ID` with the spreadsheet ID from the private Sheet URL. Verify the tab is named Enquiries and the columns A–K are Received, Contact name, Organisation, Email address, Website, Partnership type, Proposal, Status, Assigned to, Follow-up date, Notes.
4. Deploy → New deployment → Web app. Execute as the Sheet owner, allow access to anyone (including signed-out visitors), and authorise the requested Sheets access. The public deployment only offers an enquiry submission handler and does not expose the spreadsheet contents. Copy the deployed /exec URL.
5. Set the `endpoint` in `partnerships.js` to that URL. Do not paste an OAuth token, spreadsheet ID or development /dev URL into the site.
6. Test a clearly labelled dummy enquiry from a signed-out browser. Verify the success page AND one matching new row (status New), check that blank required fields fail, and ensure the private Sheet remains restricted. Remove the dummy row after testing.
7. Once the deployment and test succeed, merge the branch. Check the public page and repeat a test if necessary.

The server performs validation, formula-injection protection, a honeypot and best-effort short-window throttling. These reduce accidental duplicates and basic spam; monitor the sheet and quotas for abuse. The form does not send proposal/contact data to GA4. The site displays an unavailable message and email route until a valid endpoint is configured.

## Update: in-page acknowledgement (v2)

The site submits a simple URL-encoded POST with `responseMode=api` and reads the JSON acknowledgement via ContentService. The current live form will still work while the backend is updated, because requests without that parameter retain the original HTML confirmation. Update Code.gs, then use Deploy → Manage deployments → Edit → New version → Deploy, keeping the existing web-app URL and script properties. Check `/exec?responseMode=api` displays the v2 health result, then deploy the website update and test a real submission with its confirmation on the BW page. Cross-origin response access must be verified in a real browser; network errors retain form values and do not claim a submission was received.
