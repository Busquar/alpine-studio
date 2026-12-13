// ---------- Stockage local (IndexedDB) ----------
const DB_NAME = 'alpine-studio', STORE = 'kv';
function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function dbGet(key) {
  const db = await openDB();
  return new Promise(res => {
    const q = db.transaction(STORE).objectStore(STORE).get(key);
    q.onsuccess = () => res(q.result);
    q.onerror = () => res(undefined);
  });
}
async function dbSet(key, val) {
  const db = await openDB();
  return new Promise(res => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(val, key);
    tx.oncomplete = () => res();
  });
}

// ---------- État ----------
const defaultState = () => ({
  profile: {
    username: 'ton_pseudo', name: 'Ton Nom',
    bio: '⚙️ Technicien remontées mécaniques\n🏔️ Alpes · 🎿 Ski · ⛺ Bivouac',
    followers: 1200, following: 380, avatar: null
  },
  photos: [],       // {id, data, addedAt, albums:[]}
  albums: [],       // {id, name}
  posts: [],        // {id, images:[dataUrl], caption, hashtags, location, category, plannedDate, draft}
  highlights: [
    ['Montagne','🏔️'],['Ski','🎿'],['Work','⚙️'],['Hiking','🥾'],
    ['Bivouac','⛺'],['Travel','🌍'],['Moments','📸']
  ].map(([title, emoji]) => ({ id: uid(), title, emoji, cover: null }))
});
function uid() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }

let state = defaultState();
let tab = 'home';
let ui = { selecting: false, selection: new Set(), album: null, dateFilter: null, dragId: null, dragOver: null };

async function load() {
  const saved = await dbGet('state');
  if (saved) state = Object.assign(defaultState(), saved);
}
let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => dbSet('state', state), 200);
}
async function askPersist() {
  if (navigator.storage && navigator.storage.persist) { try { await navigator.storage.persist(); } catch (e) {} }
}

// ---------- Images ----------
function fileToDataUrl(file, max = 1400) {
  return new Promise(res => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      res(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); res(null); };
    img.src = url;
  });
}
function pickImages(multiple = true) {
  return new Promise(res => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = 'image/*'; i.multiple = multiple;
    i.onchange = async () => {
      const out = [];
      for (const f of i.files) { const d = await fileToDataUrl(f); if (d) out.push(d); }
      res(out);
    };
    i.click();
  });
}
const bg = d => d ? `style="background-image:url('${d}')"` : '';

// ---------- Utilitaires UI ----------
const $ = s => document.querySelector(s);
function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 1800);
}
function fmt(n) { n = +n || 0; return n >= 1000 ? (n / 1000).toFixed(1).replace('.0', '') + 'k' : '' + n; }
function esc(s) { return (s || '').replace(/[&<>"]/g, c => ({ '&': '&', '<': '<', '>': '>', '"': '"' }[c])); }
function sheet(html) {
  const bgEl = document.createElement('div'); bgEl.className = 'sheet-bg';
  bgEl.innerHTML = `<div class="sheet">${html}</div>`;
  bgEl.addEventListener('click', e => { if (e.target === bgEl) bgEl.remove(); });
  document.body.appendChild(bgEl);
  return bgEl;
}

// ---------- Rendu ----------
const TABS = [['home', '🏠', 'Accueil'], ['photos', '🖼️', 'Photos'], ['feed', '▦', 'Feed'], ['stories', '◎', 'Stories'], ['profile', '👤', 'Profil']];
function render() {
  $('#tabs').innerHTML = TABS.map(([k, ic, l]) =>
    `<button class="${tab === k ? 'active' : ''}" data-tab="${k}"><span class="ic">${ic}</span>${l}</button>`).join('');
  $('#tabs').querySelectorAll('button').forEach(b => b.onclick = () => { tab = b.dataset.tab; ui.selecting = false; ui.selection.clear(); render(); window.scrollTo(0, 0); });
  const views = { home: viewHome, photos: viewPhotos, feed: viewFeed, stories: viewStories, profile: viewProfile };
  $('#app').innerHTML = views[tab]();
  bind[tab] && bind[tab]();
}

function profileHeader() {
  const p = state.profile;
  return `
  <div class="profile-top">
    <div class="avatar" ${bg(p.avatar)}>${p.avatar ? '' : '🏔️'}</div>
    <div class="stats">
      <div><b>${fmt(state.posts.length)}</b><span>publications</span></div>
      <div><b>${fmt(p.followers)}</b><span>abonnés</span></div>
      <div><b>${fmt(p.following)}</b><span>abonnements</span></div>
    </div>
  </div>
  <div class="bio"><strong>${esc(p.name)}</strong>${esc(p.bio)}</div>`;
}
function highlightsRow() {
  return `<div class="highlights">${state.highlights.map(h => `
    <div class="hl"><div class="bubble" ${bg(h.cover)}>${h.cover ? '' : h.emoji}</div><span>${esc(h.title)}</span></div>`).join('')}</div>`;
}
function feedGrid(editable) {
  if (!state.posts.length) return `<div class="empty"><div class="big">▦</div>Ton feed est vide.<br>Ajoute des photos avec le bouton + puis glisse-les pour tester différentes organisations.</div>`;
  return `<div class="grid" id="grid">${state.posts.map(p => `
    <div class="cell" data-id="${p.id}" ${bg(p.images[0])}>
      <span class="badge">${p.images.length > 1 ? '⧉ ' : ''}${p.draft ? '✎' : ''}</span>
    </div>`).join('')}</div>`;
}
const header = (title, right = '') => `<header><h1>${title}</h1><div>${right}</div></header>`;

// ----- Accueil -----
function viewHome() {
  const drafts = state.posts.filter(p => p.draft).length;
  const planned = state.posts.filter(p => p.plannedDate).sort((a, b) => a.plannedDate.localeCompare(b.plannedDate))[0];
  return header('Alpine Studio') + profileHeader() + highlightsRow() + `
  <div class="card"><b>Aperçu de ton projet</b>
    <p style="color:var(--mineral);font-size:14px;line-height:1.6;margin:8px 0 0">
      ${state.photos.length} photo(s) en bibliothèque<br>
      ${state.posts.length} publication(s) dans le feed, dont ${drafts} brouillon(s)<br>
      ${state.highlights.length} bulle(s) à la une<br>
      ${planned ? 'Prochaine publication prévue : ' + new Date(planned.plannedDate).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) : 'Aucune publication planifiée'}
    </p></div>
  <div style="margin-top:4px">${feedGrid()}</div>
  <p class="note" style="margin-top:14px">Cette app sert à préparer et prévisualiser ton feed. Elle ne publie pas sur Instagram.</p>`;
}

// ----- Photos -----
function filteredPhotos() {
  let l = [...state.photos].sort((a, b) => b.addedAt - a.addedAt);
  if (ui.album) l = l.filter(p => p.albums.includes(ui.album));
  if (ui.dateFilter) l = l.filter(p => new Date(p.addedAt).toISOString().slice(0, 10) === ui.dateFilter);
  return l;
}
function viewPhotos() {
  const list = filteredPhotos();
  const right = `<button class="btn" id="selBtn">${ui.selecting ? 'Terminé' : 'Sélectionner'}</button>
                 <button class="btn" id="addPhotos">＋</button>`;
  return header('Photos', right) + `
  <div class="chips">
    <button class="chip ${!ui.album ? 'on' : ''}" data-album="">Toutes</button>
    ${state.albums.map(a => `<button class="chip ${ui.album === a.id ? 'on' : ''}" data-album="${a.id}">${esc(a.name)}</button>`).join('')}
    <button class="chip" id="newAlbum">＋ Album</button>
  </div>
  <div class="section" style="padding-top:0"><label style="margin-top:0">Filtrer par date d'import</label>
    <div style="display:flex;gap:8px"><input type="date" id="dateF" value="${ui.dateFilter || ''}">
    ${ui.dateFilter ? '<button class="btn" id="clearDate">Effacer</button>' : ''}</div></div>
  ${list.length ? `<div class="photo-grid">${list.map(p => `
     <div class="cell" data-id="${p.id}" ${bg(p.data)}>${ui.selecting ? `<span class="check ${ui.selection.has(p.id) ? 'on' : ''}"></span>` : ''}</div>`).join('')}</div>`
    : `<div class="empty"><div class="big">🏔️</div>Aucune photo.<br>Importe des photos depuis ta pellicule avec ＋.</div>`}
  ${ui.selecting && ui.selection.size ? `<div class="bar"><span>${ui.selection.size} sélectionnée(s)</span>
     <span><button class="btn" id="toFeed">Vers le feed</button><button class="btn" id="toAlbum">Album</button><button class="btn danger" id="delSel">Suppr.</button></span></div>` : ''}`;
}

// ----- Feed -----
function viewFeed() {
  return header('Feed', '<button class="btn" id="addPost">＋</button>') + profileHeader() + highlightsRow() + feedGrid() +
    `<p class="note" style="margin-top:12px">Maintiens une photo puis glisse-la sur une autre pour changer l'ordre. Touche une photo pour la modifier.</p>`;
}

// ----- Stories -----
function viewStories() {
  return header('Stories à la une', '<button class="btn" id="addHl">＋</button>') + `
  <div style="padding-top:14px">${highlightsRow()}</div>
  <div class="card">${state.highlights.map((h, i) => `
    <div class="row" data-id="${h.id}">
      <div class="bubble" ${bg(h.cover)}>${h.cover ? '' : h.emoji}</div>
      <div class="grow edit-hl" data-id="${h.id}">${esc(h.title)}</div>
      <button class="btn" data-up="${i}">↑</button><button class="btn" data-down="${i}">↓</button>
    </div>`).join('')}</div>
  <p class="note">Touche le titre pour modifier. Utilise les flèches pour réordonner.</p>`;
}

// ----- Profil -----
function viewProfile() {
  const p = state.profile;
  return header('Profil') + `
  <div class="section">
    <div style="display:flex;justify-content:center;margin:6px 0 4px"><div class="avatar" id="avatar" ${bg(p.avatar)} style="width:100px;height:100px">${p.avatar ? '' : '📷'}</div></div>
    <p class="note" style="text-align:center">Touche pour changer la photo</p>
    <label>Nom d'utilisateur</label><input id="pUser" value="${esc(p.username)}">
    <label>Nom affiché</label><input id="pName" value="${esc(p.name)}">
    <label>Biographie</label><textarea id="pBio">${esc(p.bio)}</textarea>
    <label>Abonnés (aperçu)</label><input id="pFollowers" type="number" inputmode="numeric" value="${p.followers}">
    <label>Abonnements (aperçu)</label><input id="pFollowing" type="number" inputmode="numeric" value="${p.following}">
    <label style="margin-top:22px">Sauvegarde</label>
    <div style="display:flex;gap:10px"><button class="btn primary" id="export">Exporter</button><button class="btn primary" id="import">Importer</button></div>
    <p class="note" style="padding:8px 0 0">L'export crée un fichier de sauvegarde sur ton iPhone. Utile avant de vider les données de Safari.</p>
  </div>`;
}

// ---------- Interactions ----------
const bind = {};

bind.home = () => {};

bind.photos = () => {
  $('#addPhotos').onclick = async () => {
    const imgs = await pickImages(true);
    imgs.forEach(d => state.photos.push({ id: uid(), data: d, addedAt: Date.now(), albums: [] }));
    save(); render(); if (imgs.length) toast(imgs.length + ' photo(s) ajoutée(s)');
  };
  $('#selBtn').onclick = () => { ui.selecting = !ui.selecting; ui.selection.clear(); render(); };
  document.querySelectorAll('[data-album]').forEach(b => b.onclick = () => { ui.album = b.dataset.album || null; render(); });
  $('#newAlbum').onclick = () => {
    const n = prompt('Nom du nouvel album'); if (!n || !n.trim()) return;
    state.albums.push({ id: uid(), name: n.trim() }); save(); render();
  };
  $('#dateF').onchange = e => { ui.dateFilter = e.target.value || null; render(); };
  const cd = $('#clearDate'); if (cd) cd.onclick = () => { ui.dateFilter = null; render(); };
  document.querySelectorAll('.photo-grid .cell').forEach(c => c.onclick = () => {
    const id = c.dataset.id;
    if (ui.selecting) { ui.selection.has(id) ? ui.selection.delete(id) : ui.selection.add(id); render(); }
    else previewPhoto(id);
  });
  const tf = $('#toFeed'); if (tf) tf.onclick = () => {
    state.photos.filter(p => ui.selection.has(p.id)).forEach(p => state.posts.push(newPost([p.data])));
    ui.selecting = false; ui.selection.clear(); save(); toast('Ajouté au feed'); render();
  };
  const ta = $('#toAlbum'); if (ta) ta.onclick = () => {
    if (!state.albums.length) return toast("Crée d'abord un album");
    const n = prompt('Album :\n' + state.albums.map((a, i) => `${i + 1}. ${a.name}`).join('\n') + '\nNuméro ?');
    const a = state.albums[(parseInt(n) || 0) - 1]; if (!a) return;
    state.photos.filter(p => ui.selection.has(p.id)).forEach(p => { if (!p.albums.includes(a.id)) p.albums.push(a.id); });
    ui.selecting = false; ui.selection.clear(); save(); render(); toast('Ajouté à ' + a.name);
  };
  const ds = $('#delSel'); if (ds) ds.onclick = () => {
    if (!confirm('Supprimer ces photos de la bibliothèque ?')) return;
    state.photos = state.photos.filter(p => !ui.selection.has(p.id));
    ui.selecting = false; ui.selection.clear(); save(); render();
  };
};
function previewPhoto(id) {
  const p = state.photos.find(x => x.id === id); if (!p) return;
  const s = sheet(`<img src="${p.data}" style="width:100%;border-radius:12px"><div class="actions"><button class="btn" id="cl">Fermer</button><button class="btn primary" id="pf">Ajouter au feed</button></div>`);
  s.querySelector('#cl').onclick = () => s.remove();
  s.querySelector('#pf').onclick = () => { state.posts.push(newPost([p.data])); save(); s.remove(); toast('Ajouté au feed'); };
}

function newPost(images) {
  return { id: uid(), images, caption: '', hashtags: '', location: '', category: 'Montagne', plannedDate: '', draft: true };
}

bind.feed = () => {
  $('#addPost').onclick = async () => {
    const imgs = await pickImages(true);
    imgs.forEach(d => state.posts.push(newPost([d])));
    save(); render();
  };
  bindGrid();
};

// Glisser-déposer tactile (appui long puis déplacement)
function bindGrid() {
  const grid = $('#grid'); if (!grid) return;
  let timer = null, dragging = null, moved = false;
  grid.querySelectorAll('.cell').forEach(cell => {
    cell.addEventListener('touchstart', e => {
      moved = false;
      timer = setTimeout(() => { dragging = cell; cell.classList.add('dragging'); navigator.vibrate && navigator.vibrate(10); }, 350);
    }, { passive: true });
    cell.addEventListener('touchmove', e => {
      if (!dragging) { clearTimeout(timer); return; }
      e.preventDefault(); moved = true;
      const t = e.touches[0];
      const el = document.elementFromPoint(t.clientX, t.clientY);
      grid.querySelectorAll('.cell').forEach(c => c.classList.remove('over'));
      const over = el && el.closest('.cell');
      if (over && over !== dragging) over.classList.add('over');
    }, { passive: false });
    cell.addEventListener('touchend', e => {
      clearTimeout(timer);
      if (dragging) {
        const over = grid.querySelector('.cell.over');
        if (over) reorder(dragging.dataset.id, over.dataset.id);
        dragging = null; render();
      } else if (!moved) editPost(cell.dataset.id);
    });
    // Souris (test sur PC)
    cell.draggable = true;
    cell.addEventListener('dragstart', e => { ui.dragId = cell.dataset.id; cell.classList.add('dragging'); });
    cell.addEventListener('dragover', e => { e.preventDefault(); cell.classList.add('over'); });
    cell.addEventListener('dragleave', () => cell.classList.remove('over'));
    cell.addEventListener('drop', e => { e.preventDefault(); reorder(ui.dragId, cell.dataset.id); render(); });
    cell.addEventListener('click', e => { if (!('ontouchstart' in window)) editPost(cell.dataset.id); });
  });
}
function reorder(fromId, toId) {
  const a = state.posts.findIndex(p => p.id === fromId), b = state.posts.findIndex(p => p.id === toId);
  if (a < 0 || b < 0 || a === b) return;
  const [m] = state.posts.splice(a, 1); state.posts.splice(b, 0, m); save();
}

const CATS = ['Montagne', 'Ski', 'Work', 'Hiking', 'Bivouac', 'Travel', 'Moments'];
function editPost(id) {
  const p = state.posts.find(x => x.id === id); if (!p) return;
  const s = sheet(`
    <h2>Publication</h2>
    <div class="thumbs" id="thumbs">${p.images.map((d, i) => `<div class="t" ${bg(d)}>${p.images.length > 1 ? `<i data-rm="${i}">✕</i>` : ''}</div>`).join('')}<div class="add" id="addImg">＋</div></div>
    <p class="note" style="padding:6px 0 0">La première photo est la couverture dans la grille.</p>
    <label>Légende</label><textarea id="eCap">${esc(p.caption)}</textarea>
    <label>Catégorie</label><select id="eCat">${CATS.map(c => `<option ${c === p.category ? 'selected' : ''}>${c}</option>`).join('')}</select>
    <label>Hashtags</label><input id="eTags" value="${esc(p.hashtags)}" placeholder="#montagne #ski #alpes" autocapitalize="none">
    <label>Localisation</label><input id="eLoc" value="${esc(p.location)}">
    <label>Date de publication prévue</label><input id="eDate" type="datetime-local" value="${p.plannedDate || ''}">
    <label>Statut</label><select id="eDraft"><option value="1" ${p.draft ? 'selected' : ''}>Brouillon</option><option value="0" ${!p.draft ? 'selected' : ''}>Prêt</option></select>
    <div class="actions"><button class="btn danger" id="eDel">Retirer du feed</button><button class="btn primary" id="eOk">OK</button></div>`);
  s.querySelectorAll('[data-rm]').forEach(b => b.onclick = e => { e.stopPropagation(); p.images.splice(+b.dataset.rm, 1); save(); s.remove(); editPost(id); });
  s.querySelector('#addImg').onclick = async () => { const imgs = await pickImages(true); p.images.push(...imgs); save(); s.remove(); editPost(id); };
  s.querySelector('#eOk').onclick = () => {
    p.caption = s.querySelector('#eCap').value; p.category = s.querySelector('#eCat').value;
    p.hashtags = s.querySelector('#eTags').value; p.location = s.querySelector('#eLoc').value;
    p.plannedDate = s.querySelector('#eDate').value; p.draft = s.querySelector('#eDraft').value === '1';
    save(); s.remove(); render();
  };
  s.querySelector('#eDel').onclick = () => { if (!confirm('Retirer cette publication du feed ?')) return; state.posts = state.posts.filter(x => x.id !== id); save(); s.remove(); render(); };
}

bind.stories = () => {
  $('#addHl').onclick = () => { const h = { id: uid(), title: 'Nouvelle', emoji: '✨', cover: null }; state.highlights.push(h); save(); editHighlight(h.id); };
  document.querySelectorAll('.edit-hl').forEach(e => e.onclick = () => editHighlight(e.dataset.id));
  document.querySelectorAll('[data-up]').forEach(b => b.onclick = () => moveHl(+b.dataset.up, -1));
  document.querySelectorAll('[data-down]').forEach(b => b.onclick = () => moveHl(+b.dataset.down, 1));
};
function moveHl(i, d) {
  const j = i + d; if (j < 0 || j >= state.highlights.length) return;
  [state.highlights[i], state.highlights[j]] = [state.highlights[j], state.highlights[i]]; save(); render();
}
const EMOJIS = ['🏔️', '🎿', '⚙️', '🥾', '⛺', '🌍', '📸', '❄️', '🚡', '🔧', '🌲', '☀️', '🌙', '🧗', '🏂', '🔥'];
function editHighlight(id) {
  const h = state.highlights.find(x => x.id === id); if (!h) return;
  const s = sheet(`
    <h2>Bulle à la une</h2>
    <div style="display:flex;justify-content:center;margin-bottom:10px"><div class="hl"><div class="bubble" ${bg(h.cover)} style="width:84px;height:84px;font-size:36px">${h.cover ? '' : h.emoji}</div></div></div>
    <label>Titre</label><input id="hT" value="${esc(h.title)}">
    <label>Icône</label><div class="emoji-grid">${EMOJIS.map(e => `<button data-e="${e}">${e}</button>`).join('')}</div>
    <label>Photo de couverture</label>
    <div style="display:flex;gap:10px"><button class="btn primary" id="hCover">Choisir une photo</button>${h.cover ? '<button class="btn" id="hNoCover">Retirer</button>' : ''}</div>
    <div class="actions"><button class="btn danger" id="hDel">Supprimer</button><button class="btn primary" id="hOk">OK</button></div>`);
  s.querySelectorAll('[data-e]').forEach(b => b.onclick = () => { h.emoji = b.dataset.e; h.cover = null; save(); s.remove(); editHighlight(id); render(); });
  s.querySelector('#hCover').onclick = async () => { const [d] = await pickImages(false); if (d) { h.cover = d; save(); s.remove(); editHighlight(id); } };
  const nc = s.querySelector('#hNoCover'); if (nc) nc.onclick = () => { h.cover = null; save(); s.remove(); editHighlight(id); };
  s.querySelector('#hOk').onclick = () => { h.title = s.querySelector('#hT').value || 'Sans titre'; save(); s.remove(); render(); };
  s.querySelector('#hDel').onclick = () => { if (!confirm('Supprimer cette bulle ?')) return; state.highlights = state.highlights.filter(x => x.id !== id); save(); s.remove(); render(); };
}

bind.profile = () => {
  const p = state.profile;
  $('#avatar').onclick = async () => { const [d] = await pickImages(false); if (d) { p.avatar = d; save(); render(); } };
  const link = (sel, key, num) => $(sel).oninput = e => { p[key] = num ? (parseInt(e.target.value) || 0) : e.target.value; save(); };
  link('#pUser', 'username'); link('#pName', 'name'); link('#pBio', 'bio');
  link('#pFollowers', 'followers', true); link('#pFollowing', 'following', true);
  $('#export').onclick = () => {
    const blob = new Blob([JSON.stringify(state)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = 'alpine-studio-sauvegarde.json'; a.click();
  };
  $('#import').onclick = () => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'application/json,.json';
    i.onchange = async () => {
      try { state = Object.assign(defaultState(), JSON.parse(await i.files[0].text())); save(); render(); toast('Sauvegarde restaurée'); }
      catch (e) { toast('Fichier invalide'); }
    };
    i.click();
  };
};

// ---------- Démarrage ----------
(async () => {
  await load(); askPersist(); render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
