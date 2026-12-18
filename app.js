// Application « Voyage » — tout est déchiffré dans le navigateur avec le code.
const $ = (s, el = document) => el.querySelector(s);
const view = $("#view");
const STORE_CODE = "voyage:code";

let meta = null;
let key = null;
let V = null; // données du voyage (déchiffrées)
const blobCache = new Map();

// Permet de simuler une date : ?now=2026-12-20T22:00:00+08:00
const fakeNow = new URLSearchParams(location.search).get("now");
const now = () => (fakeNow ? new Date(fakeNow) : new Date());

// ------------------------------------------------------------------ crypto
async function deriveKey(code) {
  const salt = Uint8Array.from(atob(meta.salt), (c) => c.charCodeAt(0));
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: meta.iterations, hash: "SHA-256" },
    base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]
  );
}
async function fetchDecrypt(name) {
  const res = await fetch("v/" + name);
  if (!res.ok) throw new Error("fichier introuvable");
  const buf = new Uint8Array(await res.arrayBuffer());
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(0, 12) }, key, buf.slice(12));
}
async function blobUrl(name, mime) {
  if (!blobCache.has(name)) blobCache.set(name, URL.createObjectURL(new Blob([await fetchDecrypt(name)], { type: mime })));
  return blobCache.get(name);
}

async function unlock(code) {
  key = await deriveKey(code);
  try {
    V = JSON.parse(new TextDecoder().decode(await fetchDecrypt(meta.data)));
  } catch (e) {
    key = null;
    throw e;
  }
  localStorage.setItem(STORE_CODE, code);
}

// ------------------------------------------------------------------ texte
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function fmt(s) {
  return esc(s)
    .replace(/\{\{A_COMPLETER:\s*(.*?)\}\}/g, '<span class="todo">À compléter : $1</span>')
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\((tel:[^)]+)\)/g, '<a class="tel" href="$2">📞 $1</a>')
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
}

// ------------------------------------------------------------------ dates
const TZ_PAR_DECALAGE = { "+01:00": "Europe/Paris", "+04:00": "Asia/Dubai", "+08:00": "Asia/Manila" };
const NOM_TZ = { "Europe/Paris": "France", "Asia/Dubai": "Abu Dhabi", "Asia/Manila": "Philippines" };
const heureLocale = (iso) => iso.slice(11, 16).replace(":", "h");
const tzDe = (iso) => TZ_PAR_DECALAGE[iso.slice(19)] || "Europe/Paris";
function heureDans(date, tz) {
  return new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: tz }).format(date).replace(":", "h");
}
function jourLong(isoDate) {
  const s = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(isoDate + "T12:00:00Z"));
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function etapeEnCours() {
  const t = now();
  let courante = null;
  for (const e of V.etapes) if (new Date(e.debut) <= t) courante = e;
  return courante;
}

// ------------------------------------------------------------------ navigation
const TITRES = { accueil: V_titre, trajet: () => "Le trajet", docs: () => "Documents", listes: () => "Listes", question: () => "Poser une question", aide: () => "Aide & assistance" };
function V_titre() { return V?.titre || "Voyage"; }

function route() {
  const [tab, arg] = location.hash.replace(/^#/, "").split("/");
  const t = TITRES[tab] ? tab : tab === "doc" ? "docs" : "accueil";
  document.querySelectorAll("#tabs a").forEach((a) => a.classList.toggle("active", a.dataset.tab === t));
  $("#back").hidden = tab !== "doc";
  $("#fab").hidden = tab === "question" || !V.chat?.cle;
  view.scrollTop = 0;
  window.scrollTo(0, 0);
  if (tab === "doc") return renderDoc(decodeURIComponent(arg || ""));
  $("#page-title").textContent = TITRES[t]();
  ({ accueil: renderAccueil, trajet: renderTrajet, docs: renderDocs, listes: renderListes, question: renderQuestion, aide: renderAide })[t](arg);
}

// ------------------------------------------------------------------ accueil
function renderAccueil() {
  const t = now();
  const depart = new Date(V.depart);
  const retour = new Date(V.retour);
  let statut = "";
  if (t < depart) {
    const jours = Math.ceil((depart - t) / 86400000);
    const aFaire = V.avantDepart.filter((i) => !estCoche("avant:" + i.id)).slice(0, 3);
    statut = `
      <div class="hero">
        <div class="hero-big">${jours <= 1 ? "Départ demain !" : `Départ dans <strong>${jours}</strong> jours`}</div>
        <div class="hero-small">${esc(V.departTexte || "")}</div>
      </div>
      ${aFaire.length ? `<section class="card"><h2>À faire avant de partir</h2>
        <ul class="mini">${aFaire.map((i) => `<li><span class="quand">${esc(i.quand)}</span> ${fmt(i.texte)}</li>`).join("")}</ul>
        <a class="btn" href="#listes">Voir toute la liste</a></section>` : ""}`;
  } else if (t > retour) {
    statut = `<div class="hero"><div class="hero-big">Bon retour ! 🏡</div></div>`;
  }
  const cour = etapeEnCours();
  if (cour && t <= retour) {
    const idx = V.etapes.indexOf(cour);
    const suiv = V.etapes[idx + 1];
    statut += `
      <section class="card now">
        <div class="label">En ce moment</div>
        ${carteEtape(cour, true)}
      </section>
      ${suiv ? `<section class="card"><div class="label">Ensuite</div>${carteEtape(suiv, true)}</section>` : ""}
      <a class="btn" href="#trajet">Voir tout le trajet</a>`;
  }
  view.innerHTML = `
    ${statut}
    <section class="card clocks">${V.horloges.map((h) => `<div><div class="clock-name">${esc(h.nom)}</div><div class="clock" data-tz="${h.tz}">${heureDans(t, h.tz)}</div></div>`).join("")}</section>
    <section class="grid">
      <a class="tile" href="#trajet"><span>🧭</span>Le trajet<br><small>étape par étape</small></a>
      <a class="tile" href="#docs"><span>📄</span>Documents<br><small>billets, passeports…</small></a>
      <a class="tile" href="#listes"><span>🧳</span>Valise<br><small>et avant le départ</small></a>
      <a class="tile urgent" href="#aide"><span>🆘</span>Assistance<br><small>urgences, assurances</small></a>
      ${V.chat?.cle ? `<a class="tile wide" href="#question"><span>💬</span>Poser une question<br><small>l'assistant connaît tout le voyage (réseau nécessaire)</small></a>` : ""}
    </section>
    ${convertisseur()}
    <p class="foot">Fonctionne sans réseau · mis à jour le ${new Date(V.construitLe).toLocaleDateString("fr-FR")}</p>`;
  brancherConvertisseur();
}

function convertisseur() {
  const taux = parseFloat(localStorage.getItem("voyage:taux")) || V.tauxEurPhp;
  return `<section class="card conv">
    <h2>Convertisseur</h2>
    <div class="conv-row"><input id="php" type="number" inputmode="decimal" placeholder="0"><span>pesos ₱</span></div>
    <div class="conv-eq">=</div>
    <div class="conv-row"><input id="eur" type="number" inputmode="decimal" placeholder="0"><span>euros €</span></div>
    <label class="conv-rate">1 € = <input id="taux" type="number" inputmode="decimal" value="${taux}"> ₱ <small>(taux approximatif, modifiable)</small></label>
  </section>`;
}
function brancherConvertisseur() {
  const php = $("#php"), eur = $("#eur"), taux = $("#taux");
  const r = () => parseFloat(taux.value) || V.tauxEurPhp;
  const arr = (n) => (Math.round(n * 100) / 100).toString();
  php.oninput = () => (eur.value = php.value === "" ? "" : arr(php.value / r()));
  eur.oninput = () => (php.value = eur.value === "" ? "" : arr(eur.value * r()));
  taux.oninput = () => { localStorage.setItem("voyage:taux", taux.value); php.oninput(); };
}
setInterval(() => document.querySelectorAll(".clock").forEach((c) => (c.textContent = heureDans(now(), c.dataset.tz))), 15000);

// ------------------------------------------------------------------ trajet
function carteEtape(e, compact = false) {
  const tz = tzDe(e.debut);
  const dateDebut = new Date(e.debut);
  const heureFr = tz !== "Europe/Paris" ? `<span class="fr-time">${heureDans(dateDebut, "Europe/Paris")} en France</span>` : "";
  const docs = (e.docs || []).map((id) => V.documents.find((d) => d.id === id)).filter((d) => d && (!d.manquant || d.aVenir));
  return `
    <div class="step-head">
      <span class="step-icon">${e.icone || "•"}</span>
      <div>
        <div class="step-time">${heureLocale(e.debut)} <span class="tz">heure ${NOM_TZ[tz] === "France" ? "française" : "de " + NOM_TZ[tz]}</span> ${heureFr}</div>
        <h3>${fmt(e.titre)}</h3>
        ${compact ? `<div class="step-day">${jourLong(e.debut.slice(0, 10))} · ${esc(e.lieu)}</div>` : ""}
      </div>
    </div>
    <ul class="details">${(e.details || []).map((d) => `<li>${fmt(d)}</li>`).join("")}</ul>
    ${e.conseils?.length ? `<div class="tips">${e.conseils.map((c) => `<p>💡 ${fmt(c)}</p>`).join("")}</div>` : ""}
    ${docs.length ? `<div class="chips">${docs.map((d) => `<a class="chip ${d.manquant ? "missing" : ""}" href="#doc/${encodeURIComponent(d.id)}">📄 ${esc(d.titre)}</a>`).join("")}</div>` : ""}`;
}

function renderTrajet() {
  const cour = etapeEnCours();
  const parJour = [];
  for (const e of V.etapes) {
    const j = e.debut.slice(0, 10);
    if (!parJour.length || parJour.at(-1).jour !== j) parJour.push({ jour: j, etapes: [] });
    parJour.at(-1).etapes.push(e);
  }
  view.innerHTML = `
    <p class="intro">Les heures sont celles <strong>de l'endroit où vous êtes</strong>. L'heure française est indiquée à côté.</p>
    ${parJour.map((g) => `
      <h2 class="day">${jourLong(g.jour)}</h2>
      <ol class="timeline">${g.etapes.map((e) => `
        <li class="step ${e === cour ? "current" : ""} ${cour && new Date(e.debut) < new Date(cour.debut) ? "past" : ""}" id="e-${e.id}">
          ${e === cour ? '<div class="label">En ce moment</div>' : ""}
          ${carteEtape(e)}
        </li>`).join("")}
      </ol>`).join("")}`;
  if (cour) setTimeout(() => document.getElementById("e-" + cour.id)?.scrollIntoView({ block: "start", behavior: "smooth" }), 50);
}

// ------------------------------------------------------------------ documents
function renderDocs() {
  view.innerHTML = V.categoriesDocuments.map((c) => {
    const docs = V.documents.filter((d) => d.categorie === c.id && (!d.manquant || d.aVenir));
    if (!docs.length) return "";
    return `<h2 class="day">${c.icone} ${esc(c.titre)}</h2>
      <div class="list">${docs.map((d) => `
        <a class="row ${d.manquant ? "missing" : ""}" href="#doc/${encodeURIComponent(d.id)}">
          <div><div class="row-title">${esc(d.titre)}</div>${d.note ? `<div class="row-sub">${fmt(d.note)}</div>` : ""}</div>
          <span class="row-go">${d.manquant ? "à venir" : "›"}</span>
        </a>`).join("")}</div>`;
  }).join("");
}

async function renderDoc(id) {
  const d = V.documents.find((x) => x.id === id);
  if (!d) { location.hash = "#docs"; return; }
  $("#page-title").textContent = d.titre;
  if (d.manquant) {
    view.innerHTML = `<section class="card"><h2>${esc(d.titre)}</h2><p>Ce document n'a pas encore été ajouté par Thomas.</p>${d.note ? `<p>${fmt(d.note)}</p>` : ""}</section>`;
    return;
  }
  const partiel = d.totalPages && d.pages.length < d.totalPages;
  view.innerHTML = `
    ${d.note ? `<p class="intro">${fmt(d.note)}</p>` : ""}
    <div class="doc-pages" id="pages">${d.pages.map(() => '<div class="page-ph">Ouverture…</div>').join("")}</div>
    ${partiel ? `<p class="intro">Pages affichées : ${d.pages.length} sur ${d.totalPages}. Le document complet s'ouvre avec le bouton ci-dessous.</p>` : ""}
    <div class="doc-actions">
      <button class="btn" id="download">⬇️ Télécharger</button>
      <button class="btn secondary" id="share">📤 Partager / ouvrir</button>
    </div>
    <p class="intro small">« Télécharger » enregistre le fichier sur le téléphone (app Fichiers sur iPhone). « Partager » permet de l'envoyer ou de l'ouvrir dans une autre appli.</p>
    <p class="intro small">Astuce : écarter deux doigts pour zoomer.</p>`;
  const holders = [...document.querySelectorAll("#pages .page-ph")];
  d.pages.forEach(async (p, i) => {
    try {
      const url = await blobUrl(p.f, p.mime);
      const img = new Image();
      img.src = url; img.alt = `${d.titre} — page ${i + 1}`; img.className = "page";
      holders[i].replaceWith(img);
    } catch { holders[i].textContent = "Impossible d'ouvrir cette page."; }
  });
  const nomFichier = () => {
    const ext = d.original.nom.split(".").pop();
    const base = d.titre.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w .()-]+/g, "-").replace(/\s+/g, " ").replace(/-+/g, "-").trim();
    return base + "." + ext;
  };
  const fichier = async () => new File([await fetchDecrypt(d.original.f)], nomFichier(), { type: d.original.mime });
  $("#download").onclick = async () => {
    const url = URL.createObjectURL(await fichier());
    const a = document.createElement("a");
    a.href = url; a.download = nomFichier();
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  $("#share").onclick = async () => {
    const file = await fichier();
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: d.titre }); return; } catch (e) { if (e.name === "AbortError") return; }
    }
    window.open(URL.createObjectURL(file), "_blank");
  };
}

// ------------------------------------------------------------------ listes
const estCoche = (k) => localStorage.getItem("voyage:chk:" + k) === "1";
function cocher(k, v) { v ? localStorage.setItem("voyage:chk:" + k, "1") : localStorage.removeItem("voyage:chk:" + k); }

function renderListes(onglet) {
  const sel = onglet === "valise" ? "valise" : "avant";
  const avant = V.avantDepart.map((i) => checkItem("avant:" + i.id, i.texte, i.detail, i.quand)).join("");
  const valise = V.valise.map((s, si) => `
    <h2 class="day">${esc(s.titre)}</h2>
    ${s.note ? `<p class="intro">${fmt(s.note)}</p>` : ""}
    <div class="list">${s.items.map((it, ii) => checkItem(`valise:${si}:${ii}:${it.slice(0, 20)}`, it)).join("")}</div>`).join("");
  view.innerHTML = `
    <div class="seg">
      <a href="#listes/avant" class="${sel === "avant" ? "on" : ""}">Avant le départ</a>
      <a href="#listes/valise" class="${sel === "valise" ? "on" : ""}">Valise</a>
    </div>
    ${sel === "avant" ? `<div class="list">${avant}</div>` : valise}
    <p class="intro small">Les cases cochées sont gardées sur ce téléphone.</p>`;
  view.querySelectorAll("input[type=checkbox]").forEach((cb) => (cb.onchange = () => cocher(cb.dataset.k, cb.checked)));
}
function checkItem(k, texte, detail, quand) {
  return `<label class="check">
    <input type="checkbox" data-k="${esc(k)}" ${estCoche(k) ? "checked" : ""}>
    <span class="box"></span>
    <span class="check-text">${quand ? `<span class="quand">${esc(quand)}</span>` : ""}${fmt(texte)}${detail ? `<span class="row-sub">${fmt(detail)}</span>` : ""}</span>
  </label>`;
}

// ------------------------------------------------------------------ aide
function telLink(t) {
  if (!t.tel) return `<div class="tel-row"><div class="tel-name">${esc(t.nom)}</div><div>${fmt(t.affichage || "")}</div></div>`;
  return `<a class="tel-row" href="tel:${esc(t.tel)}">
    <div class="tel-name">${esc(t.nom)}</div>
    <div class="tel-num">📞 ${esc(t.affichage || t.tel)} ${t.choix ? `<span class="choix">${esc(t.choix)}</span>` : ""}</div></a>`;
}

function renderAide() {
  const carte = (id) => V.cartes.find((c) => c.id === id);
  view.innerHTML = `
    <section class="card danger">
      <h2>🚨 Urgences</h2>
      ${V.urgences.map((u) => telLink(u)).join("")}
    </section>

    <section class="card">
      <h2>Quelle carte appeler ?</h2>
      ${V.quelleCarte.map((q) => `
        <div class="which">
          <div class="which-sit">${esc(q.situation)}</div>
          <div class="which-card" style="background:${carte(q.carte).couleur}">${esc(carte(q.carte).nom)}</div>
          <p>${fmt(q.action)}</p>
        </div>`).join("")}
    </section>

    ${V.cartes.map((c) => `
      <section class="card bank" style="--c:${c.couleur}">
        <h2>💳 ${esc(c.nom)}</h2>
        <p class="row-sub">Assureur : ${esc(c.assureur)} · ${esc(c.contrat)}</p>
        <p>Couvre : ${fmt(c.couvre)}</p>
        ${c.telephones.map(telLink).join("")}
        <details><summary>Ce qui est remboursé</summary><ul class="details">${c.garanties.map((g) => `<li>${fmt(g)}</li>`).join("")}</ul></details>
        <p><strong>Déclarer :</strong> ${fmt(c.declarer)}</p>
      </section>`).join("")}

    <section class="card">
      <h2>🛬 Arrivée à Manille, pas à pas</h2>
      ${V.arriveeManille.map((s) => `<details><summary>${esc(s.titre)}</summary><p>${fmt(s.texte)}</p></details>`).join("")}
    </section>

    <section class="card">
      <h2>🅱️ Plan B : en cas de problème</h2>
      ${V.planB.map((p) => `<details><summary>${esc(p.titre)}</summary><ol class="details">${p.etapes.map((e) => `<li>${fmt(e)}</li>`).join("")}</ol></details>`).join("")}
    </section>

    <section class="card">
      <h2>🔒 Cette appli</h2>
      <p>Elle fonctionne sans réseau une fois ouverte avec le wifi. Pour verrouiller à nouveau :</p>
      <button class="btn secondary" id="relock">Verrouiller</button>
    </section>`;
  $("#relock").onclick = () => { localStorage.removeItem(STORE_CODE); location.hash = ""; location.reload(); };
}

// ------------------------------------------------------------------ question (assistant)
const STORE_CHAT = "voyage:chat";
let KB = null; // { base, morceaux, index }
const MOTS_VIDES = new Set("le la les un une des de du d l au aux et ou en a est on nous vous il elle ils je j me m se s ce c qu que qui quoi pour par sur dans avec pas ne n plus si y son sa ses leur leurs mon ma mes notre nos votre vos cette ces etre avoir fait faire peut comment quand quel quelle quels quelles".split(" "));
const racine = (m) => (m.length > 6 ? m.slice(0, 6) : m);
const motsDe = (t) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/).filter((m) => m.length > 1 && !MOTS_VIDES.has(m)).map(racine);

async function chargerKB() {
  if (KB) return KB;
  KB = JSON.parse(new TextDecoder().decode(await fetchDecrypt(V.chat.kb)));
  const docs = KB.morceaux.map((c) => { const tf = new Map(); const m = motsDe(c.t); m.forEach((w) => tf.set(w, (tf.get(w) || 0) + 1)); return { tf, n: m.length }; });
  const df = new Map();
  docs.forEach((d) => d.tf.forEach((_, w) => df.set(w, (df.get(w) || 0) + 1)));
  KB.index = { docs, df, moy: docs.reduce((a, d) => a + d.n, 0) / Math.max(1, docs.length) };
  return KB;
}
function chercher(question, k = 6) {
  const { docs, df, moy } = KB.index, N = docs.length;
  // un mot de la question couvre aussi les mots qui le prolongent (dent → dentaires)
  const q = [...new Set(motsDe(question).flatMap((w) => w.length >= 4 ? [...df.keys()].filter((t) => t.startsWith(w)) : [w]))];
  const choisis = [];
  const proches = (a, b) => { let c = 0; a.tf.forEach((_, w) => { if (b.tf.has(w)) c++; }); return c / (a.tf.size + b.tf.size - c) > 0.7; };
  docs.map((d, i) => {
    let s = 0;
    for (const w of q) {
      const f = d.tf.get(w); if (!f) continue;
      const idf = Math.log(1 + (N - df.get(w) + 0.5) / (df.get(w) + 0.5));
      s += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.n / moy));
    }
    return { i, s };
  }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).forEach((x) => {
    if (choisis.length < k && !choisis.some((c) => proches(docs[c.i], docs[x.i]))) choisis.push(x);
  });
  return choisis.map((x) => KB.morceaux[x.i]);
}
function contexteQuestion(messages) {
  const questions = messages.filter((m) => m.role === "user").slice(-2).map((m) => m.content).join(" ");
  const extraits = chercher(questions);
  const t = now(), cour = etapeEnCours();
  return KB.base
    + (extraits.length ? "\n\n## Extraits des notices d'assurance (les plus proches de la question)\n" + extraits.map((c) => `[${c.s}]\n${c.t}`).join("\n\n") : "")
    + `\n\n## Maintenant\nHeure en France : ${t.toLocaleString("fr-FR", { timeZone: "Europe/Paris" })} · aux Philippines : ${t.toLocaleString("fr-FR", { timeZone: "Asia/Manila" })}.`
    + (cour ? ` Étape en cours d'après l'itinéraire : ${cour.titre} (${cour.lieu}).` : " Le voyage n'a pas encore commencé ou est terminé.");
}
const lireChat = () => { try { return JSON.parse(localStorage.getItem(STORE_CHAT)) || []; } catch { return []; } };
const bulle = (m) => `<div class="msg ${m.role}">${m.role === "assistant" ? fmt(m.content).replace(/\n/g, "<br>") : esc(m.content)}</div>`;

function renderQuestion() {
  if (!V.chat?.cle) {
    view.innerHTML = `<section class="card"><h2>💬 Bientôt</h2><p>L'assistant n'est pas encore activé par Thomas.</p></section>`;
    return;
  }
  let messages = lireChat();
  const exemples = ["Où dort-on ce soir ?", "Que faire si la valise n'arrive pas ?", "Damien est malade, qui appeler ?", "À quelle heure part notre prochain vol ?"];
  view.innerHTML = `
    <p class="intro">Posez une question sur le voyage : l'assistant connaît le trajet, les réservations et les assurances. <strong>Il faut du réseau</strong> (wifi ou données). En cas d'urgence, appelez directement : onglet Aide.</p>
    <div id="fil" class="fil">${messages.map(bulle).join("")}</div>
    <div class="chips" id="exemples" ${messages.length ? "hidden" : ""}>${exemples.map((e) => `<button class="chip">${esc(e)}</button>`).join("")}</div>
    <form id="poser" class="poser">
      <textarea id="q" rows="2" placeholder="Votre question…" maxlength="1500"></textarea>
      <button class="btn" id="envoyer">Envoyer</button>
    </form>
    <p class="intro small">Les réponses sont générées automatiquement : en cas de doute, vérifiez dans l'appli ou demandez à Thomas.</p>
    ${messages.length ? `<button class="btn secondary" id="effacer">Nouvelle conversation</button>` : ""}`;
  const fil = $("#fil"), q = $("#q"), btn = $("#envoyer");
  const bas = () => btn.scrollIntoView({ block: "end", behavior: "smooth" });
  if (messages.length) setTimeout(bas, 50);
  $("#effacer") && ($("#effacer").onclick = () => { localStorage.removeItem(STORE_CHAT); renderQuestion(); });
  $("#exemples").onclick = (ev) => { const b = ev.target.closest("button"); if (b) { q.value = b.textContent; $("#poser").requestSubmit(); } };
  $("#poser").onsubmit = async (ev) => {
    ev.preventDefault();
    const texte = q.value.trim();
    if (!texte || btn.disabled) return;
    if (!navigator.onLine) { alert("Pas de réseau : l'assistant a besoin d'internet. Les autres onglets marchent sans réseau."); return; }
    messages.push({ role: "user", content: texte });
    q.value = ""; btn.disabled = true; $("#exemples").hidden = true;
    fil.insertAdjacentHTML("beforeend", bulle(messages.at(-1)) + `<div class="msg assistant attente" id="attente">…</div>`);
    bas();
    try {
      await chargerKB();
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + V.chat.cle },
        body: JSON.stringify({
          model: V.chat.modele, temperature: 0.2, max_tokens: 700,
          messages: [
            { role: "system", content: V.chat.consignes },
            { role: "system", content: "Informations du voyage :\n\n" + contexteQuestion(messages) },
            ...messages.slice(-10),
          ],
        }),
      });
      const out = await res.json().catch(() => ({}));
      const reponse = out.choices?.[0]?.message?.content;
      if (!res.ok || !reponse) throw new Error(res.status === 429 && /quota|billing/i.test(JSON.stringify(out)) ? "crédit épuisé" : "erreur");
      messages.push({ role: "assistant", content: reponse });
      localStorage.setItem(STORE_CHAT, JSON.stringify(messages.slice(-30)));
      $("#attente").outerHTML = bulle(messages.at(-1));
    } catch (e) {
      messages.pop();
      $("#attente").outerHTML = `<div class="msg erreur">Impossible d'obtenir une réponse${e.message === "crédit épuisé" ? " (crédit de l'assistant épuisé, prévenir Thomas)" : ""}. Vérifiez le réseau et réessayez.</div>`;
      q.value = texte;
    } finally { btn.disabled = false; bas(); }
  };
}

// ------------------------------------------------------------------ verrou
function showLock() {
  $("#loading").hidden = true;
  $("#app").hidden = true;
  $("#lock").hidden = false;
  let code = "";
  const dots = $("#dots");
  const draw = () => (dots.innerHTML = code.length ? [...code].map(() => "<i></i>").join("") : "<span>&nbsp;</span>");
  draw();
  const tryCode = async () => {
    if (!code) return;
    dots.classList.add("busy");
    try {
      await unlock(code);
      start();
    } catch {
      $("#lock-error").hidden = false;
      dots.classList.add("shake");
      setTimeout(() => dots.classList.remove("shake"), 500);
      code = "";
      draw();
    } finally {
      dots.classList.remove("busy");
    }
  };
  $("#keypad").onclick = (ev) => {
    const k = ev.target.closest("button")?.dataset.k;
    if (!k) return;
    $("#lock-error").hidden = true;
    if (k === "del") code = code.slice(0, -1);
    else if (k === "ok") return tryCode();
    else if (code.length < 12) code += k;
    draw();
  };
}

function start() {
  $("#lock").hidden = true;
  $("#loading").hidden = true;
  $("#app").hidden = false;
  document.title = V.titre;
  window.onhashchange = route;
  route();
}

function majEnLigne() { $("#offline").hidden = navigator.onLine; }
addEventListener("online", majEnLigne);
addEventListener("offline", majEnLigne);
$("#back").onclick = () => (history.length > 1 ? history.back() : (location.hash = "#docs"));

(async function init() {
  majEnLigne();
  if ("serviceWorker" in navigator) {
    // Quand une nouvelle version s'installe, recharger une fois pour ne pas mélanger ancienne et nouvelle version
    const avait = !!navigator.serviceWorker.controller;
    let recharge = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (avait && !recharge) { recharge = true; location.reload(); } });
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  try {
    meta = await (await fetch("meta.json", { cache: "no-store" })).json();
  } catch {
    $("#loading").textContent = "Impossible de charger l'appli. Ouvrez-la une fois avec une connexion internet.";
    return;
  }
  const saved = localStorage.getItem(STORE_CODE);
  if (saved) {
    try { await unlock(saved); return start(); } catch { localStorage.removeItem(STORE_CODE); }
  }
  showLock();
})();
