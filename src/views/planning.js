// Planning : jour (heure par heure), semaine, mois. Suivi en direct d'une activité.
import { S, save, cat, occurrences, setStatus, newEvent, pendingReview, REPEATS, repeatLabel } from '../store.js';
import {
  ymd, parseYmd, today, addDays, addMonths, startOfWeek, startOfMonth, daysInMonth, sameDay, toMin, fromMin, nowMin,
  fmtDur, fmtDateLong, fmtDateShort, weekLabel, monthLabel, DAYS_SHORT, DAYS_LETTER, esc, cap, sum, weekNumber,
} from '../util.js';
import { icon } from '../icons.js';
import { seg, periodNav, openSheet, chips, bindChips, bindSeg, toast, dot, confirmSheet, empty } from '../ui.js';
import { scheduleReminders, ensureNotifPermission } from '../native.js';

const st = { mode: 'day', cur: today() };
let timerInt = null;

const HOUR_DAY = 60; // px par heure (vue jour)
const HOUR_WEEK = 46; // px par heure (vue semaine)

export function render(el) {
  clearInterval(timerInt);
  const t = today();
  let label, sub;
  if (st.mode === 'day') {
    label = cap(fmtDateLong(st.cur));
    sub = sameDay(st.cur, t) ? "Aujourd'hui" : `Semaine ${weekNumber(st.cur)}`;
  } else if (st.mode === 'week') {
    const ws = startOfWeek(st.cur, S.settings.weekStart);
    label = weekLabel(ws);
    sub = `Semaine ${weekNumber(ws)}`;
  } else {
    label = monthLabel(st.cur);
    sub = '';
  }
  const pend = pendingReview();
  el.innerHTML = `
  <header class="top">
    <div><h1>Planning</h1><span class="sub">${esc(cap(fmtDateLong(t)))}</span></div>
    <button class="btn sm ghost" data-act="today">Aujourd'hui</button>
  </header>
  ${seg('mode', [['day', 'Jour'], ['week', 'Semaine'], ['month', 'Mois']], st.mode)}
  ${periodNav(label, sub)}
  ${st.mode !== 'month' ? timerCard() : ''}
  ${pend.length ? `<button class="banner" data-act="review">${icon('check', 18)}<span><b>${pend.length} activité${pend.length > 1 ? 's' : ''} à confirmer</b><small>Indique ce que tu as réellement fait</small></span>${icon('right', 18)}</button>` : ''}
  <div class="pbody">${st.mode === 'day' ? dayView() : st.mode === 'week' ? weekView() : monthView()}</div>
  <button class="fab" data-act="new" aria-label="Nouvelle activité">${icon('plus', 24)}</button>`;

  bindSeg(el, 'mode', (v) => {
    st.mode = v;
    render(el);
  });
  el.querySelector('[data-act="prev"]').onclick = () => move(el, -1);
  el.querySelector('[data-act="next"]').onclick = () => move(el, 1);
  el.querySelector('[data-act="today"]').onclick = () => {
    st.cur = today();
    render(el);
  };
  el.querySelector('[data-act="new"]').onclick = () => {
    const d = st.mode === 'month' ? (sameDay(startOfMonth(st.cur), startOfMonth(t)) ? t : st.cur) : st.cur;
    const start = sameDay(d, t) ? Math.ceil((nowMin() + 1) / 30) * 30 : 9 * 60;
    editEvent(null, { date: ymd(d), start: fromMin(start), end: fromMin(Math.min(start + 60, 1439)) });
  };
  const rv = el.querySelector('[data-act="review"]');
  if (rv) rv.onclick = () => reviewSheet();
  bindTimer(el);

  // Clics dans le corps
  el.querySelector('.pbody').addEventListener('click', (e) => {
    const evEl = e.target.closest('[data-ev]');
    if (evEl) {
      const ev = S.events.find((x) => x.id === evEl.dataset.ev);
      if (ev) editEvent(ev, null, evEl.dataset.key);
      return;
    }
    const day = e.target.closest('[data-day]');
    if (day && st.mode === 'month') {
      st.cur = parseYmd(day.dataset.day);
      st.mode = 'day';
      render(el);
      return;
    }
    if (day && st.mode === 'day' && day.classList.contains('wd')) {
      st.cur = parseYmd(day.dataset.day);
      render(el);
      return;
    }
    const slot = e.target.closest('[data-slot]');
    if (slot) {
      const r = slot.getBoundingClientRect();
      const ph = st.mode === 'day' ? HOUR_DAY : HOUR_WEEK;
      const m = S.settings.dayStart * 60 + Math.floor(((e.clientY - r.top) / ph) * 2) * 30;
      editEvent(null, { date: slot.dataset.slot, start: fromMin(m), end: fromMin(Math.min(m + 60, 1439)) });
    }
  });

  // Défilement initial vers l'heure courante
  const tl = el.querySelector('.timeline');
  if (tl && !st.scrolled) {
    st.scrolled = true;
    const ph = st.mode === 'day' ? HOUR_DAY : HOUR_WEEK;
    const target = Math.max(0, (nowMin() / 60 - S.settings.dayStart - 1.5) * ph);
    requestAnimationFrame(() => tl.scrollIntoView && (document.querySelector('.view').scrollTop = tl.offsetTop + target - 120));
  }
}

function move(el, dir) {
  if (st.mode === 'day') st.cur = addDays(st.cur, dir);
  else if (st.mode === 'week') st.cur = addDays(st.cur, 7 * dir);
  else st.cur = addMonths(st.cur, dir);
  render(el);
}

/* ---------- Vue jour ---------- */

function weekStrip() {
  const ws = startOfWeek(st.cur, S.settings.weekStart);
  const occ = occurrences(ws, addDays(ws, 6));
  const t = today();
  return `<div class="wstrip">${[0, 1, 2, 3, 4, 5, 6]
    .map((i) => {
      const d = addDays(ws, i), k = ymd(d);
      const n = occ.filter((o) => o.key === k).length;
      return `<button class="wd ${sameDay(d, st.cur) ? 'on' : ''} ${sameDay(d, t) ? 'now' : ''}" data-day="${k}"><span>${DAYS_LETTER[d.getDay()]}</span><b>${d.getDate()}</b><i class="${n ? 'has' : ''}"></i></button>`;
    })
    .join('')}</div>`;
}

function layoutLanes(items) {
  // Répartit les activités qui se chevauchent sur plusieurs colonnes
  const lanes = [];
  const sorted = [...items].sort((a, b) => a.start - b.start || b.dur - a.dur);
  for (const it of sorted) {
    let l = lanes.findIndex((end) => end <= it.start);
    if (l < 0) {
      l = lanes.length;
      lanes.push(0);
    }
    lanes[l] = it.end;
    it.lane = l;
  }
  for (const it of sorted) {
    const overl = sorted.filter((o) => o.start < it.end && o.end > it.start);
    it.lanes = Math.max(...overl.map((o) => o.lane)) + 1;
  }
  return sorted;
}

function evBlock(o, ph, compact) {
  const c = cat(o.cat);
  const top = (o.start - S.settings.dayStart * 60) * (ph / 60);
  const h = Math.max(compact ? 16 : 22, o.dur * (ph / 60) - 2);
  const w = 100 / o.lanes;
  const st2 = o.status === 'done' ? 'done' : o.status === 'missed' ? 'missed' : '';
  const title = esc(o.ev.title || c.name);
  return `<div class="evb ${st2} ${compact ? 'cpt' : ''}" data-ev="${o.ev.id}" data-key="${o.key}"
    style="top:${top}px;height:${h}px;left:calc(${w * o.lane}% + 1px);width:calc(${w}% - 3px);--c:${c.color}">
    <b>${title}</b>${!compact && h > 34 ? `<span>${o.ev.start} – ${o.ev.end}${o.ev.title ? ' · ' + esc(c.name) : ''}</span>` : ''}
    ${!compact && o.status === 'done' ? `<em>${icon('check', 14)}</em>` : ''}${!compact && o.ev.repeat !== 'none' && h > 34 ? `<u>${icon('repeat', 12)}</u>` : ''}
  </div>`;
}

function hoursRange() {
  const a = S.settings.dayStart, b = S.settings.dayEnd;
  const out = [];
  for (let h = a; h < b; h++) out.push(h);
  return out;
}

function dayView() {
  const k = ymd(st.cur);
  const occ = occurrences(st.cur, st.cur);
  const visible = occ.filter((o) => o.end > S.settings.dayStart * 60 && o.start < S.settings.dayEnd * 60);
  const hidden = occ.length - visible.length;
  const hours = hoursRange();
  const planned = sum(occ, (o) => o.dur);
  const done = sum(occ.filter((o) => o.status === 'done'), (o) => o.dur);
  const isToday = sameDay(st.cur, today());
  const nm = nowMin();
  const lineTop = (nm - S.settings.dayStart * 60) * (HOUR_DAY / 60);
  return `${weekStrip()}
  <div class="daysum">
    <div><small>Prévu</small><b>${fmtDur(planned)}</b></div>
    <div><small>Réalisé</small><b>${fmtDur(done)}</b></div>
    <div><small>Activités</small><b>${occ.filter((o) => o.status === 'done').length}/${occ.length}</b></div>
  </div>
  ${hidden ? `<p class="hint">${hidden} activité(s) hors de la plage ${S.settings.dayStart} h – ${S.settings.dayEnd} h (modifiable dans Réglages).</p>` : ''}
  <div class="timeline day">
    <div class="hcol">${hours.map((h) => `<div style="height:${HOUR_DAY}px"><span>${String(h).padStart(2, '0')}:00</span></div>`).join('')}</div>
    <div class="dcol" data-slot="${k}" style="height:${hours.length * HOUR_DAY}px">
      ${hours.map((h, i) => `<div class="hl" style="top:${i * HOUR_DAY}px"></div><div class="hl half" style="top:${i * HOUR_DAY + HOUR_DAY / 2}px"></div>`).join('')}
      ${layoutLanes(visible).map((o) => evBlock(o, HOUR_DAY, false)).join('')}
      ${isToday && lineTop > 0 && lineTop < hours.length * HOUR_DAY ? `<div class="nowline" style="top:${lineTop}px"></div>` : ''}
    </div>
  </div>`;
}

/* ---------- Vue semaine ---------- */

function weekView() {
  const ws = startOfWeek(st.cur, S.settings.weekStart);
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(ws, i));
  const occ = occurrences(ws, addDays(ws, 6));
  const hours = hoursRange();
  const t = today();
  const nm = nowMin();
  const total = sum(occ, (o) => o.dur), done = sum(occ.filter((o) => o.status === 'done'), (o) => o.dur);
  return `<div class="daysum">
    <div><small>Prévu</small><b>${fmtDur(total)}</b></div>
    <div><small>Réalisé</small><b>${fmtDur(done)}</b></div>
    <div><small>Activités</small><b>${occ.filter((o) => o.status === 'done').length}/${occ.length}</b></div>
  </div>
  <div class="whead"><div></div>${days
    .map((d) => `<div class="${sameDay(d, t) ? 'now' : ''}"><span>${DAYS_LETTER[d.getDay()]}</span><b>${d.getDate()}</b></div>`)
    .join('')}</div>
  <div class="timeline week">
    <div class="hcol">${hours.map((h) => `<div style="height:${HOUR_WEEK}px"><span>${String(h).padStart(2, '0')}</span></div>`).join('')}</div>
    ${days
      .map((d) => {
        const k = ymd(d);
        const its = occ.filter((o) => o.key === k && o.end > S.settings.dayStart * 60 && o.start < S.settings.dayEnd * 60);
        const lineTop = (nm - S.settings.dayStart * 60) * (HOUR_WEEK / 60);
        return `<div class="dcol" data-slot="${k}" style="height:${hours.length * HOUR_WEEK}px">
        ${hours.map((h, i) => `<div class="hl" style="top:${i * HOUR_WEEK}px"></div>`).join('')}
        ${layoutLanes(its).map((o) => evBlock(o, HOUR_WEEK, true)).join('')}
        ${sameDay(d, t) && lineTop > 0 ? `<div class="nowline" style="top:${lineTop}px"></div>` : ''}
      </div>`;
      })
      .join('')}
  </div>`;
}

/* ---------- Vue mois ---------- */

function monthView() {
  const ms = startOfMonth(st.cur);
  const n = daysInMonth(ms);
  const lead = (ms.getDay() - S.settings.weekStart + 7) % 7;
  const occ = occurrences(ms, addDays(ms, n - 1));
  const t = today();
  const heads = [0, 1, 2, 3, 4, 5, 6].map((i) => DAYS_SHORT[(S.settings.weekStart + i) % 7]);
  let cells = '';
  for (let i = 0; i < lead; i++) cells += '<div class="mc pad"></div>';
  for (let i = 1; i <= n; i++) {
    const d = new Date(ms.getFullYear(), ms.getMonth(), i), k = ymd(d);
    const its = occ.filter((o) => o.key === k);
    const done = its.filter((o) => o.status === 'done').length;
    cells += `<button class="mc ${sameDay(d, t) ? 'now' : ''} ${k < ymd(t) ? 'past' : ''}" data-day="${k}">
      <b>${i}</b>
      <div class="bars">${its.slice(0, 3).map((o) => `<i style="background:${cat(o.cat).color}" class="${o.status}"></i>`).join('')}</div>
      ${its.length > 3 ? `<small>+${its.length - 3}</small>` : its.length && done === its.length && k < ymd(t) ? `<small class="ok">${icon('check', 11)}</small>` : ''}
    </button>`;
  }
  const total = sum(occ, (o) => o.dur), doneMin = sum(occ.filter((o) => o.status === 'done'), (o) => o.dur);
  const byCat = new Map();
  for (const o of occ) byCat.set(o.cat, (byCat.get(o.cat) || 0) + o.dur);
  const top = [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  return `<div class="month">
    <div class="mh">${heads.map((h) => `<span>${h}</span>`).join('')}</div>
    <div class="mg">${cells}</div>
  </div>
  <div class="card">
    <div class="kv"><span>Activités planifiées</span><b>${occ.length}</b></div>
    <div class="kv"><span>Temps prévu</span><b>${fmtDur(total)}</b></div>
    <div class="kv"><span>Temps réalisé</span><b>${fmtDur(doneMin)}</b></div>
    ${top.length ? `<div class="sep"></div>${top.map(([c, m]) => `<div class="kv">${dot(cat(c).color)}<span>${esc(cat(c).name)}</span><b>${fmtDur(m)}</b></div>`).join('')}` : ''}
  </div>`;
}

/* ---------- Activité en cours (chronomètre) ---------- */

function timerCard() {
  const tm = S.timer;
  if (!tm) return `<button class="startbar" data-act="tstart">${icon('play', 16)}<span>Suivre une activité maintenant</span></button>`;
  const c = cat(tm.cat);
  return `<div class="timer" style="--c:${c.color}">
    <div class="pulse"></div>
    <div class="tinfo"><b>${esc(tm.title || c.name)}</b><span>${esc(c.name)} · depuis ${new Date(tm.startedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span></div>
    <b class="tclock" data-clock>${clock(tm)}</b>
    <button class="ibtn stop" data-act="tstop" aria-label="Arrêter">${icon('stop', 18)}</button>
  </div>`;
}
function clock(tm) {
  const s = Math.max(0, Math.floor((Date.now() - tm.startedAt) / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return `${h ? h + ':' : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(x).padStart(2, '0')}`;
}
function bindTimer(el) {
  const s = el.querySelector('[data-act="tstart"]');
  if (s) s.onclick = () => startTimerSheet(el);
  const stop = el.querySelector('[data-act="tstop"]');
  if (stop) {
    stop.onclick = () => {
      const tm = S.timer;
      const start = new Date(tm.startedAt), end = new Date();
      const sMin = start.getHours() * 60 + start.getMinutes();
      let eMin = sameDay(start, end) ? end.getHours() * 60 + end.getMinutes() : 1439;
      if (eMin <= sMin) eMin = Math.min(1439, sMin + 1);
      newEvent({ title: tm.title, cat: tm.cat, date: ymd(start), start: fromMin(sMin), end: fromMin(eMin), status: 'done' });
      S.timer = null;
      save();
      toast(`Enregistré : ${fmtDur(eMin - sMin)}`);
    };
    const ck = el.querySelector('[data-clock]');
    timerInt = setInterval(() => {
      if (!document.body.contains(ck) || !S.timer) return clearInterval(timerInt);
      ck.textContent = clock(S.timer);
    }, 1000);
  }
}
function startTimerSheet() {
  let pick = S.categories[0]?.id;
  openSheet(
    'Suivre une activité',
    `<label class="fld"><span>Intitulé (facultatif)</span><input id="tt" placeholder="Ex. Refonte de l'écran de paiement" maxlength="80"></label>
     <div class="fld"><span>Catégorie</span>${chips('tc', S.categories, pick)}</div>
     <button class="btn primary block" data-go>${icon('play', 16)} Démarrer</button>`,
    (el, close) => {
      bindChips(el, 'tc', (v) => (pick = v));
      el.querySelector('[data-go]').onclick = () => {
        S.timer = { title: el.querySelector('#tt').value.trim(), cat: pick, startedAt: Date.now() };
        close();
        save();
      };
    }
  );
}

/* ---------- Édition d'une activité ---------- */

export function editEvent(ev, init, occKey) {
  const isNew = !ev;
  const d = ev ? { ...ev } : { title: '', cat: S.categories[0]?.id, repeat: 'none', remind: S.settings.defaultRemind, notes: '', ...init };
  const key = occKey || d.date;
  const status = ev ? (ev.repeat === 'none' ? ev.status || 'planned' : (ev.occ && ev.occ[key]) || 'planned') : 'planned';
  const remindOpts = [[0, 'Aucun'], [5, '5 min'], [10, '10 min'], [15, '15 min'], [30, '30 min'], [60, '1 h']];
  openSheet(
    isNew ? 'Nouvelle activité' : 'Activité',
    `<label class="fld"><span>Intitulé</span><input id="ft" value="${esc(d.title)}" placeholder="Ex. Réunion PAYÉ PAYÉ" maxlength="80"></label>
    <div class="fld"><span>Catégorie</span>${chips('fc', S.categories, d.cat)}</div>
    <div class="grid3">
      <label class="fld"><span>Date</span><input id="fd" type="date" value="${d.date}"></label>
      <label class="fld"><span>Début</span><input id="fs" type="time" value="${d.start}"></label>
      <label class="fld"><span>Fin</span><input id="fe" type="time" value="${d.end}"></label>
    </div>
    <div class="grid2">
      <label class="fld"><span>Répétition</span><select id="fr">${REPEATS.map(([v, l]) => `<option value="${v}" ${v === d.repeat ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="fld"><span>Rappel avant</span><select id="fm">${remindOpts.map(([v, l]) => `<option value="${v}" ${v === Number(d.remind || 0) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    </div>
    <div id="rpx"></div>
    <label class="fld"><span>Notes</span><textarea id="fn" rows="2" placeholder="Détails, objectifs, ce qui a été fait…">${esc(d.notes)}</textarea></label>
    ${!isNew ? `<div class="fld"><span>Bilan ${ev.repeat !== 'none' ? 'du ' + fmtDateShort(parseYmd(key)) : ''}</span>${seg('fst', [['planned', 'Prévu'], ['done', 'Fait'], ['missed', 'Manqué']], status, 'wide')}</div>` : ''}
    ${!isNew && ev.repeat !== 'none' ? `<p class="hint">Les modifications d'horaire et d'intitulé s'appliquent à toute la série.</p>` : ''}
    <div class="row-btns">
      ${!isNew ? `<button class="btn ghost danger-t" data-del>${icon('trash', 16)} Supprimer</button>` : ''}
      <button class="btn primary" data-save>${isNew ? 'Ajouter' : 'Enregistrer'}</button>
    </div>`,
    (el, close) => {
      let pick = d.cat, stPick = status;
      // Options de répétition : jours choisis, intervalle, date de fin
      const rp = { repeat: d.repeat || 'none', days: d.days ? [...d.days] : null, every: Number(d.every) || 1, until: d.until || '' };
      const rpx = el.querySelector('#rpx');
      const dateDay = () => parseYmd(el.querySelector('#fd').value || d.date).getDay();
      const drawRp = () => {
        if (rp.repeat === 'days' && (!rp.days || !rp.days.length)) rp.days = [dateDay()];
        if (rp.repeat === 'none') return (rpx.innerHTML = '');
        const order = [0, 1, 2, 3, 4, 5, 6].map((i) => (S.settings.weekStart + i) % 7);
        const unit = rp.repeat === 'daily' ? 'jours' : 'semaines';
        const evry = rp.repeat === 'weekdays' ? '' : `<label class="fld"><span>Fréquence</span><select id="rpe">${[1, 2, 3, 4, 5, 6, 7]
          .map((n) => `<option value="${n}" ${n === rp.every ? 'selected' : ''}>${n === 1 ? (unit === 'jours' ? 'Chaque jour' : 'Chaque semaine') : `Tous les ${n} ${unit}`}</option>`)
          .join('')}</select></label>`;
        rpx.innerHTML = `${rp.repeat === 'days' ? `<div class="fld"><span>Jours concernés</span><div class="daypick">${order
          .map((x) => `<button type="button" class="${rp.days.includes(x) ? 'on' : ''}" data-dw="${x}">${DAYS_SHORT[x].replace('.', '')}</button>`)
          .join('')}</div></div>` : ''}
          <div class="grid2">${evry || '<div></div>'}
            <label class="fld"><span>Jusqu'au (facultatif)</span><input id="rpu" type="date" value="${rp.until}"></label></div>
          <p class="hint">${icon('repeat', 14)} ${esc(repeatLabel({ ...rp, date: el.querySelector('#fd').value || d.date }))}${rp.until ? ` · jusqu'au ${esc(fmtDateShort(parseYmd(rp.until)))}` : ''}${ev && ev.skip && ev.skip.length ? ` · ${ev.skip.length} jour(s) sauté(s)` : ''}</p>`;
        rpx.querySelectorAll('[data-dw]').forEach(
          (b) =>
            (b.onclick = () => {
              const x = Number(b.dataset.dw);
              rp.days = rp.days.includes(x) ? rp.days.filter((y) => y !== x) : [...rp.days, x];
              if (!rp.days.length) rp.days = [x];
              drawRp();
            })
        );
        const e1 = rpx.querySelector('#rpe');
        if (e1) e1.onchange = () => ((rp.every = Number(e1.value)), drawRp());
        rpx.querySelector('#rpu').onchange = (e) => ((rp.until = e.target.value), drawRp());
      };
      el.querySelector('#fr').onchange = (e) => {
        rp.repeat = e.target.value;
        rp.every = 1;
        drawRp();
      };
      el.querySelector('#fd').addEventListener('change', drawRp);
      drawRp();
      bindChips(el, 'fc', (v) => (pick = v));
      bindSeg(el, 'fst', (v) => (stPick = v));
      el.querySelector('[data-save]').onclick = async () => {
        const title = el.querySelector('#ft').value.trim();
        const date = el.querySelector('#fd').value;
        const s = el.querySelector('#fs').value, e = el.querySelector('#fe').value;
        if (!date || !s || !e) return toast('Date et horaires requis');
        if (toMin(e) <= toMin(s)) return toast("L'heure de fin doit suivre l'heure de début");
        const remind = Number(el.querySelector('#fm').value);
        if (rp.until && rp.until < date) return toast('La date de fin doit suivre la date de début');
        const rep = rp.repeat;
        const p = {
          title, cat: pick, date, start: s, end: e, repeat: rep, remind, notes: el.querySelector('#fn').value.trim(),
          days: rep === 'days' ? [...rp.days].sort() : undefined,
          every: rep === 'daily' || rep === 'weekly' || rep === 'days' ? rp.every : undefined,
          until: rep !== 'none' && rp.until ? rp.until : undefined,
        };
        let target = ev;
        if (isNew) target = newEvent(p);
        else Object.assign(ev, p);
        if (!isNew) setStatus(target, key, stPick);
        close();
        save();
        if (remind) {
          if (!(await ensureNotifPermission())) toast('Autorise les notifications pour recevoir les rappels');
        }
        scheduleReminders();
      };
      const del = el.querySelector('[data-del]');
      if (del)
        del.onclick = () => {
          if (ev.repeat === 'none') {
            close();
            S.events = S.events.filter((x) => x !== ev);
            save();
            scheduleReminders();
            return;
          }
          openSheet(
            'Supprimer',
            `<p class="muted">Cette activité se répète.</p>
            <button class="btn ghost block" data-one>Sauter seulement le ${esc(fmtDateShort(parseYmd(key)))}</button>
            <button class="btn ghost block" data-next>Celle-ci et les suivantes</button>
            <button class="btn danger block" data-all>Toute la série</button>`,
            (el2, close2) => {
              el2.querySelector('[data-one]').onclick = () => {
                ev.skip = [...(ev.skip || []), key];
                close2(); close(); save(); scheduleReminders();
              };
              el2.querySelector('[data-next]').onclick = () => {
                if (key <= ev.date) S.events = S.events.filter((x) => x !== ev);
                else ev.until = ymd(addDays(parseYmd(key), -1));
                close2(); close(); save(); scheduleReminders();
              };
              el2.querySelector('[data-all]').onclick = () => {
                S.events = S.events.filter((x) => x !== ev);
                close2(); close(); save(); scheduleReminders();
              };
            }
          );
        };
    }
  );
}

/* ---------- Activités à confirmer ---------- */

function reviewSheet() {
  const draw = () => {
    const list = pendingReview().reverse();
    if (!list.length) return empty('check', 'Tout est à jour', 'Aucune activité passée à confirmer.');
    return `<p class="muted">Ce que tu marques « Fait » compte dans le bilan de ton temps.</p>
    <div class="list">${list
      .map(
        (o) => `<div class="li rv" data-ev="${o.ev.id}" data-key="${o.key}">
        ${dot(cat(o.cat).color)}
        <div class="lt"><b>${esc(o.ev.title || cat(o.cat).name)}</b><span>${esc(cap(fmtDateShort(o.date)))} · ${o.ev.start} – ${o.ev.end}</span></div>
        <button class="ibtn sq miss" data-s="missed" aria-label="Manqué">${icon('x', 18)}</button>
        <button class="ibtn sq ok" data-s="done" aria-label="Fait">${icon('check', 18)}</button>
      </div>`
      )
      .join('')}</div>
    <button class="btn ghost block" data-alldone>Tout marquer comme fait</button>`;
  };
  openSheet('À confirmer', draw(), (el, close) => {
    const body = el.querySelector('.sheet-body');
    body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-s]');
      if (b) {
        const row = b.closest('[data-ev]');
        const ev = S.events.find((x) => x.id === row.dataset.ev);
        setStatus(ev, row.dataset.key, b.dataset.s);
        save();
        body.innerHTML = draw();
        return;
      }
      if (e.target.closest('[data-alldone]')) {
        for (const o of pendingReview()) setStatus(o.ev, o.key, 'done');
        save();
        close();
      }
    });
  }, { full: true });
}
