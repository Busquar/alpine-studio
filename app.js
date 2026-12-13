// ===== Alpine Studio – app.js (version complète) =====
const app = document.getElementById("app");
const nav = document.getElementById("nav");

const KEY = "alpine-studio-v1";
let state = JSON.parse(localStorage.getItem(KEY) || "null") || { photos: [], queue: [] };
function save() { localStorage.setItem(KEY, JSON.stringify(state)); }

const tabs = [
  { id: "photos", label: "Photos" },
  { id: "queue", label: "À publier" },
  { id: "feed", label: "Feed" },
];
let current = "photos";

// ---------- Navigation ----------
function renderNav() {
  nav.innerHTML = "";
  nav.style.cssText = "position:fixed;bottom:0;left:0;right:0;display:flex;background:#0f1412;border-top:1px solid #222;padding-bottom:env(safe-area-inset-bottom)";
  tabs.forEach(t => {
    const b = document.createElement("button");
    b.textContent = t.label;
    b.style.cssText = "flex:1;padding:14px;background:none;border:none;color:" + (current === t.id ? "#7fb8d6" : "#aaa") + ";font-size:15px";
    b.onclick = () => { current = t.id; render(); };
    nav.appendChild(b);
  });
}

// ---------- Ajout de photos (PhotosPicker-like via input) ----------
function readFiles(files) {
  const arr = Array.from(files);
  arr.sort((a, b) => a.lastModified - b.lastModified); // classement par date
  return Promise.all(arr.map(f => new Promise(res => {
    const r = new FileReader();
    r.onload = () => res({ id: crypto.randomUUID(), src: r.result, date: f.lastModified });
    r.readAsDataURL(f);
  })));
}

async function addPhotos(files) {
  const newOnes = await readFiles(files);
  state.photos.push(...newOnes);
  state.photos.sort((a, b) => a.date - b.date);
  save();
  render();
}

// ---------- Vue Photos ----------
function viewPhotos() {
  const wrap = document.createElement("div");
  wrap.className = "view";
  wrap.innerHTML = `
    <h2>Photothèque</h2>
    <label class="btn">Importer des photos
      <input type="file" accept="image/*" multiple hidden>
    </label>
    <p class="muted">${state.photos.length} photo(s), classées par date.</p>
    <div class="grid"></div>`;
  wrap.querySelector("input").onchange = e => addPhotos(e.target.files);
  const grid = wrap.querySelector(".grid");
  state.photos.forEach(p => {
    const cell = document.createElement("div");
    cell.className = "cell";
    cell.innerHTML = `<img src="${p.src}">`;
    const add = document.createElement("button");
    add.textContent = state.queue.includes(p.id) ? "✓" : "+";
    add.className = "add";
    add.onclick = () => {
      if (!state.queue.includes(p.id)) state.queue.push(p.id);
      save(); render();
    };
    cell.appendChild(add);
    grid.appendChild(cell);
  });
  return wrap;
}

// ---------- Vue « À publier » ----------
function viewQueue() {
  const wrap = document.createElement("div");
  wrap.className = "view";
  wrap.innerHTML = `<h2>À publier</h2>`;
  if (!state.queue.length) {
    wrap.innerHTML += `<p class="muted">Ajoute des photos depuis l'onglet Photos.</p>`;
    return wrap;
  }
  state.queue.forEach((id, i) => {
    const p = state.photos.find(x => x.id === id);
    if (!p) return;
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML = `
      <img src="${p.src}">
      <div class="col">
        <textarea placeholder="Légende + #hashtags">${p.caption || ""}</textarea>
        <div class="btns">
          <button data-a="up">↑</button>
          <button data-a="down">↓</button>
          <button data-a="del">Retirer</button>
        </div>
      </div>`;
    row.querySelector("textarea").oninput = e => { p.caption = e.target.value; save(); };
    row.querySelectorAll("button").forEach(b => b.onclick = () => {
      const a = b.dataset.a;
      if (a === "del") state.queue.splice(i, 1);
      if (a === "up" && i > 0) [state.queue[i-1], state.queue[i]] = [state.queue[i], state.queue[i-1]];
      if (a === "down" && i < state.queue.length - 1) [state.queue[i+1], state.queue[i]] = [state.queue[i], state.queue[i+1]];
      save(); render();
    });
    wrap.appendChild(row);
  });
  return wrap;
}

// ---------- Vue Feed (aperçu 3 colonnes) ----------
function viewFeed() {
  const wrap = document.createElement("div");
  wrap.className = "view";
  wrap.innerHTML = `<h2>Aperçu du feed</h2>`;
  const items = state.queue.map(id => state.photos.find(p => p.id === id)).filter(Boolean);
  if (!items.length) {
    wrap.innerHTML += `<p class="muted">Ton feed apparaîtra ici dès que tu ajoutes des photos à « À publier ».</p>`;
    return wrap;
  }
  const grid = document.createElement("div");
  grid.className = "grid";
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
