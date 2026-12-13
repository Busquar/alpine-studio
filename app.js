const app = document.getElementById("app");
const nav = document.getElementById("nav");

// ---------- Stockage local (reste sur ton iPhone / PC) ----------
const KEY = "alpine-studio-v1";
let state = JSON.parse(localStorage.getItem(KEY) || "null") || { photos: [], queue: [] };
function save() { localStorage.setItem(KEY, JSON.stringify(state)); }

// ---------- Navigation ----------
const tabs = [
  { id: "photos", label: "Photos" },
  { id: "queue", label: "À publier" },
  { id: "feed", label: "Feed" },
];
let current = "photos";

function renderNav() {
  nav.innerHTML = "";
  nav.style.cssText = "position:fixed;bottom:0;left:0;right:0;display:flex;background:#0f1412;border-top:1px solid #222;padding-bottom:env(safe-area-inset-bottom)";
  tabs.forEach(t => {
    const b = document.createElement("button");
    b.textContent = t.label;
    b.style.cssText = "flex:1;padding:14px;background:none;border:none;color:" + (current === t.id ? "#7fb8d6" : "#8a948f") + ";font-size:14px";
    b.onclick = () => { current = t.id; render(); };
    nav.appendChild(b);
  });
}

// ---------- Ajout de photos (pellicule via sélecteur natif) ----------
function addPhotos(files) {
  const list = Array.from(files);
  list.forEach(file => {
    const reader = new FileReader();
    reader.onload = () => {
      state.photos.push({
        id: crypto.randomUUID(),
        src: reader.result,           // copie locale, l'original n'est pas modifié
        date: file.lastModified || Date.now(),
        name: file.name,
        note: null,
        legend: "",
        hashtags: "",
        category: "",
      });
      state.photos.sort((a, b) => a.date - b.date); // tri par date, du plus ancien au plus récent
      save(); render();
    };
    reader.readAsDataURL(file);
  });
}

// ---------- Vues ----------
function viewPhotos() {
  const wrap = document.createElement("div");
  wrap.innerHTML = `<div class="card"><label style="display:block;text-align:center;padding:14px;background:#2f5d46;border-radius:10px;color:#fff">
    + Ajouter des photos
    <input type="file" accept="image/*" multiple style="display:none"></label>
    <p class="muted">${state.photos.length} photo(s), classées par date</p></div>`;
  wrap.querySelector("input").onchange = e => addPhotos(e.target.files);

  const grid = document.createElement("div");
  grid.className = "grid";
  let lastMonth = "";
  state.photos.forEach(p => {
    const month = new Date(p.date).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
    if (month !== lastMonth) {
      lastMonth = month;
      const h = document.createElement("h2");
      h.textContent = month;
      h.style.gridColumn = "1 / -1";
      grid.appendChild(h);
    }
    const cell = document.createElement("div");
    cell.className = "cell";
    cell.innerHTML = `<img src="${p.src}"><span class="badge">${p.note ?? "–"}</span>`;
    cell.onclick = () => toggleQueue(p.id);
    grid.appendChild(cell);
  });
  wrap.appendChild(grid);
  return wrap;
}

function toggleQueue(id) {
  const i = state.queue.indexOf(id);
  if (i >= 0) state.queue.splice(i, 1); else state.queue.push(id);
  save(); render();
}

function viewQueue() {
  const wrap = document.createElement("div");
  if (!state.queue.length) {
    wrap.innerHTML = `<p class="muted">Aucune photo en file. Va dans Photos et touche une photo pour l'ajouter.</p>`;
    return wrap;
  }
  state.queue.forEach((id, idx) => {
    const p = state.photos.find(x => x.id === id);
    if (!p) return;
    const c = document.createElement("div");
    c.className = "card";
    c.innerHTML = `
      <div class="row"><img src="${p.src}" style="width:70px;height:70px;object-fit:cover;border-radius:8px">
        <div style="flex:1"><strong>n° ${idx + 1}</strong><div class="muted">${new Date(p.date).toLocaleDateString("fr-FR")}</div></div>
        <button data-up="${idx}">↑</button><button data-down="${idx}">↓</button><button data-rm="${idx}">✕</button>
      </div>
      <input placeholder="Légende" value="${p.legend}" style="width:100%;margin-top:8px;padding:8px;background:#0b0f0d;color:#fff;border:1px solid #222;border-radius:8px">
      <input placeholder="#hashtags" value="${p.hashtags}" style="width:100%;margin-top:6px;padding:8px;background:#0b0f0d;color:#fff;border:1px solid #222;border-radius:8px">`;
    const [legend, tags] = c.querySelectorAll("input");
    legend.oninput = () => { p.legend = legend.value; save(); };
    tags.oninput = () => { p.hashtags = tags.value; save(); };
    c.querySelector("[data-up]").onclick = () => move(idx, -1);
    c.querySelector("[data-down]").onclick = () => move(idx, 1);
    c.querySelector("[data-rm]").onclick = () => { state.queue.splice(idx, 1); save(); render(); };
    wrap.appendChild(c);
  });
  return wrap;
}

function move(idx, dir) {
  const j = idx + dir;
  if (j < 0 || j >= state.queue.length) return;
  [state.queue[idx], state.queue[j]] = [state.queue[j], state.queue[idx]];
  save(); render();
}

function viewFeed() {
  const wrap = document.createElement("div");
  const items = state.queue.map(id => state.photos.find(p => p.id === id)).filter(Boolean);
  if (!items.length) {
    wrap.innerHTML = `<p class="muted">Ton feed apparaîtra ici dès que tu ajoutes des photos à « À publier ».</p>`;
    return wrap;
  }
  const grid = document.createElement("div");
  grid.className = "grid";
  // Instagram affiche le plus récent en haut-gauche : on inverse la file pour l'aperçu
  items.slice().reverse().forEach(p => {
    const cell = document.createElement("div");
    cell.className = "cell";
    cell.innerHTML = `<img src="${p.src}">`;
    grid.appendChild(cell);
  });
  wrap.appendChild(grid);
  return wrap;
}

// ---------- Rendu ----------
function render() {
  renderNav();
  app.innerHTML = "";
  const views = { photos: viewPhotos, queue: viewQueue, feed: viewFeed };
  app.appendChild(views[current]());
}

render();
