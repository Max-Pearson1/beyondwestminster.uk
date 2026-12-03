const feedUrl = "https://docs.google.com/spreadsheets/d/e/2PACX-1vROi4nS8ZTfWyfSAFdyLl3tEDXTuuuJ3gOpSUtfQ3f1VBoJW2tVMVdkiRrBEodab32ijj6ArPav-T23/pub?gid=1740518763&single=true&output=csv";
const statusMessage = document.getElementById("status");

async function loadArticles() {
  const response = await fetch(feedUrl);
  if (!response.ok) throw new Error("Could not load the article feed.");

  const csv = await response.text();
  const result = Papa.parse(csv, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: header => header.trim()
  });

  const requiredHeaders = ["ID", "Headline", "Byline", "Section", "Summary", "Body"];
  const headers = result.meta.fields || [];
  if (!requiredHeaders.every(name => headers.includes(name))) {
    throw new Error("The feed is missing one or more expected column headings.");
  }

  return result.data.filter(row => row.ID && row.Headline);
}
function setArticleImage(image, article) {
  const filename = (article.Image || "").trim();
  if (!filename) return false;

  image.alt = (article.ImageAlt || "").trim();
  image.addEventListener("error", () => {
    image.hidden = true;
  }, { once: true });

  image.src = `./images/${encodeURIComponent(filename)}`;
  image.hidden = false;
  return true;
}
function showArticleList(articles, list) {
  statusMessage.textContent = articles.length ? "" : "No articles published yet.";

  for (const article of articles) {
    const card = document.createElement("article");
    const heading = document.createElement("h2");
    const link = document.createElement("a");
    const credit = document.createElement("p");
    const summary = document.createElement("p");

    const query = new URLSearchParams({ id: article.ID });
    link.href = `./article.html?${query}`;
    link.textContent = article.Headline;
    credit.textContent = [article.Section, article.Byline].filter(Boolean).join(" · ");
    summary.textContent = article.Summary;

    heading.append(link);
    card.append(heading, credit, summary);
    list.append(card);
  }
}

function showArticle(articles) {
  const id = new URLSearchParams(window.location.search).get("id");
  const article = articles.find(row => row.ID === id);

  if (!article) {
    statusMessage.textContent = "This article is unavailable.";
    return;
  }

  document.title = `${article.Headline} | Beyond Westminster`;
  document.getElementById("section").textContent = article.Section;
  document.getElementById("headline").textContent = article.Headline;
  document.getElementById("byline").textContent =
    article.Byline ? `By ${article.Byline}` : "";
  document.getElementById("summary").textContent = article.Summary;
  document.getElementById("body").textContent = article.Body;
  document.getElementById("article-detail").hidden = false;
  statusMessage.textContent = "";
}

async function start() {
  try {
    const articles = await loadArticles();
    const list = document.getElementById("article-list");
    if (list) {
      showArticleList(articles, list);
    } else {
      showArticle(articles);
    }
  } catch (error) {
    console.error(error);
    statusMessage.textContent = "Articles couldn’t be loaded. Please try again later.";
  }
}

start();
