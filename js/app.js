// Buller front end (repo: bullernews). Plain JavaScript, no build step, so any static host can serve it.
// Data comes from the aggregator: data/index.json (list), data/stories/<id>.json (one story),
// data/archive.json (the older stories that index.json leaves out, made by deploy/build-extras.py),
// data/lexicon.json (the word lists for the language check).

(function () {
  "use strict";

  const app = document.getElementById("app");
  const COUNTED = ["checked", "excerpt"];  // duplicates and blocked sources are listed, not counted
  // Sections, in the order of the filter tabs. "politics" is world politics; UK and Scotland have their own.
  const CATS = { politics: "World", uk: "UK", scotland: "Scotland", economy: "Economy", health: "Health", science: "Science", technology: "Technology", crime: "Crime", cybercrime: "Cybercrime" };
  const STATUS = {
    checked: "Article read", excerpt: "Feed summary only",
    blocked: "Not read: site does not allow automated reading", duplicate: "Copy of another source"
  };
  const TYPE_LABEL = {
    emotive: "emotive", loaded: "loaded", attribution: "attribution verb", intensifier: "intensifier",
    absolute: "absolute", contextual: "context word", speculation: "speculation"
  };
  let INDEX = null, LEX = null, UNF = null;
  let ufFilter = "all", ufQuery = "";
  let filter = "all";

  // ---------- helpers ----------

  // Escape every piece of data before it goes into HTML, so data can never inject markup.
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  async function getJSON(url) {
    const r = await fetch(url, { cache: "no-cache" });
    if (!r.ok) throw new Error(url + " " + r.status);
    return r.json();
  }

  function ago(iso) {
    const t = Date.parse(iso);
    if (!t) return iso || "";
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 60) return m <= 1 ? "just now" : m + " min ago";
    const h = Math.round(m / 60);
    if (h < 24) return h + " h ago";
    const d = Math.round(h / 24);
    return d < 8 ? d + " d ago" : new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  }

  // A full date and time in the reader's own time zone, with the zone named: "18 Dec 2026, 14:36 GMT".
  function when(iso) {
    const t = Date.parse(iso);
    if (!t) return iso || "";
    return new Date(t).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric",
      hour: "2-digit", minute: "2-digit", timeZoneName: "short" });
  }

  // A stable colour per outlet, from its name, so the same outlet always looks the same.
  function outletColour(name) {
    let h = 0;
    for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) % 360;
    return `hsl(${h} 32% 34%)`;  // dark enough for white initials (contrast 4.5:1 or more)
  }
  function initials(name) {
    const w = String(name).replace(/[()]/g, "").split(/\s+/).filter(x => x && !/^(the|of|news)$/i.test(x));
    return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || "?").slice(0, 2)).toUpperCase();
  }
  function badges(outlets, max) {
    const shown = outlets.slice(0, max);
    const more = outlets.length - shown.length;
    const label = "Outlets: " + shown.join(", ") + (more > 0 ? ` and ${more} more` : "");
    return `<span class="badges" role="img" aria-label="${esc(label)}">${shown.map(o =>
      `<span class="badge-o" style="background:${outletColour(o)}" title="${esc(o)}">${esc(initials(o))}</span>`).join("")}${
      more > 0 ? `<span class="badge-o badge-more" title="${more} more">+${more}</span>` : ""}</span>`;
  }

  function agreeColour(p) { return p >= 75 ? "var(--agree-1)" : p >= 40 ? "var(--agree-2)" : "var(--agree-3)"; }
  function toneColour(i) { return i < 20 ? "var(--tone-0)" : i < 40 ? "var(--tone-1)" : i < 60 ? "var(--tone-2)" : "var(--tone-3)"; }
  function toneLabel(i) { return i < 20 ? "Neutral" : i < 40 ? "Mild" : i < 60 ? "Marked" : "Strong"; }

  // A ring gauge: value 0-100, centre text, colour.
  function gauge(value, text, colour, title, sub) {
    const r = 22, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, value || 0));
    return `<div class="gauge"><svg viewBox="0 0 54 54" role="img" aria-label="${esc(title)}: ${esc(text)}">
      <circle class="g-bg" cx="27" cy="27" r="${r}"/>
      <circle class="g-fg" cx="27" cy="27" r="${r}" stroke="${colour}" stroke-dasharray="${(c * v / 100).toFixed(1)} ${c.toFixed(1)}"/>
      <text class="g-num" x="27" y="27">${esc(text)}</text></svg>
      <div class="g-label"><b>${esc(title)}</b>${esc(sub || "")}</div></div>`;
  }

  // ---------- story list ----------

  function card(s, hero) {
    const cat = CATS[s.category] ? s.category : "";
    const tone = s.tone ? s.tone.mean : null;
    const inner = `
      <span class="chip-cat ${cat}">${esc(CATS[cat] || "Story")}</span>
      ${s.draft ? '<span class="pill warn">Draft</span>' : ""}
      ${(s.version || 1) > 1 ? `<span class="pill upd-pill" title="Written ${esc(when(s.writtenAt))}. Updated ${esc(when(s.updatedAt))}.">Updated</span>` : ""}
      ${(s.factChecks || []).length ? `<span class="pill fc-pill" title="A related claim was rated by Snopes">Snopes: ${esc(s.factChecks[0].rating)}</span>` : ""}
      <h3>${esc(s.title)}</h3>
      <p class="lede">${esc(s.lede || "")}</p>
      <div class="card-foot">
        ${badges(s.outlets || [], 5)}
        <span>${s.sourcesCounted} sources${s.regions && s.regions.length > 1 ? " · " + s.regions.length + " regions" : ""} · ${((s.version || 1) > 1 ? "updated " : "written ") + esc(ago(s.updatedAt))}</span>
      </div>`;
    if (!hero) return `<a class="card story-card ${cat}" href="#/story/${encodeURIComponent(s.id)}">${inner}</a>`;
    return `<div class="card hero">
      <a class="story-card ${cat}" href="#/story/${encodeURIComponent(s.id)}">${inner}</a>
      <div class="hero-side">
        ${gauge(s.consensus, (s.consensus || 0) + "%", agreeColour(s.consensus), "Consensus", "of claims are backed by most sources")}
        ${tone != null ? gauge(tone, String(tone), toneColour(tone), "Language: " + toneLabel(tone), "average emotive score, range " + s.tone.min + "–" + s.tone.max) : ""}
        ${s.disputed ? `<div class="g-label"><b>${s.disputed} disputed point${s.disputed > 1 ? "s" : ""}</b>sources give different versions</div>` : ""}
      </div></div>`;
  }

  function renderList() {
    document.title = "Buller — one story, every source";
    const all = INDEX.stories;
    const list = filter === "all" ? all : all.filter(s => s.category === filter);
    const tabs = [["all", "All stories"], ...Object.entries(CATS)].map(([k, v]) =>
      `<button class="tab" data-cat="${k}" aria-pressed="${filter === k}">${k !== "all" ? `<span class="dot ${k}"></span>` : ""}${v}</button>`).join("");

    let body;
    if (!list.length) {
      body = `<div class="card empty">No stories in this section yet. The aggregator runs every 3 hours.</div>`;
    } else {
      const [first, ...rest] = list;
      body = card(first, true) + (rest.length ? `<div class="section-h">More stories</div><div class="grid">${rest.map(s => card(s)).join("")}</div>` : "");
    }
    // The RSS link follows the chosen section: all stories, or that section's own feed.
    const rss = filter === "all" ? `<a class="rss-link" href="feed.xml">RSS feed of all stories</a>`
      : `<a class="rss-link" href="feeds/${esc(filter)}.xml">RSS feed of ${esc(CATS[filter])} stories</a>`;
    app.innerHTML = `<h1 class="sr-only">Latest stories</h1><div class="tabs" role="toolbar" aria-label="Sections">${tabs}</div><div class="section-row"><div class="section-h">Latest</div>${rss}</div>${body}
      <a class="card uf-teaser" id="to-archive" href="#/archive"><strong>Archive</strong>
        <span>This page shows the newest stories. Find the older ${filter === "all" ? "" : esc(CATS[filter]) + " "}stories in the archive →</span></a>
      <a class="card uf-teaser" href="#/unfiltered"><strong>Unfiltered</strong>
        <span>Every other headline from the last day and a half, not yet analysed by Buller. Read with care →</span></a>`;
    app.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => { filter = b.dataset.cat; renderList(); }));
    // The archive opens on the section that the reader chose here.
    document.getElementById("to-archive").addEventListener("click", () => { arFilter = filter; arQuery = ""; });
  }

  // ---------- one story ----------

  function counted(st) { return st.sources.filter(s => COUNTED.includes(s.status)); }
  function src(st, id) { return st.sources.find(s => s.id === id) || {}; }

  function tally(st, ids) {
    const total = counted(st).length;
    const ok = (ids || []).filter(id => COUNTED.includes(src(st, id).status));
    return { n: ok.length, total, pct: total ? Math.round(ok.length / total * 100) : 0, ids: ok };
  }

  function links(st, ids) {
    return ids.map(id => { const s = src(st, id);
      return `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.outlet)}</a>`; }).join("");
  }

  function claimRow(st, text, ids, note) {
    const t = tally(st, ids);
    return `<div class="claim">
      <div class="claim-head"><span class="claim-text">${esc(text)}</span>
        <span class="claim-count"><b>${t.n}</b> of ${t.total} · ${t.pct}%</span></div>
      <div class="bar" role="img" aria-label="${t.pct}% of sources"><span style="width:${t.pct}%;background:${agreeColour(t.pct)}"></span></div>
      <div class="src-links">${links(st, t.ids)}</div>
      ${note ? `<div class="note">${esc(note)}</div>` : ""}</div>`;
  }

  function claimsHtml(st) {
    return st.claims.map(c => {
      if (c.variants) {
        const best = Math.max(...c.variants.map(v => tally(st, v.reportedBy).pct));
        return { score: best - 0.5, html: `<div class="claim"><div class="dispute">
          <div class="dispute-title">${esc(c.text)} <span class="pill warn">Sources differ</span></div>
          <div class="variants">${c.variants.map(v => `<div class="variant">${claimRow(st, v.text, v.reportedBy)}</div>`).join("")}</div>
          ${c.note ? `<div class="note">${esc(c.note)}</div>` : ""}</div></div>` };
      }
      return { score: tally(st, c.reportedBy).pct, html: claimRow(st, c.text, c.reportedBy, c.note) };
    }).sort((a, b) => b.score - a.score).map(x => x.html).join("");
  }

  function languageHtml(st) {
    const L = st.language;
    if (!L || !L.sources || !L.sources.length) return "";
    const rows = L.sources.slice().sort((a, b) => b.index - a.index).map(r => {
      const s = src(st, r.id);
      const words = (r.top || []).map(([w, t, k]) => `<span class="wchip">${esc(w)} <i>${esc(TYPE_LABEL[t] || t)}${k > 1 ? " ×" + k : ""}</i></span>`).join("");
      return `<div class="tone-row">
        <div class="tone-name">${esc(s.outlet)}<small>${esc(r.label)} · headline ${esc(r.headlineLabel.toLowerCase())} · ${esc(r.basis)}${r.lowConfidence ? " · short text, low confidence" : ""}</small></div>
        <div class="tone-wrap"><div class="tone-track"></div>
          <div class="tone-fill" style="width:${r.index}%;background:${toneColour(r.index)}"></div>
          <div class="tone-head" style="left:calc(${r.headlineIndex}% - 2px)" title="Headline: ${r.headlineIndex}"></div></div>
        <div class="tone-num" title="Emotive score 0-100">${r.index}</div>
        ${words ? `<div class="tone-words">${words}</div>` : ""}
      </div>`;
    }).join("");
    const framing = (st.framing || []).length ? `<h3 class="section-h">Word choices that frame the event</h3>
      <ul class="check-list">${st.framing.map(f => `<li><strong>${esc(src(st, f.source).outlet || f.source)}:</strong> ${esc(f.text)}</li>`).join("")}</ul>` : "";
    return `<section id="language"><h2>Language</h2>
      <p class="h-sub">How much each source uses words that push a feeling or a judgement. 0 is plain reporting. The bar is the article; the dark mark is its headline. Average ${L.mean}, range ${L.min}–${L.max}.</p>
      <div class="card pad">${rows}
        <div class="legend"><span style="--c:var(--tone-0)">Neutral 0–19</span><span style="--c:var(--tone-1)">Mild 20–39</span><span style="--c:var(--tone-2)">Marked 40–59</span><span style="--c:var(--tone-3)">Strong 60+</span></div>
        ${framing}</div>
      <p class="note">A word-list count, not a verdict. It cannot see sarcasm or context, and a war report will use some strong words because the events are strong. <a href="#/method">How the score works</a>.</p>
    </section>`;
  }

  // Fact-checks from Snopes that match this story by word similarity. Snopes rates one claim,
  // not the whole story, so the claim is shown next to the rating, with a link to Snopes's page.
  function factChecksHtml(st) {
    const fcs = st.factChecks || [];
    if (!fcs.length) return "";
    return `<section id="factchecks"><h2>Fact-checks</h2>
      <p class="h-sub">Snopes has checked claims related to this story. Each rating is Snopes's verdict on one claim, not on this story or its sources.</p>
      <div class="fc-list">${fcs.map(f => `<a class="card fc" href="${esc(f.url)}" target="_blank" rel="noopener noreferrer">
        <div class="fc-rating"><span class="fc-label">${esc(f.rating || "Report")}</span><span class="fc-by">Snopes${f.date ? " · " + esc(f.date) : ""}</span></div>
        <div class="fc-body"><div class="fc-title">${esc(f.title)}</div>
          ${f.claim ? `<div class="fc-claim"><b>Claim checked:</b> ${esc(f.claim)}</div>` : ""}
          <div class="fc-go">Read the full fact-check on Snopes →</div></div></a>`).join("")}</div>
      <p class="note">Matched automatically by shared words, so a match can be loose. Ratings belong to Snopes; read their page for the evidence.</p>
    </section>`;
  }

  // ---------- versions ----------
  // The pipeline gives each story writtenAt, updatedAt, version and history (newest first). Each history
  // entry has its time, a note on what changed, the sources and claims it added or removed, and the
  // account as it read in that version. Old stories may have no history: they show as version 1.

  function history(st) {
    if (st.history && st.history.length) return st.history;
    return [{ version: 1, at: st.writtenAt || st.updatedAt || st.updated, note: "", summary: st.summary }];
  }

  function timesHtml(st) {
    const v = st.version || 1;
    const written = st.writtenAt || st.updatedAt || st.updated;
    const parts = [`<span title="${esc(when(written))}">Written ${esc(when(written))}</span>`];
    if (v > 1) parts.push(`<a href="#/story/${encodeURIComponent(st.id)}" data-jump="updates"><b>Updated ${esc(when(st.updatedAt))}</b> (version ${v})</a>`);
    return parts.join(" &middot; ");
  }

  function latestUpdateHtml(st) {
    const h = history(st);
    if ((st.version || 1) < 2 || !h[0] || !h[0].note) return "";
    return `<div class="upd-latest"><span class="pill upd-pill">Update</span> <b>${esc(when(h[0].at))}:</b> ${esc(h[0].note)}
      <a href="#/story/${encodeURIComponent(st.id)}" data-jump="updates">See all changes</a></div>`;
  }

  function changeList(label, items) {
    return items && items.length ? `<div class="upd-change"><span class="muted">${label}:</span><ul>${items.map(t => `<li>${esc(t)}</li>`).join("")}</ul></div>` : "";
  }

  function updatesHtml(st) {
    const h = history(st);
    const rows = h.map((e, i) => `<li class="upd${i === 0 ? " now" : ""}">
        <div class="upd-head"><b>Version ${esc(e.version)}</b>${i === 0 ? ' <span class="pill">Current</span>' : ""}
          <span class="upd-time">${esc(when(e.at))}</span></div>
        ${e.note ? `<p class="upd-note">${esc(e.note)}</p>` : ""}
        ${e.sourcesAdded && e.sourcesAdded.length ? `<div class="upd-change"><span class="muted">Sources added:</span> ${e.sourcesAdded.map(esc).join(", ")}</div>` : ""}
        ${e.sourcesRemoved && e.sourcesRemoved.length ? `<div class="upd-change"><span class="muted">Sources no longer used:</span> ${e.sourcesRemoved.map(esc).join(", ")}</div>` : ""}
        ${changeList("New claims", e.claimsAdded)}
        ${changeList("Claims removed or reworded", e.claimsRemoved)}
        ${i > 0 && e.summary && e.summary.length ? `<details class="upd-old"><summary>The combined account in version ${esc(e.version)}${e.outlets ? ", from " + e.outlets.length + " sources" : ""}</summary>
          ${e.title && e.title !== st.title ? `<p><b>${esc(e.title)}</b></p>` : ""}${e.summary.map(s => `<p>${esc(s)}</p>`).join("")}</details>` : ""}
      </li>`).join("");
    return `<section id="updates"><h2>Updates</h2>
      <p class="h-sub">When more sources report the event, we write the story again. Each version is kept here, newest first, so you can see how the story changed. Times are in your time zone.</p>
      <ol class="card pad upd-list">${rows}</ol></section>`;
  }

  function renderStory(st) {
    document.title = st.title + " — Buller";
    const cs = counted(st);
    const strong = st.claims.filter(c => !c.variants && tally(st, c.reportedBy).pct > 50).length;  // backed by most sources
    const consensus = st.claims.length ? Math.round(strong / st.claims.length * 100) : 0;
    const disputed = st.claims.filter(c => c.variants).length;
    const regions = [...new Set(cs.map(s => s.region).filter(Boolean))];
    const L = st.language;
    const p = st.primarySource;

    const heads = (st.headlineChecks || []).map(h => `<div class="card pad">
      <div class="muted">What was said (as reported by ${esc(src(st, h.quoteSource).outlet || "")}):</div>
      <div class="quote">“${esc(h.quote)}”</div>
      <ul class="check-list">${h.findings.map(f => `<li><strong>${esc(src(st, f.source).outlet || f.source)}:</strong> ${esc(f.text)}</li>`).join("")}</ul></div>`).join("");

    const sources = st.sources.map(s => `<div class="card source">
      <div class="s-outlet">${badges([s.outlet], 1)} <a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.outlet)}</a></div>
      <div class="s-head">${esc(s.headline)}</div>
      <div class="s-meta">${esc(s.region || "")}${s.region ? " · " : ""}${esc(s.date || "")}<br>
        <span class="pill ${COUNTED.includes(s.status) ? "" : "warn"}">${esc(STATUS[s.status] || s.status)}</span>
        ${s.copyOf ? "of " + esc(src(st, s.copyOf).outlet || s.copyOf) : ""}
        ${s.reusesFrom ? "Reuses " + s.reusesFrom.map(r => esc(src(st, r).outlet || r)).join(", ") : ""}</div></div>`).join("");

    const fcHtml = factChecksHtml(st);
    const crossHtml = crossChecksHtml(st);
    const toc = [["account", "Combined account"], crossHtml ? ["other", "Other Buller reporting"] : null,
      ["claims", "Claim by claim"], heads ? ["headlines", "Headlines"] : null,
      fcHtml ? ["factchecks", "Fact-checks"] : null, L ? ["language", "Language"] : null, ["updates", "Updates"], ["sources", "Sources"]].filter(Boolean);

    app.innerHTML = `
      <a class="back" href="#/">← All stories</a>
      <div class="story-head">
        <span class="chip-cat ${esc(st.category)}">${esc(CATS[st.category] || "Story")}</span>
        ${st.draft ? '<span class="pill warn">Draft: thin coverage</span>' : ""}
        <h1>${esc(st.title)}</h1>
        <div class="meta">${cs.length} sources compared${regions.length ? " from " + regions.length + " region" + (regions.length > 1 ? "s" : "") : ""} · ${timesHtml(st)}</div>
        ${latestUpdateHtml(st)}
        ${conjectureBoxHtml(st)}
      </div>
      <div class="stats">
        <div class="card">${gauge(consensus, consensus + "%", agreeColour(consensus), "Consensus", `${strong} of ${st.claims.length} claims are backed by most sources`)}</div>
        <div class="card">${gauge(Math.min(100, disputed * 25), String(disputed), "var(--tone-2)", "Disputed points", "sources give different versions")}</div>
        ${L ? `<div class="card">${gauge(L.mean, String(L.mean), toneColour(L.mean), "Language: " + toneLabel(L.mean), "emotive score, range " + L.min + "–" + L.max)}</div>` : ""}
        ${p ? `<div class="card"><div class="g-label"><b>Primary source</b>${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.label)}</a>` : esc(p.label)}
          <br><span class="pill ${p.status === "not-checked" ? "warn" : ""}">${p.status === "not-checked" ? "Not yet checked" : "Checked"}</span>
          ${p.note ? `<div class="note">${esc(p.note)}</div>` : ""}</div></div>` : ""}
      </div>
      <div class="story-layout">
        <nav class="toc" aria-label="On this page">${toc.map(([id, t]) => `<a href="#/story/${encodeURIComponent(st.id)}" data-jump="${id}">${t}</a>`).join("")}</nav>
        <div class="story-body">
          <section id="account"><h2>Combined account</h2>
            <p class="h-sub">Written in our own words from the claims below. Shared points first, differences last.</p>
            <div class="card account">${st.summary.map(s => `<p>${esc(s)}</p>`).join("")}</div></section>
          ${crossHtml}
          <section id="claims"><h2>Claim by claim</h2>
            <p class="h-sub">How many of the ${cs.length} sources state each claim. Tap an outlet to read the original.</p>
            <div class="card claims">${claimsHtml(st)}</div></section>
          ${heads ? `<section id="headlines"><h2>Headline vs. what was said</h2>${heads}</section>` : ""}
          ${fcHtml}
          ${languageHtml(st)}
          ${updatesHtml(st)}
          <section id="sources"><h2>Sources</h2>
            <p class="h-sub">${st.sources.length} found · ${cs.length} counted. Copies and sites we could not read are listed but not counted.</p>
            <div class="sources">${sources}</div></section>
        </div>
      </div>`;
    // In-page links use a click handler, because the # part of the URL is the router's.
    app.querySelectorAll("[data-jump]").forEach(a => a.addEventListener("click", e => {
      e.preventDefault();
      document.getElementById(a.dataset.jump).scrollIntoView({ behavior: REDUCE_MOTION.matches ? "auto" : "smooth" });
    }));
  }

  // ---------- archive page ----------
  // Every live story that is no longer in the home page list, newest first, grouped by day.

  let ARC = null, arFilter = "all", arQuery = "";

  function renderArchiveList() {
    const q = arQuery.trim().toLowerCase();
    const items = ARC.stories.filter(s => (arFilter === "all" || s.category === arFilter) &&
      (!q || (s.title + " " + (s.lede || "")).toLowerCase().includes(q)));
    const box = document.getElementById("ar-list");
    if (!items.length) {
      box.innerHTML = `<div class="card empty">${q ? "No older stories match." : "No older stories in this section yet."} The newest stories are on the <a href="#/">Stories</a> page.</div>`;
      return;
    }
    let html = "", day = "";
    for (const s of items) {
      const d = new Date(s.updatedAt).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
      if (d !== day) { html += `${day ? "</div>" : ""}<h2 class="section-h">${esc(d)}</h2><div class="card uf-day">`; day = d; }
      html += `<div class="ar-item">
        <a class="uf-title" href="#/story/${encodeURIComponent(s.id)}">${esc(s.title)}</a>
        <div class="uf-meta"><span class="chip-cat ${esc(s.category)}">${esc(CATS[s.category] || "Story")}</span> ${esc(s.sourcesCounted)} sources${s.draft ? ' <span class="pill warn">Draft</span>' : ""}</div></div>`;
    }
    box.innerHTML = html + "</div>";
  }

  async function renderArchive() {
    document.title = "Archive — Buller";
    if (!ARC) ARC = await getJSON("data/archive.json");
    const tabs = [["all", "All stories"], ...Object.entries(CATS)].map(([k, v]) =>
      `<button class="tab" data-cat="${k}" aria-pressed="${arFilter === k}">${k !== "all" ? `<span class="dot ${k}"></span>` : ""}${v}</button>`).join("");
    app.innerHTML = `
      <div class="prose"><h1>Archive</h1>
        <p>Older Buller stories, newest first. Each day shows the stories that we last updated on that day. The newest stories are on the <a href="#/">Stories</a> page.</p></div>
      <div class="uf-tools">
        <div class="tabs" role="toolbar" aria-label="Sections">${tabs}</div>
        <input class="uf-search" type="search" placeholder="Search older stories" aria-label="Search older stories" value="${esc(arQuery)}">
      </div>
      <div id="ar-list"></div>`;
    app.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => { arFilter = b.dataset.cat; renderArchive(); }));
    const input = app.querySelector(".uf-search");
    input.addEventListener("input", () => { arQuery = input.value; renderArchiveList(); });
    renderArchiveList();
  }

  // ---------- unfiltered page ----------
  // Every recent headline that Buller has not analysed, with a link to the original.
  // Articles used as sources in a written story are left out by the pipeline; they are on the Stories page.

  function dayLabel(iso) {
    const d = new Date(iso), now = new Date();
    const y = new Date(now); y.setDate(now.getDate() - 1);
    if (d.toDateString() === now.toDateString()) return "Today";
    if (d.toDateString() === y.toDateString()) return "Yesterday";
    return d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  }

  function renderUnfilteredList() {
    const q = ufQuery.trim().toLowerCase();
    const items = UNF.items.filter(i => (ufFilter === "all" || i.category === ufFilter) &&
      (!q || (i.title + " " + i.outlet + " " + (i.region || "")).toLowerCase().includes(q)));
    const box = document.getElementById("uf-list");
    if (!items.length) { box.innerHTML = `<div class="card empty">No headlines match.</div>`; return; }
    let html = "", day = "";
    for (const i of items) {
      const d = dayLabel(i.published);
      if (d !== day) { html += `${day ? "</div>" : ""}<div class="section-h">${esc(d)}</div><div class="card uf-day">`; day = d; }
      const t = new Date(i.published).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
      html += `<div class="uf-item">
        <span class="uf-time">${esc(t)}</span>
        ${badges([i.outlet], 1)}
        <div class="uf-main">
          <a class="uf-title" href="${esc(i.url)}" target="_blank" rel="noopener noreferrer">${esc(i.title)}</a>
          <div class="uf-meta"><span class="chip-cat ${esc(i.category)}">${esc(CATS[i.category] || "")}</span> ${esc(i.outlet)}${i.region ? " · " + esc(i.region) : ""}
            ${i.story ? ` · <a class="uf-story" href="#/story/${encodeURIComponent(i.story.id)}">Buller has analysed this event →</a>` : ""}</div>
        </div></div>`;
    }
    box.innerHTML = html + "</div>";
  }

  async function renderUnfiltered() {
    document.title = "Unfiltered — Buller";
    if (!UNF) UNF = await getJSON("data/unfiltered.json");
    // Show only the sections that have headlines now.
    const tabs = [["all", "All headlines"], ...Object.entries(CATS).filter(([k]) => UNF.items.some(i => i.category === k))].map(([k, v]) =>
      `<button class="tab" data-cat="${k}" aria-pressed="${ufFilter === k}">${k !== "all" ? `<span class="dot ${k}"></span>` : ""}${v}</button>`).join("");
    app.innerHTML = `
      <h1 class="sr-only">Unfiltered headlines</h1>
      <div class="uf-warning card" role="note">
        <strong>Unfiltered: not analysed.</strong>
        These are headlines from the last ${UNF.windowHours} hours, as the outlets published them. Buller has not compared, checked or scored them.
        Headlines often say more than the article supports. Read the original before you rely on one.
        Stories that Buller has analysed are on the <a href="#/">Stories</a> page.
      </div>
      <div class="uf-tools">
        <div class="tabs" role="toolbar" aria-label="Sections">${tabs}</div>
        <input class="uf-search" type="search" placeholder="Search headlines, outlets, regions" aria-label="Search headlines" value="${esc(ufQuery)}">
      </div>
      <div id="uf-list"></div>`;
    app.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => { ufFilter = b.dataset.cat; renderUnfiltered(); }));
    const input = app.querySelector(".uf-search");
    input.addEventListener("input", () => { ufQuery = input.value; renderUnfilteredList(); });
    renderUnfilteredList();
  }

  // ---------- Claude's conjectures page ----------
  // data/conjectures.json: Anthropic's catalogue (number, title, link, Anthropic's own label), copied once a day,
  // plus Buller's label. "proven" only when a live Buller story, from at least 2 sources, reports a confirmation.

  let CJ = null, cjFilter = "all", cjQuery = "";
  const CJ_STATUS = { conjecture: "Conjecture", finding: "Finding" };

  // Catalogue titles use *italics* for species names. Escape first, then turn *x* into <em>x</em>.
  function cjTitle(s) { return esc(s).replace(/\*([^*]+)\*/g, "<em>$1</em>"); }
  function cjPlain(s) { return String(s || "").replace(/\*/g, ""); }
  function verdictPill(v) {
    return v === "proven" ? `<span class="pill cj-proven">Proven</span>` : `<span class="pill cj-open">Not proven</span>`;
  }
  function anthropicLabel(c) {
    const s = CJ_STATUS[c.catalogueStatus] || c.catalogueStatus || "";
    return s ? `Anthropic's label: ${esc(s)}${c.beingTested ? ", being tested" : ""}` : "";
  }

  function renderConjectureList() {
    const q = cjQuery.trim().toLowerCase();
    const items = CJ.conjectures.filter(c => (cjFilter === "all" || c.verdict === cjFilter) &&
      (!q || (cjPlain(c.title) + " " + c.number).toLowerCase().includes(q)));
    const box = document.getElementById("cj-list");
    if (!items.length) { box.innerHTML = `<div class="card empty">No conjectures match.</div>`; return; }
    box.innerHTML = `<div class="card cj-day">${items.map(c => `<div class="cj-item">
      <span class="cj-num">${esc(c.number)}</span>
      <div class="cj-main">
        <a class="cj-title" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${cjTitle(c.title)}</a>
        <div class="cj-meta">${verdictPill(c.verdict)}${anthropicLabel(c)}${c.published ? " · published " + esc(c.published) : ""}</div>
        ${c.verdict === "proven" ? `<div class="cj-proof">
          ${c.proof ? `Proof: <a href="${esc(c.proof.url)}" target="_blank" rel="noopener noreferrer">${esc(c.proof.label)}</a> · ` : ""}
          <a href="#/story/${encodeURIComponent(c.provenStory)}">Read the Buller story →</a></div>`
        : (c.stories || []).length ? `<div class="cj-proof">In the news: ${c.stories.map(s =>
          `<a href="#/story/${encodeURIComponent(s.id)}">${esc(s.title)}</a>`).join(" · ")}</div>` : ""}
      </div></div>`).join("")}</div>`;
  }

  async function renderConjectures() {
    document.title = "Claude's conjectures — Buller";
    if (!CJ) CJ = await getJSON("data/conjectures.json");
    const all = CJ.conjectures;
    const n = k => k === "all" ? all.length : all.filter(c => c.verdict === k).length;
    const tabs = [["all", "All"], ["proven", "Proven"], ["not-proven", "Not proven"]].map(([k, v]) =>
      `<button class="tab" data-v="${k}" aria-pressed="${cjFilter === k}">${v} <span class="muted">${n(k)}</span></button>`).join("");
    app.innerHTML = `
      <div class="prose cj-intro">
        <h1>Claude's conjectures</h1>
        <p>In December 2026, Anthropic published a catalogue of possible discoveries in biology. Thousands of Claude AI agents studied public data, such as genome sequences, and found patterns that could change what we know about living things. Anthropic's scientists checked each idea and wrote it up with its evidence, why it could be important, and how to test it.</p>
        <p>Anthropic calls these ideas <strong>conjectures</strong>: claims with strong evidence that experiments have not yet confirmed. Anthropic says that some will prove false and that some may already be known. It offers grants to scientists who test them.</p>
        <p>This page lists every conjecture in the catalogue, with a link to Anthropic's page for it. Each one has one of two labels:</p>
        <ul>
          <li>${verdictPill("not-proven")} The normal state. No confirmation has been reported in the news that Buller reads.</li>
          <li>${verdictPill("proven")} At least two news sources report that experiments or a published study confirmed it. We then write a story about it and link to the proof.</li>
        </ul>
        <p>"Anthropic's label" is the catalogue's own status, shown as Anthropic gives it. It is not Buller's verdict.</p>
        <p class="note">Disclosure: Buller's stories are written by Claude, which Anthropic makes. We copy the list from <a href="${esc(CJ.catalogue)}" target="_blank" rel="noopener noreferrer">Anthropic's catalogue</a> once a day${CJ.refreshed ? " (last copied " + esc(when(CJ.refreshed)) + ")" : ""}. Read the catalogue for the evidence.</p>
      </div>
      <div class="uf-tools">
        <div class="tabs" role="toolbar" aria-label="Filter by label">${tabs}</div>
        <input class="uf-search" type="search" placeholder="Search conjectures" aria-label="Search conjectures" value="${esc(cjQuery)}">
      </div>
      <div id="cj-list"></div>`;
    app.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => { cjFilter = b.dataset.v; renderConjectures(); }));
    const input = app.querySelector(".uf-search");
    input.addEventListener("input", () => { cjQuery = input.value; renderConjectureList(); });
    renderConjectureList();
  }

  // A story about one conjecture shows which one, Buller's label and the proof.
  function conjectureBoxHtml(st) {
    const c = st.conjecture;
    if (!c || !c.title) return "";
    return `<div class="card cj-box">${verdictPill(c.verdict)}
      This story is about <a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">Claude's conjecture ${esc(c.number)}</a>: ${cjTitle(c.title)}
      ${c.verdict === "proven" && c.proof ? `<div>Proof: <a href="${esc(c.proof.url)}" target="_blank" rel="noopener noreferrer">${esc(c.proof.label)}</a></div>` : ""}
      <div class="note">Disclosure: Buller's stories are written by Claude, which Anthropic makes. <a href="#/conjectures">All of Claude's conjectures</a></div></div>`;
  }

  // ---------- method page ----------

  async function renderMethod() {
    document.title = "How it works — Buller";
    if (!LEX) { try { LEX = await getJSON("data/lexicon.json"); } catch (e) { LEX = null; } }
    const lex = LEX ? Object.keys(LEX.weights).map(t => `<h3>${esc(TYPE_LABEL[t] || t)} <span class="muted">· weight ${LEX.weights[t]}</span></h3>
      <p class="muted">${esc((LEX._notes || {})[t] || "")}</p>
      <div class="lex-list">${(LEX[t] || []).map(w => `<span class="wchip">${esc(w)}</span>`).join("")}</div>`).join("") : "";
    app.innerHTML = `<div class="prose">
      <h1 class="story-head" style="font:700 2rem var(--serif);border:0">How it works</h1>
      <h2>What we are for</h2>
      <p><em>Buller</em> is Scots for a loud roar, and for blustering talk and nonsense. This site is here to cut through it.</p>
      <p>Most people now get their news from a few outlets, chosen for them by feeds and algorithms. Each outlet curates the story, and many tell it in a way that steers how the reader feels about it.</p>
      <p>We pull the coverage of one event from many outlets in many countries and analyse it as one set of data. You see what most sources say, where they differ, and how they say it, side by side.</p>
      <p>No site can be free of every agenda, and we say ours openly: we look for the truth, but we do not define it. We cannot prove what is true. We can only show what was said, find what the sources have in common, and measure the language they use. The conclusion is yours to make.</p>
      <p><strong>Which sources we use.</strong> We do not choose outlets for their views, and we do not decide which ones can be trusted. We aim to include every news outlet that has a public RSS feed and allows us to read it. If an outlet is missing, it has no public feed, its site does not allow automated reading, or we have not added it yet. <a href="https://www.facebook.com/profile.php?id=61597410826988" target="_blank" rel="noopener">Tell us</a>, and we will look at it.</p>
      <h2>How a story is made</h2>
      <ol class="steps">
        <li><strong>Find.</strong> Every 3 hours we read public news feeds from outlets in the UK, Europe, the USA, the Middle East, Asia and Australia, in nine sections: world politics, the UK, Scotland, the economy, health, science, technology, crime and cybercrime. Scottish outlets include BBC Scotland, STV News, The Herald, The Scotsman, The National, the Daily Record and The Press and Journal.</li>
        <li><strong>Group.</strong> Articles about the same event become one story, by the words they share. A story needs at least 2 different outlets.</li>
        <li><strong>Remove copies.</strong> A syndicated copy counts once, under the original.</li>
        <li><strong>Split into claims.</strong> Each article is broken into short factual claims, in neutral words.</li>
        <li><strong>Count.</strong> For each claim we count the sources that state it. The percentage is that count divided by the sources we could read.</li>
        <li><strong>Show differences.</strong> When sources give different versions of a point, each version gets its own count.</li>
        <li><strong>Measure language.</strong> A word-list check scores how emotive each source is (see below).</li>
        <li><strong>Link.</strong> Every claim links to the articles that state it.</li>
      </ol>
      <h2>Limits</h2>
      <p>Many sources saying something does not prove it. Outlets often copy one report. That is why we show counts, not only percentages, and point to the primary source when one exists.</p>
      <p>We respect robots.txt. If a site does not allow automated reading, we list it as not read and do not count it. We never get around paywalls or blocks.</p>
      <p>The combined account uses our own words. A story is rejected automatically if it repeats 12 or more words in a row from any source.</p>
      <h2>Updates</h2>
      <p>Each story shows when it was first written and, if it changed, when it was last updated. When more outlets report an event, we write its story again from all the sources. The new version must say what changed. We never delete an old version: the story's <strong>Updates</strong> section lists every version, newest first, with its time, the note on what changed, the sources and claims it added or removed, and the combined account as it read then.</p>
      <h2>Unfiltered</h2>
      <p>The <a href="#/unfiltered">Unfiltered</a> page lists every other recent headline from the same feeds, with a link to the article. We have not analysed these. They are there so you can see what else journalists are reporting. When we analyse an event, its source articles move off Unfiltered and into a story.</p>
      <h2>Fact-checks</h2>
      <p>When <a href="https://www.snopes.com/" target="_blank" rel="noopener noreferrer">Snopes</a> has checked a claim related to a story, we show their rating and link to their page. We match fact-checks to stories by shared words and dates, so a match can be loose. The rating is Snopes's verdict on one claim, not ours, and not a verdict on the story. We take only the rating, the title, the checked claim and the link; Snopes's text is never used to write our stories.</p>
      <h2>Claude's conjectures</h2>
      <p>The <a href="#/conjectures">Claude's conjectures</a> page lists the possible biology discoveries in Anthropic's Claude Conjectures catalogue, with a link to each one. We copy the list once a day. Each conjecture is "Not proven" until at least two news sources report that experiments or a published study confirmed it. Then we write a story about it, mark it "Proven" and link to the proof. Buller's stories are written by Claude, which Anthropic makes.</p>
      <h2>The language score</h2>
      <p>We count words that tell the reader how to feel or what to think, rather than what happened. Each type has a weight. The weighted count per 100 words becomes a score from 0 to 100, on a curve, so a single word cannot max it out. The headline is scored apart, because a calm article under a heated headline is common.</p>
      <p><strong>Neutral</strong> 0–19 · <strong>Mild</strong> 20–39 · <strong>Marked</strong> 40–59 · <strong>Strong</strong> 60+</p>
      <p>Only the outlet's own words count: text inside double quotation marks is the speaker's, so it is left out. It is a count, not a verdict. It cannot see sarcasm or context. "Speculation" words are shown on their own and do not add to the score. These are the current lists${LEX ? " (version " + esc(LEX.version) + ")" : ""}:</p>
      ${lex}
    </div>`;
  }

  // ---------- other Buller reporting (cross-story check) ----------
  // Notes where this story does not line up with another Buller story: a conflict, a claim that says more than
  // other reporting supports, missing context, or the same event written twice. Each note links to that story.
  const CROSS_LABEL = { conflict: "Conflicts with", overstated: "May overstate: compare", context: "Context in", sameEvent: "Same event as" };
  function crossChecksHtml(st) {
    const cc = st.crossChecks || [];
    if (!cc.length) return "";
    return `<section id="other"><h2>Other Buller reporting</h2>
      <p class="h-sub">Where this story does not fully line up with our other stories. These notes compare our stories with each other. They do not add facts from outside the sources.</p>
      <div class="card cross">${cc.map(x => `<div class="cross-item">
        <span class="pill ${x.type === "conflict" || x.type === "overstated" ? "warn" : ""}">${esc(CROSS_LABEL[x.type] || "See also")}</span>
        <a href="#/story/${encodeURIComponent(x.story)}">${esc(x.title || "another story")}</a>
        <p>${esc(x.text)}</p></div>`).join("")}</div></section>`;
  }

  // ---------- router ----------

  const REDUCE_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");
  let firstRoute = true;

  async function route() {
    const parts = location.hash.replace(/^#\/?/, "").split("/");
    const navKey = ["method", "unfiltered", "conjectures", "archive"].includes(parts[0]) ? parts[0] : "home";
    document.querySelectorAll("[data-nav]").forEach(a => {
      a.classList.toggle("on", a.dataset.nav === navKey);
      if (a.dataset.nav === navKey) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    try {
      if (parts[0] === "method") { await renderMethod(); }
      else if (parts[0] === "conjectures") { await renderConjectures(); }
      else if (parts[0] === "archive") { await renderArchive(); }
      else if (parts[0] === "unfiltered") { await renderUnfiltered(); }
      else if (parts[0] === "story" && parts[1]) {
        app.innerHTML = `<div class="empty">Loading…</div>`;
        renderStory(await getJSON("data/stories/" + encodeURIComponent(decodeURIComponent(parts[1])) + ".json"));
      } else {
        if (!INDEX) INDEX = await getJSON("data/index.json");
        renderList();
      }
    } catch (e) {
      app.innerHTML = `<div class="card empty">This page could not be loaded. <a href="#/">Back to stories</a></div>`;
    }
    if (INDEX) document.getElementById("generated").textContent = "Last update: " + new Date(INDEX.generated).toLocaleString("en-GB");
    window.scrollTo(0, 0);
    // After a page change, move keyboard and screen-reader focus to the new page and say its name once.
    // Not on the first load: then the browser reads the page as normal.
    if (!firstRoute) {
      app.focus({ preventScroll: true });
      const say = document.getElementById("announce");
      say.textContent = "";
      setTimeout(() => { say.textContent = document.title; }, 50);
    }
    firstRoute = false;
  }

  // "Skip to content": go to the main area without changing the #/ address (the router uses it).
  document.querySelector(".skip-link").addEventListener("click", e => { e.preventDefault(); app.focus(); });

  window.addEventListener("hashchange", route);
  route();
})();
