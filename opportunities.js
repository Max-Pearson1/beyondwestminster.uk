(() => {
  "use strict";
  // Public listing data only; never include private submissions in this tab.
  const FEED = "https://docs.google.com/spreadsheets/d/e/2PACX-1vQ5JWeTPZAP1oThSuPxxjEQwYrW5QbXVX4YWwWvuSVCiukO-xR_iPxI7kUFY_-E4v-1RsFapnGfvg9W/pub?gid=1773107090&single=true&output=csv";
  const fields = ["ID","Title","Organisation","Category","Location","Eligibility","Deadline","Summary","URL","Last checked","Status"];
  const categories = ["Youth voice","Work experience","Training","Volunteering","Events","Funding","Other"];
  const gaId = "G-8BV3QJB8L0";
  const list = document.querySelector("#opp-list");
  const status = document.querySelector("#opp-status");
  const search = document.querySelector("#opp-search");
  const category = document.querySelector("#opp-category");
  const locationFilter = document.querySelector("#opp-location");
  const deadline = document.querySelector("#opp-deadline");
  let listings = [];
  const today = () => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/London",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(p=>[p.type,p.value]));
    return parts.year+"-"+parts.month+"-"+parts.day;
  };
  const dateKey = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(value + "T00:00:00Z");
    return !isNaN(parsed) && parsed.toISOString().slice(0,10) === value;
  };
  const dayDiff = (a,b) => (Date.parse(a) - Date.parse(b)) / 86400000;
  const valid = (raw, now) => {
    const row = Object.fromEntries(fields.map(k => [k, String(raw[k] || "").trim()]));
    if (row.Status !== "Published" || fields.some(k => !row[k]) || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(row.ID) || !categories.includes(row.Category)) return null;
    if (!dateKey(row["Last checked"]) || dayDiff(now,row["Last checked"]) < 0 || dayDiff(now,row["Last checked"]) > 30) return null;
    if (row.Deadline !== "Rolling" && (!dateKey(row.Deadline) || row.Deadline < now)) return null;
    try { const url = new URL(row.URL); if (url.protocol !== "https:" || url.username || url.password) return null; row.URL = url.href; } catch (_) { return null; }
    return row;
  };
  function node(tag, text, className) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    return el;
  }
  function dateLabel(value) {
    return value === "Rolling" ? "Rolling / ongoing" : new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(new Date(value));
  }
  function card(row) {
    const el = node("article",undefined,"opp-card");
    el.append(node("p",row.Category,"opp-tag"),node("h2",row.Title),node("p",row.Organisation,"opp-org"),node("p",row.Summary,"opp-summary"));
    const details = node("dl",undefined,"opp-details");
    for (const [label,value] of [["Location",row.Location],["Eligibility",row.Eligibility],["Deadline",dateLabel(row.Deadline)]]) {
      const pair = node("div");
      pair.append(node("dt",label),node("dd",value));
      details.append(pair);
    }
    const link = node("a","View opportunity ↗","opp-primary");
    link.href = row.URL; link.target = "_blank"; link.rel = "noopener noreferrer";
    link.addEventListener("click",() => {
      if (typeof window.gtag === "function" && window["ga-disable-" + gaId] === false) {
        window.gtag("event","opportunity_apply_click",{send_to:gaId,opportunity_id:row.ID,opportunity_category:row.Category});
      }
    });
    el.append(details,node("p","Checked "+dateLabel(row["Last checked"]),"opp-checked"),link);
    return el;
  }
  function render() {
    const q = search.value.trim().toLowerCase(), now = today();
    const visible = listings.filter(r => valid(r,now)).filter(r =>
      (!q || [r.Title,r.Organisation,r.Summary,r.Category,r.Location,r.Eligibility].join(" ").toLowerCase().includes(q)) &&
      (!category.value || r.Category === category.value) && (!locationFilter.value || r.Location === locationFilter.value) &&
      (!deadline.value || (deadline.value === "rolling" ? r.Deadline === "Rolling" : r.Deadline !== "Rolling" && (deadline.value !== "soon" || dayDiff(r.Deadline,now) <= 30))));
    list.replaceChildren(...visible.map(card));
    status.textContent = visible.length ? visible.length + (visible.length === 1 ? " opportunity" : " opportunities") : "No matching opportunities. Try changing the filters or check back soon.";
  }
  function options(select, values) {
    for (const value of [...new Set(values)].sort()) { const opt = node("option",value); opt.value=value; select.append(opt); }
  }
  window.bwPublishedOpportunities = async () => {
      const response = await fetch(FEED,{cache:"no-store",credentials:"omit"});
      if (!response.ok) throw new Error("Feed unavailable");
      const parsed = Papa.parse(await response.text(),{header:true,skipEmptyLines:"greedy",transformHeader:h=>h.trim()});
      if (parsed.errors.length || !fields.every(field=>parsed.meta.fields.includes(field))) throw new Error("Invalid feed");
      const seen = new Set();
      return parsed.data.map(r=>valid(r,today())).filter(r=>r && !seen.has(r.ID) && seen.add(r.ID)).sort((a,b)=>(a.Deadline==="Rolling"?"9999-12-31":a.Deadline).localeCompare(b.Deadline==="Rolling"?"9999-12-31":b.Deadline)||a.Title.localeCompare(b.Title));
  };
  if (!list || !status || !search || !category || !locationFilter || !deadline) return;
  for (const control of [search,category,locationFilter,deadline]) control.addEventListener(control === search ? "input" : "change",render);
  document.querySelector("#opp-clear").addEventListener("click",() => { search.value=category.value=locationFilter.value=deadline.value=""; render(); });
  async function load() {
    try {
      listings = await window.bwPublishedOpportunities();
      options(category,listings.map(r=>r.Category));
      options(locationFilter,listings.map(r=>r.Location));
      render();
    } catch (_) {
      status.textContent = "Opportunities are temporarily unavailable. Please try again later.";
    }
  }
  load();
})();