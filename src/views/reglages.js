// Réglages : préférences, catégories, données.
import { S, save, replaceAll, resetAll, ACTIVITY_COLORS, uniqueColors } from '../store.js';
import { esc, uid } from '../util.js';
import { icon } from '../icons.js';
import { openSheet, toast, confirmSheet, dot, seg, bindSeg } from '../ui.js';
import { exportBackup, restoreUsage, usageGranted, openUsageSettings, isNative, scheduleReminders, ensureNotifPermission } from '../native.js';

const VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';

export async function render(el) {
  const granted = await usageGranted();
  const s = S.settings;
  const last = S.meta.lastBackup ? new Date(S.meta.lastBackup).toLocaleDateString('fr-FR') : 'jamais';
  el.innerHTML = `
  <header class="top"><div><h1>Réglages</h1><span class="sub">Cadence ${esc(VERSION)}</span></div></header>

  <h4 class="grp">Général</h4>
  <section class="card list">
    <label class="li"><span class="lt"><b>Devise</b></span>
      <select id="cur">${['FCFA', 'CDF', 'EUR', 'USD'].map((c) => `<option ${c === s.currency ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    <label class="li"><span class="lt"><b>Début de semaine</b></span>
      <select id="ws"><option value="1" ${s.weekStart === 1 ? 'selected' : ''}>Lundi</option><option value="0" ${s.weekStart === 0 ? 'selected' : ''}>Dimanche</option></select></label>
    <label class="li"><span class="lt"><b>Planning affiché de</b></span>
      <select id="ds">${range(0, 12).map((h) => `<option value="${h}" ${h === s.dayStart ? 'selected' : ''}>${h} h</option>`).join('')}</select>
      <span class="muted">à</span>
      <select id="de">${range(13, 24).map((h) => `<option value="${h}" ${h === s.dayEnd ? 'selected' : ''}>${h} h</option>`).join('')}</select></label>
    <label class="li"><span class="lt"><b>Rappel par défaut</b><span>Pour les nouvelles activités</span></span>
      <select id="rm">${[[0, 'Aucun'], [5, '5 min'], [10, '10 min'], [15, '15 min'], [30, '30 min']].map(([v, l]) => `<option value="${v}" ${v === s.defaultRemind ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  </section>

  <h4 class="grp">Catégories</h4>
  <section class="card list">
    <button class="li" data-cats="categories"><span class="lt"><b>Activités</b><span>${S.categories.length} catégories</span></span>${icon('right', 18)}</button>
    <button class="li" data-cats="expenseCats"><span class="lt"><b>Dépenses</b><span>${S.expenseCats.length} catégories</span></span>${icon('right', 18)}</button>
    <button class="li" data-cats="incomeCats"><span class="lt"><b>Revenus</b><span>${S.incomeCats.length} catégories</span></span>${icon('right', 18)}</button>
  </section>

  <h4 class="grp">Autorisations</h4>
  <section class="card list">
    <button class="li" data-act="usage"><span class="lt"><b>Accès aux données d'utilisation</b><span>${granted ? 'Autorisé' : 'Non autorisé'} — nécessaire au temps d'écran</span></span><span class="pill ${granted ? 'ok' : ''}">${granted ? 'Actif' : 'Activer'}</span></button>
    <button class="li" data-act="notif"><span class="lt"><b>Notifications</b><span>Rappels avant les activités</span></span>${icon('right', 18)}</button>
  </section>

  <h4 class="grp">Données</h4>
  <section class="card list">
    <button class="li" data-act="export">${icon('download', 18)}<span class="lt"><b>Exporter une sauvegarde</b><span>Dernière : ${esc(last)}</span></span></button>
    <label class="li">${icon('upload', 18)}<span class="lt"><b>Restaurer une sauvegarde</b><span>Fichier .json exporté par Cadence</span></span><input type="file" id="imp" accept="application/json,.json" hidden></label>
    <button class="li danger-t" data-act="reset">${icon('trash', 18)}<span class="lt"><b>Tout effacer</b><span>Planning, finances et réglages</span></span></button>
  </section>
  <p class="foot">Toutes les données restent sur ce téléphone. Aucune connexion internet n'est utilisée.</p>`;

  const set = (k, v) => {
    S.settings[k] = v;
    save();
  };
  el.querySelector('#cur').onchange = (e) => set('currency', e.target.value);
  el.querySelector('#ws').onchange = (e) => set('weekStart', Number(e.target.value));
  el.querySelector('#ds').onchange = (e) => set('dayStart', Number(e.target.value));
  el.querySelector('#de').onchange = (e) => set('dayEnd', Number(e.target.value));
  el.querySelector('#rm').onchange = (e) => set('defaultRemind', Number(e.target.value));
  el.querySelectorAll('[data-cats]').forEach((b) => (b.onclick = () => catsSheet(b.dataset.cats)));
  el.querySelector('[data-act="usage"]').onclick = () => (isNative ? openUsageSettings() : toast('Disponible sur le téléphone'));
  el.querySelector('[data-act="notif"]').onclick = async () => {
    if (!isNative) return toast('Disponible sur le téléphone');
    const ok = await ensureNotifPermission();
    toast(ok ? 'Notifications autorisées' : 'Autorise les notifications dans les réglages Android');
    scheduleReminders();
  };
  el.querySelector('[data-act="export"]').onclick = async () => {
    try {
      await exportBackup();
      save();
    } catch (e) {
      if (!/cancel/i.test(String(e))) toast('Export impossible : ' + (e.message || e));
    }
  };
  el.querySelector('#imp').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (j.app !== 'cadence' || !j.data) throw new Error('fichier non reconnu');
      confirmSheet('Restaurer', `Remplacer les données actuelles par la sauvegarde du ${new Date(j.exported).toLocaleDateString('fr-FR')} ?`, 'Restaurer', () => {
        replaceAll(j.data);
        restoreUsage(j.usage);
        toast('Sauvegarde restaurée');
        scheduleReminders();
      });
    } catch (err) {
      toast('Restauration impossible : ' + err.message);
    }
  };
  el.querySelector('[data-act="reset"]').onclick = () =>
    confirmSheet('Tout effacer', 'Toutes les activités, comptes et mouvements seront supprimés. Exporte une sauvegarde avant si besoin.', 'Tout effacer', () => {
      resetAll();
      toast('Données effacées');
    });
}

function range(a, b) {
  const r = [];
  for (let i = a; i <= b; i++) r.push(i);
  return r;
}

const TITLES = { categories: "Catégories d'activités", expenseCats: 'Catégories de dépenses', incomeCats: 'Catégories de revenus' };

function dupCount(list) {
  const seen = new Set();
  let n = 0;
  for (const c of list) {
    const k = (c.color || '').toLowerCase();
    if (seen.has(k)) n++;
    seen.add(k);
  }
  return n;
}

function catsSheet(key) {
  const dups = dupCount(S[key]);
  const draw = () => `${dups ? `<button class="banner" data-uniq>${icon('layers', 18)}<span><b>${dups} catégorie${dups > 1 ? 's partagent' : ' partage'} une couleur</b><small>Toucher pour donner une couleur distincte à chacune</small></span></button>` : ''}<div class="list">${S[key]
    .map((c) => `<button class="li" data-c="${c.id}">${dot(c.color)}<span class="lt"><b>${esc(c.name)}</b></span>${icon('edit', 16)}</button>`)
    .join('')}</div>
  <button class="btn ghost block" data-add>${icon('plus', 16)} Nouvelle catégorie</button>`;
  openSheet(TITLES[key], draw(), (el, close) => {
    el.querySelector('.sheet-body').addEventListener('click', (e) => {
      const b = e.target.closest('[data-c]');
      if (b) {
        close();
        editCat(key, S[key].find((c) => c.id === b.dataset.c));
      }
      if (e.target.closest('[data-add]')) {
        close();
        editCat(key, null);
      }
      if (e.target.closest('[data-uniq]')) {
        const n = uniqueColors(S[key]);
        close();
        save();
        toast(`${n} couleur${n > 1 ? 's' : ''} modifiée${n > 1 ? 's' : ''}`);
        catsSheet(key);
      }
    });
  });
}

function editCat(key, c) {
  const isNew = !c;
  const used = new Set(S[key].filter((x) => x !== c).map((x) => (x.color || '').toLowerCase()));
  let color = c ? c.color : ACTIVITY_COLORS.find((x) => !used.has(x)) || ACTIVITY_COLORS[0];
  const custom = !ACTIVITY_COLORS.includes((color || '').toLowerCase());
  openSheet(
    isNew ? 'Nouvelle catégorie' : 'Catégorie',
    `<label class="fld"><span>Nom</span><input id="cn" value="${esc(c ? c.name : '')}" maxlength="30"></label>
    <div class="fld"><span>Couleur <small class="muted">— les couleurs atténuées sont déjà prises</small></span>
      <div class="swatches big">${ACTIVITY_COLORS.map((x) => `<button type="button" class="sw ${x === color ? 'on' : ''} ${used.has(x) ? 'taken' : ''}" data-col="${x}" style="background:${x}" aria-label="${x}"></button>`).join('')}</div>
      <label class="custom-col"><input type="color" id="cc" value="${color}"><span>Couleur personnalisée${custom ? ' (choisie)' : ''}</span></label></div>
    <div class="row-btns">
      ${!isNew && S[key].length > 1 ? `<button class="btn ghost danger-t" data-del>${icon('trash', 16)} Supprimer</button>` : ''}
      <button class="btn primary" data-save>Enregistrer</button>
    </div>`,
    (el, close) => {
      el.querySelector('.swatches').addEventListener('click', (e) => {
        const b = e.target.closest('[data-col]');
        if (!b) return;
        color = b.dataset.col;
        el.querySelector('#cc').value = color;
        el.querySelectorAll('.sw').forEach((x) => x.classList.toggle('on', x === b));
      });
      el.querySelector('#cc').oninput = (e) => {
        color = e.target.value;
        el.querySelectorAll('.sw').forEach((x) => x.classList.toggle('on', x.dataset.col === color));
      };
      el.querySelector('[data-save]').onclick = () => {
        const name = el.querySelector('#cn').value.trim();
        if (!name) return toast('Donne un nom');
        if (isNew) S[key].push({ id: uid(), name, color });
        else Object.assign(c, { name, color });
        close();
        save();
      };
      const del = el.querySelector('[data-del]');
      if (del)
        del.onclick = () =>
          confirmSheet('Supprimer la catégorie', "Les éléments déjà classés garderont leur temps et leurs montants, sous « Sans catégorie ».", 'Supprimer', () => {
            S[key] = S[key].filter((x) => x !== c);
            close();
            save();
          });
    }
  );
}
