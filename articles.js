
const feedUrl = "https://docs.google.com/spreadsheets/d/e/2PACX-1vROi4nS8ZTfWyfSAFdyLl3tEDXTuuuJ3gOpSUtfQ3f1VBoJW2tVMVdkiRrBEodab32ijj6ArPav-T23/pub?gid=1740518763&single=true&output=csv";

async function loadArticles() {
  const response = await fetch(feedUrl);
  if (!response.ok) {
    throw new Error(`Article feed returned HTTP ${response.status}.`);
  }

  const csv = await response.text();
  const result = Papa.parse(csv, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: header => header.trim()
  });

  const required = ["ID", "Headline", "Byline", "Section", "Summary", "Body"];
  const headers = result.meta.fields || [];

  if (!required.every(name => headers.includes(name))) {
    throw new Error("Check the CSV URL and the headings in the Published tab.");
  }

  return result.data.filter(article => article.ID && article.Headline);
}

function createPhoto(article, className) {
  const filename = (article.Image || "").trim();
  if (!filename) return null;

  const photo = document.createElement("img");
  photo.className = className;
  photo.alt = (article.ImageAlt || "").trim();
  photo.decoding = "async";

  photo.addEventListener("error", () => {
    const photoLink = photo.closest("a");
    if (photoLink) {
      photoLink.remove();
    } else {
      photo.remove();
    }
  }, { once: true });

  photo.src = `./images/${encodeURIComponent(filename)}`;
  return photo;
}

// IDs are Google Sheets submission timestamps (serial days, including time).
function selectStories(articles, home) {
  const sorted = [...articles].sort((a, b) => Number(b.ID) - Number(a.ID));
  if (!home) return { stories: sorted };
  const feature = sorted.find(row => row.Status === "Featured") || sorted[0];
  const recent = sorted.filter(row => row.ID !== feature.ID).slice(0, 9);
  return { feature, stories: feature ? [feature, ...recent] : [] };
}

// Only link to static pages confirmed to exist in this deployment.
function staticArticleUrl(id) {
  if (!/^\d{1,10}(?:\.\d{1,20})?$/.test(id)) return null;
  try {
    const paths = JSON.parse(document.querySelector('meta[name="bw-static-article-paths"]')?.content || "{}");
    const path = paths[id];
    if (typeof path === "string" && /^\/articles\/(?:\d{1,10}(?:\.\d{1,20})?|[a-z0-9]+(?:-[a-z0-9]+)*)\.html$/.test(path)) return path;
  } catch (_) { /* Fall back to the old deployment manifest. */ }
  const manifest = document.querySelector('meta[name="bw-static-article-ids"]');
  const ids = (manifest?.content || "").split(",");
  return /^\d{1,10}(?:\.\d{1,20})?$/.test(id) && ids.includes(id)
    ? `/articles/${id}.html` : null;
}

function showArticleList(articles, list) {
  list.replaceChildren();
  const { feature, stories } = selectStories(articles, list.hasAttribute("data-home"));
  for (const article of stories) {
    const card = document.createElement("article");
    if (article === feature) card.className = "feature";
    const url = staticArticleUrl(article.ID) || `./article.html?${new URLSearchParams({ id: article.ID })}`;

    const photo = createPhoto(article, "story-image");
    if (photo) {
      photo.loading = list.children.length === 0 ? "eager" : "lazy";

      const photoLink = document.createElement("a");
      photoLink.href = url;
      photoLink.setAttribute("aria-label", `Read ${article.Headline}`);
      photoLink.append(photo);
      card.append(photoLink);
    }

    const heading = document.createElement("h2");
    const headlineLink = document.createElement("a");
    headlineLink.href = url;
    headlineLink.textContent = article.Headline;
    heading.append(headlineLink);

    const credit = document.createElement("p");
    credit.textContent = [article.Section, article.Byline]
      .filter(Boolean)
      .join(" · ");

    const summary = document.createElement("p");
    summary.textContent = article.Summary;

    card.append(heading, credit, summary);
    list.append(card);
  }

  return articles.length ? "" : "No articles published yet.";
}

function showArticle(articles) {
  const id = new URLSearchParams(window.location.search).get("id");
  const article = articles.find(row => row.ID === id);
  if (!article) {
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex";
    document.head.append(robots);
    return "This article is unavailable.";
  }

  document.title = `${article.Headline} | Beyond Westminster`;

  // Add article-specific metadata once the published feed has loaded.
  const staticUrl = staticArticleUrl(article.ID);
  const canonical = new URL(staticUrl || "/article.html", "https://beyondwestminster.uk");
  if (!staticUrl) canonical.searchParams.set("id", article.ID);
  const canonicalLink = document.querySelector('link[rel="canonical"]') || document.createElement("link");
  canonicalLink.rel = "canonical";
  canonicalLink.href = canonical.href;
  if (!canonicalLink.isConnected) document.head.append(canonicalLink);

  function setMeta(attribute, name, value) {
    const element = document.querySelector(`meta[${attribute}="${name}"]`) || document.createElement("meta");
    element.setAttribute(attribute, name);
    element.content = value;
    if (!element.isConnected) document.head.append(element);
  }
  const description = (article.Summary || article.Body || "").trim().replace(/\s+/g, " ").slice(0, 200);
  setMeta("name", "description", description);
  setMeta("property", "og:title", article.Headline);
  setMeta("property", "og:description", description);
  setMeta("property", "og:url", canonical.href);
  const image = (article.Image || "").trim();
  if (image) {
    setMeta("property", "og:image", new URL(`/images/${encodeURIComponent(image)}`, window.location.origin).href);
    setMeta("name", "twitter:card", "summary_large_image");
  }
  document.getElementById("section").textContent = article.Section;
  document.getElementById("headline").textContent = article.Headline;
  document.getElementById("summary").textContent = article.Summary;
  document.getElementById("byline").textContent =
    article.Byline ? `By ${article.Byline}` : "";

  const body = document.getElementById("body");
  body.textContent = article.Body;

  // Support article.html both with and without an existing image placeholder.
  document.getElementById("lead-image")?.remove();
  const photo = createPhoto(article, "lead-image");
  if (photo) {
    photo.id = "lead-image";
    body.before(photo);
    const credit = (article.ImageCredit || "").trim();
    if (credit) {
      const caption = document.createElement("small");
      caption.textContent = "Image: " + credit;
      photo.addEventListener("error", () => caption.remove(), { once: true });
      photo.after(caption);
    }
  }

  document.getElementById("article-detail").hidden = false;
  return "";
}

async function start() {
  const status = document.getElementById("status");

  const list = document.getElementById("article-list");
  const mapped = !list && staticArticleUrl(new URLSearchParams(location.search).get("id"));
  if (mapped) { location.replace(mapped); return; }
  try {
    const articles = await loadArticles();

    status.textContent = list
      ? showArticleList(articles, list)
      : showArticle(articles);
  } catch (error) {
    console.error("Beyond Westminster:", error);
    const cached = document.getElementById("article-list");
    status.textContent = cached?.children.length
      ? "Showing the last published articles. Live updates are temporarily unavailable."
      : "Articles couldn’t be loaded. Please try again later.";
  } finally {
    if (document.getElementById("article-detail")) {
      document.dispatchEvent(new Event("bw:article-ready"));
    }
  }
}

start();
