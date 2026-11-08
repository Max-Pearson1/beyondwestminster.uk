# Beyond Westminster publishing setup

This branch is a first implementation, not an activated publishing service.
The current PDF homepage on main has not been replaced.

## Website
Buildless HTML, CSS and JavaScript for GitHub Pages. The feed reads data/articles.json.
Publishing creates real HTML article pages, with escaped text and individual URLs.
No sample reporting or invented author quotes are included.

## Connect Google Forms and Sheets
1. Create a NEW private Google Sheet in the publication owner's Google account.
2. Extensions > Apps Script: paste Code.gs and save. Use the V8 runtime.
3. Project Settings > Script properties: add these values:
   - GITHUB_TOKEN: a fine-grained GitHub token restricted to Max-Pearson1/maxpearson.uk, Contents read/write. Set an expiry and renew it when needed.
   - GITHUB_REPO: Max-Pearson1/maxpearson.uk
   - GITHUB_BRANCH: publication-starter during testing; main only once the website is merged and ready.
   - SITE_URL: https://maxpearson.uk
4. Reload the Sheet. Publication > Create submission form (once). Authorise Google's requested access.
5. Find FORM_URL in script properties and submit a test article.
6. Open the form response tab. Select ONE test response row. Publication > Publish selected article.
7. Confirm the files appear in the selected GitHub branch. Test on the starter branch first.
8. Before launch, publish a non-sensitive test article, check it on mobile, edit and republish it, then unpublish it. Verify unpublished responses and emails never appear in GitHub.
9. Share the submission Form with writers. Only share the private Sheet/script with trusted publishing editors.

All Sheet editors can inspect/modify the bound script and its script properties. Treat them as trusted administrators, not ordinary writers. Writers receive the Form link only.
Menu publishing is deliberate, rather than any editable public form field triggering publication.
No custom writer passwords, public API endpoint, paid automation service or edit trigger is needed.
Publication runs as the editor clicking the menu. That editor needs access to submitted Drive images.

## Workflow
Authors submit; editors amend the response cells; select row; Publish selected article.
Republishing the same row keeps its article URL and original publication date.
Unpublish removes its current page/feed entry, but cannot erase Git history or copies.
Google/GitHub quotas apply. Images are limited to JPG, PNG or WebP under 3 MB.
Optional images must be Google Drive file links shared with the editor.
Only ## subheadings and blank-line-separated paragraphs are supported initially.
Source URLs appear as text in this first version.
Concurrent branch edits fail safely; retry from the menu.
Published images remain in the repository after unpublishing.
Never publish sensitive personal information: repository history is public.

## Before launch
Confirm branding, introductory copy, domain, approval editors and contact/social links.
Keep the current PDF as the team link or supply approved team page copy and portraits.
Configure and test Google account permissions and GitHub token privately.
The local checks cover text escaping, HTML construction and feed boundaries; real Google/GitHub integration still needs account setup.
