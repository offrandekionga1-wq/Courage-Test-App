// Finances : comptes, mouvements, revenus prévus, bilans semaine / mois / année.
import {
  S, save, account, txCat, balance, totalBalance, savingsBalance, finStats, plannedMonthlyIncome, newTx, ACCOUNT_TYPES,
} from '../store.js';
import {
  ymd, parseYmd, today, addDays, addMonths, startOfWeek, startOfMonth, daysInMonth, weekLabel, monthLabel, fmtDateLong,
  fmtDateShort, DAYS_LETTER, MONTHS_SHORT, esc, cap, pct, delta, weekNumber, uid,
} from '../util.js';
import { icon, ACCOUNT_ICON } from '../icons.js';
import {
  seg, periodNav, bindSeg, dot, deltaBadge, empty, openSheet, toast, money, parseAmount, chips, bindChips, confirmSheet,
} from '../ui.js';
import { groupedBars, lineChart, segBar } from '../charts.js';

const st = { tab: 'overview', mode: 'month', cur: today(), filter: 'all', q: '', listMonth: startOfMonth(today()) };
const C_IN = '#0aac23', C_OUT = '#eb6263', C_NET = '#338ced', C_SAVE = '#9887ef';

export function render(el) {
  el.innerHTML = `
  <header class="top"><div><h1>Finances</h1><span class="sub">${esc(S.settings.currency)}</span></div>
    <button class="ibtn" data-act="accounts" aria-label="Comptes">${icon('wallet', 20)}</button></header>
  ${seg('tab', [['overview', 'Aperçu'], ['list', 'Mouvements'], ['report', 'Bilan']], st.tab)}
  <div class="fbody">${st.tab === 'overview' ? overview() : st.tab === 'list' ? list() : report()}</div>
  <button class="fab" data-act="new" aria-label="Nouveau mouvement">${icon('plus', 24)}</button>`;
  bindSeg(el, 'tab', (v) => {
    st.tab = v;
    render(el);
  });
  el.querySelector('[data-act="new"]').onclick = () => editTx(null);
  el.querySelector('[data-act="accounts"]').onclick = () => accountsSheet();
  const body = el.querySelector('.fbody');
  body.addEventListener('click', (e) => {
    const tx = e.target.closest('[data-tx]');
    if (tx) return editTx(S.transactions.find((t) => t.id === tx.dataset.tx));
    const ac = e.target.closest('[data-acc]');
    if (ac) return editAccount(account(ac.dataset.acc));
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    if (act === 'plan') incomePlanSheet();
    if (act === 'quick-exp') editTx(null, 'expense');
    if (act === 'quick-inc') editTx(null, 'income');
    if (act === 'quick-tr') editTx(null, 'transfer');
    if (act === 'see-all') ((st.tab = 'list'), render(el));
    if (act === 'prev' || act === 'next') {
      const dir = act === 'prev' ? -1 : 1;
      if (st.tab === 'list') st.listMonth = addMonths(st.listMonth, dir);
      else if (st.mode === 'week') st.cur = addDays(st.cur, 7 * dir);
      else if (st.mode === 'month') st.cur = addMonths(st.cur, dir);
      else st.cur = new Date(st.cur.getFullYear() + dir, 0, 1);
      render(el);
    }
  });
  bindSeg(el, 'mode', (v) => {
    st.mode = v;
    render(el);
  });
  bindSeg(el, 'filter', (v) => {
    st.filter = v;
    render(el);
  });
  const q = el.querySelector('#fq');
  if (q)
    q.oninput = () => {
      st.q = q.value;
      const pos = q.selectionStart;
      render(el);
      const q2 = el.querySelector('#fq');
      q2.focus();
      q2.setSelectionRange(pos, pos);
    };
}

/* ---------- Aperçu ---------- */

function txRow(t) {
  let ic, title, sub, amt, cls;
  if (t.type === 'transfer') {
    ic = `<span class="txic tr">${icon('transfer', 18)}</span>`;
    title = `${account(t.account).name} → ${account(t.to).name}`;
    sub = 'Transfert';
    amt = money(t.amount);
    cls = '';
  } else if (t.type === 'adjust') {
    ic = `<span class="txic tr">${icon('edit', 16)}</span>`;
    title = 'Correction du solde';
    sub = account(t.account).name;
    amt = money(t.amount, { sign: true });
    cls = '';
  } else {
    const c = txCat(t.cat);
    ic = `<span class="txic" style="--c:${c.color}">${icon(t.type === 'income' ? 'downLeft' : 'up', 18)}</span>`;
    title = t.note || c.name;
    sub = `${t.note ? c.name + ' · ' : ''}${account(t.account).name}`;
    amt = money(t.type === 'income' ? t.amount : -t.amount, { sign: true });
    cls = t.type === 'income' ? 'pos' : '';
  }
  return `<button class="li tx" data-tx="${t.id}">${ic}<div class="lt"><b>${esc(title)}</b><span>${esc(sub)}</span></div><b class="amt ${cls}">${amt}</b></button>`;
}

function overview() {
  const t = today(), tk = ymd(t);
  const ms = startOfMonth(t), me = addDays(ms, daysInMonth(ms) - 1);
  const m = finStats(ymd(ms), ymd(me));
  const ws = startOfWeek(t, S.settings.weekStart);
  const w = finStats(ymd(ws), ymd(addDays(ws, 6)));
  const d = finStats(tk, tk);
  const plan = plannedMonthlyIncome();
  const total = totalBalance();
  const sav = savingsBalance();
  const recent = [...S.transactions].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.created - a.created)).slice(0, 6);
  const dayOfMonth = t.getDate(), dim = daysInMonth(t);
  const projected = dayOfMonth > 3 ? (m.expense / dayOfMonth) * dim : null;
  return `
  <section class="hero">
    <small>Disponible au total</small>
    <b class="${total < 0 ? 'neg' : ''}">${money(total)}</b>
    <span>dont ${money(sav)} d'épargne</span>
  </section>
  <div class="accs">${S.accounts
    .map((a) => `<button class="acc" data-acc="${a.id}">${icon(ACCOUNT_ICON[a.type] || 'wallet', 18)}<span>${esc(a.name)}</span><b class="${balance(a.id) < 0 ? 'neg' : ''}">${money(balance(a.id))}</b></button>`)
    .join('')}</div>
  <div class="quick">
    <button data-act="quick-exp">${icon('up', 18)}<span>Dépense</span></button>
    <button data-act="quick-inc">${icon('downLeft', 18)}<span>Revenu</span></button>
    <button data-act="quick-tr">${icon('transfer', 18)}<span>Transfert</span></button>
  </div>
  <section class="card">
    <h3>${cap(monthLabel(t))}</h3>
    <div class="kv"><span>Revenus reçus</span><b class="pos">${money(m.income)}</b></div>
    ${plan ? `<div class="pbar lg"><i style="width:${Math.min(100, pct(m.income, plan))}%;background:${C_IN}"></i></div><p class="muted sm">${pct(m.income, plan)} % des ${money(plan)} prévus ce mois</p>` : ''}
    <div class="kv"><span>Dépenses</span><b>${money(m.expense)}</b></div>
    ${projected ? `<p class="muted sm">Au rythme actuel : environ ${money(projected)} sur le mois</p>` : ''}
    <div class="sep"></div>
    <div class="kv"><span>Solde du mois (revenus − dépenses)</span><b class="${m.net < 0 ? 'neg' : 'pos'}">${money(m.net, { sign: true })}</b></div>
    <div class="kv"><span>Mis de côté (épargne)</span><b>${money(m.saved, { sign: true })}</b></div>
  </section>
  <div class="kpis">
    <div class="kpi"><small>Dépensé aujourd'hui</small><b>${money(d.expense)}</b></div>
    <div class="kpi"><small>Cette semaine</small><b>${money(w.expense)}</b><span>${w.income ? 'reçu ' + money(w.income) : ''}</span></div>
  </div>
  <section class="card">
    <div class="h3row"><h3>Revenus prévus</h3><button class="btn sm ghost" data-act="plan">Gérer</button></div>
    ${S.incomePlan.length ? S.incomePlan.map((p) => `<div class="kv"><span>${esc(p.name)}</span><small>${p.freq === 'week' ? 'par semaine' : 'par mois'}</small><b>${money(p.amount)}</b></div>`).join('') + `<div class="sep"></div><div class="kv"><span>Total mensuel estimé</span><b>${money(plan)}</b></div>` : `<p class="muted">Indique ce que tu perçois chaque mois (salaire, prestations…) pour suivre ce qui est reçu.</p>`}
  </section>
  <section class="card">
    <div class="h3row"><h3>Derniers mouvements</h3>${S.transactions.length > 6 ? `<button class="btn sm ghost" data-act="see-all">Tout voir</button>` : ''}</div>
    ${recent.length ? `<div class="list">${recent.map(txRow).join('')}</div>` : `<p class="muted">Aucun mouvement. Commence par indiquer le solde de tes comptes (icône portefeuille en haut), puis ajoute tes dépenses au fil de la journée.</p>`}
  </section>`;
}

/* ---------- Mouvements ---------- */

function list() {
  const ms = st.listMonth, me = addDays(ms, daysInMonth(ms) - 1);
  const q = st.q.trim().toLowerCase();
  let txs = S.transactions.filter((t) => t.date >= ymd(ms) && t.date <= ymd(me));
  if (st.filter !== 'all') txs = txs.filter((t) => (st.filter === 'transfer' ? t.type === 'transfer' || t.type === 'adjust' : t.type === st.filter));
  if (q) txs = txs.filter((t) => (t.note || '').toLowerCase().includes(q) || txCat(t.cat).name.toLowerCase().includes(q) || account(t.account).name.toLowerCase().includes(q));
  txs.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.created - a.created));
  const groups = new Map();
  for (const t of txs) {
    if (!groups.has(t.date)) groups.set(t.date, []);
    groups.get(t.date).push(t);
  }
  const s = finStats(ymd(ms), ymd(me));
  return `${periodNav(monthLabel(ms), '', true)}
  <div class="kpis three">
    <div class="kpi"><small>Revenus</small><b class="pos">${money(s.income, { compact: true })}</b></div>
    <div class="kpi"><small>Dépenses</small><b>${money(s.expense, { compact: true })}</b></div>
    <div class="kpi"><small>Solde</small><b class="${s.net < 0 ? 'neg' : ''}">${money(s.net, { compact: true, sign: true })}</b></div>
  </div>
  ${seg('filter', [['all', 'Tout'], ['expense', 'Dépenses'], ['income', 'Revenus'], ['transfer', 'Transferts']], st.filter, 'small')}
  <label class="search">${icon('search', 18)}<input id="fq" placeholder="Rechercher une note, une catégorie…" value="${esc(st.q)}"></label>
  ${groups.size ? [...groups.entries()]
    .map(([k, arr]) => {
      const out = arr.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
      return `<div class="dgroup"><div class="dh"><span>${esc(cap(fmtDateLong(parseYmd(k))))}</span>${out ? `<span>−${money(out, { bare: true })}</span>` : ''}</div><div class="list card flat">${arr.map(txRow).join('')}</div></div>`;
    })
    .join('') : empty('list', 'Aucun mouvement', q ? 'Aucun résultat pour cette recherche.' : 'Rien d’enregistré ce mois-ci.')}`;
}

/* ---------- Bilan ---------- */

function periodRange() {
  const c = st.cur;
  if (st.mode === 'week') {
    const a = startOfWeek(c, S.settings.weekStart);
    return [a, addDays(a, 6), weekLabel(a), `Semaine ${weekNumber(a)}`];
  }
  if (st.mode === 'month') {
    const a = startOfMonth(c);
    return [a, addDays(a, daysInMonth(a) - 1), monthLabel(a), ''];
  }
  const a = new Date(c.getFullYear(), 0, 1);
  return [a, new Date(c.getFullYear(), 11, 31), String(c.getFullYear()), ''];
}

function report() {
  const [from, to, label, sub] = periodRange();
  const t = today();
  const s = finStats(ymd(from), ymd(to));
  let pf, pt;
  if (st.mode === 'week') ((pf = addDays(from, -7)), (pt = addDays(from, -1)));
  else if (st.mode === 'month') ((pf = addMonths(from, -1)), (pt = addDays(from, -1)));
  else ((pf = new Date(from.getFullYear() - 1, 0, 1)), (pt = new Date(from.getFullYear() - 1, 11, 31)));
  const p = finStats(ymd(pf), ymd(pt));
  const rate = s.income > 0 ? Math.round((s.net / s.income) * 100) : null;

  // Découpage pour le graphique
  const buckets = [];
  if (st.mode === 'week') for (let i = 0; i < 7; i++) {
    const d = addDays(from, i);
    buckets.push({ l: DAYS_LETTER[d.getDay()], a: d, b: d, t: cap(fmtDateLong(d)) });
  }
  else if (st.mode === 'month') {
    let a = from;
    while (a <= to) {
      let b = addDays(startOfWeek(a, S.settings.weekStart), 6);
      if (b > to) b = to;
      buckets.push({ l: `${a.getDate()}–${b.getDate()}`, a, b, t: `Du ${fmtDateShort(a)} au ${fmtDateShort(b)}` });
      a = addDays(b, 1);
    }
  } else for (let i = 0; i < 12; i++) {
    const a = new Date(from.getFullYear(), i, 1);
    buckets.push({ l: MONTHS_SHORT[i].slice(0, 3).replace('.', ''), a, b: addDays(a, daysInMonth(a) - 1), t: monthLabel(a) });
  }
  const bs = buckets.map((b) => finStats(ymd(b.a), ymd(b.b)));
  const wealth = buckets.map((b) => (ymd(b.a) > ymd(t) ? null : totalBalance(ymd(b.b < t ? b.b : t))));
  const savings = buckets.map((b) => (ymd(b.a) > ymd(t) ? null : savingsBalance(ymd(b.b < t ? b.b : t))));

  const exp = [...s.byExp.entries()].map(([id, v]) => ({ c: txCat(id), v, prev: p.byExp.get(id) || 0 })).sort((a, b) => b.v - a.v);
  const inc = [...s.byInc.entries()].map(([id, v]) => ({ c: txCat(id), v })).sort((a, b) => b.v - a.v);
  const biggest = s.txs.filter((t) => t.type === 'expense').sort((a, b) => b.amount - a.amount).slice(0, 6);
  const periodWord = st.mode === 'week' ? 'cette semaine' : st.mode === 'month' ? 'ce mois-ci' : 'cette année';

  return `${seg('mode', [['week', 'Semaine'], ['month', 'Mois'], ['year', 'Année']], st.mode)}
  ${periodNav(label, sub, +to < +t)}
  ${!s.txs.length ? empty('chart', 'Aucun mouvement sur la période', 'Ajoute tes revenus et dépenses pour obtenir ton bilan.') : `
  <section class="card summary">
    <p>Tu as perçu <b class="pos">${money(s.income)}</b> et dépensé <b>${money(s.expense)}</b> ${periodWord}.
    ${s.net >= 0 ? `Il te reste <b class="pos">${money(s.net)}</b>` : `Tu as dépensé <b class="neg">${money(-s.net)}</b> de plus que tes revenus`}${rate != null && s.net > 0 ? `, soit ${rate} % de tes revenus` : ''}.
    ${exp[0] ? `Premier poste : <b>${esc(exp[0].c.name)}</b> (${pct(exp[0].v, s.expense)} %).` : ''}</p>
  </section>
  <div class="kpis">
    <div class="kpi"><small>Revenus</small><b class="pos">${money(s.income)}</b>${deltaBadge(delta(s.income, p.income))}</div>
    <div class="kpi"><small>Dépenses</small><b>${money(s.expense)}</b>${deltaBadge(delta(s.expense, p.expense), true)}</div>
    <div class="kpi"><small>Économisé (net)</small><b class="${s.net < 0 ? 'neg' : ''}">${money(s.net, { sign: true })}</b><span>${rate != null ? `taux d'épargne ${rate} %` : ''}</span></div>
    <div class="kpi"><small>Versé sur l'épargne</small><b>${money(s.saved, { sign: true })}</b></div>
  </div>
  <section class="card">
    <h3>Revenus et dépenses</h3>
    ${groupedBars({
      labels: buckets.map((b) => b.l),
      series: [{ name: 'Revenus', color: C_IN, values: bs.map((x) => x.income) }, { name: 'Dépenses', color: C_OUT, values: bs.map((x) => x.expense) }],
      fmt: (v) => money(v),
      axisFmt: (v) => money(v, { compact: true, bare: true }),
      tipTitle: (i) => buckets[i].t,
    })}
    <div class="legend"><span>${dot(C_IN)}Revenus</span><span>${dot(C_OUT)}Dépenses</span></div>
  </section>
  ${exp.length ? `<section class="card">
    <h3>Où est parti ton argent</h3>
    ${segBar(exp.map((x) => ({ name: x.c.name, color: x.c.color, value: x.v })), (v) => money(v))}
    <div class="rows">${exp.map((x) => `<div class="kv">${dot(x.c.color)}<span>${esc(x.c.name)}</span><small>${pct(x.v, s.expense)} %</small><b>${money(x.v)}</b>${deltaBadge(delta(x.v, x.prev), true)}</div>`).join('')}</div>
  </section>` : ''}
  ${biggest.length ? `<section class="card">
    <h3>Plus grosses dépenses</h3>
    <div class="list">${biggest.map(txRow).join('')}</div>
  </section>` : ''}
  ${inc.length ? `<section class="card">
    <h3>D'où vient ton argent</h3>
    <div class="rows">${inc.map((x) => `<div class="kv">${dot(x.c.color)}<span>${esc(x.c.name)}</span><small>${pct(x.v, s.income)} %</small><b>${money(x.v)}</b></div>`).join('')}</div>
  </section>` : ''}
  <section class="card">
    <h3>Évolution de ton argent</h3>
    ${lineChart({
      labels: buckets.map((b) => b.l),
      series: [{ name: 'Total disponible', color: C_NET, values: wealth, area: true }, { name: 'Épargne', color: C_SAVE, values: savings }],
      fmt: (v) => money(v),
      axisFmt: (v) => money(v, { compact: true, bare: true }),
      tipTitle: (i) => `Fin : ${buckets[i].t}`,
    })}
    <div class="legend"><span>${dot(C_NET)}Total disponible</span><span>${dot(C_SAVE)}Épargne</span></div>
  </section>`}`;
}

/* ---------- Saisie d'un mouvement ---------- */

function fmtInput(v) {
  if (typeof v === 'string') return v;
  const [i, d] = String(v).split('.');
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (d ? ',' + d : '');
}

export function editTx(tx, type) {
  const isNew = !tx;
  const d = tx ? { ...tx } : { type: type || 'expense', amount: '', account: S.accounts[0]?.id, to: S.accounts.find((a) => a.type === 'savings')?.id || S.accounts[1]?.id, cat: null, date: ymd(new Date()), note: '' };
  if (d.type === 'adjust') {
    return confirmSheet('Correction du solde', `Correction de ${money(d.amount, { sign: true })} sur ${account(d.account).name}, le ${fmtDateShort(parseYmd(d.date))}.`, 'Supprimer la correction', () => {
      S.transactions = S.transactions.filter((t) => t.id !== tx.id);
      save();
    });
  }
  const accOpts = (sel) => S.accounts.map((a) => `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
  const catsFor = (ty) => (ty === 'income' ? S.incomeCats : S.expenseCats);
  let cur = { ...d };
  if (!cur.cat) cur.cat = catsFor(cur.type)[0]?.id;
  const body = () => `
    ${seg('ty', [['expense', 'Dépense'], ['income', 'Revenu'], ['transfer', 'Transfert']], cur.type, 'wide')}
    <label class="amount"><input id="ta" inputmode="decimal" placeholder="0" value="${cur.amount === '' ? '' : esc(fmtInput(cur.amount))}" autocomplete="off"><span>${esc(S.settings.currency)}</span></label>
    <div class="grid2">
      <label class="fld"><span>${cur.type === 'transfer' ? 'Depuis' : cur.type === 'income' ? 'Sur le compte' : 'Payé avec'}</span><select id="tac">${accOpts(cur.account)}</select></label>
      ${cur.type === 'transfer' ? `<label class="fld"><span>Vers</span><select id="tto">${accOpts(cur.to)}</select></label>` : `<label class="fld"><span>Date</span><input id="td" type="date" value="${cur.date}"></label>`}
    </div>
    ${cur.type === 'transfer' ? `<label class="fld"><span>Date</span><input id="td" type="date" value="${cur.date}"></label>` : `<div class="fld"><span>Catégorie</span>${chips('tc', catsFor(cur.type), cur.cat)}</div>`}
    <label class="fld"><span>${cur.type === 'expense' ? "Note : ce que tu as acheté, pour quoi faire" : 'Note'}</span><input id="tn" value="${esc(cur.note)}" maxlength="120" placeholder="${cur.type === 'expense' ? 'Ex. Courses du marché, recharge internet…' : cur.type === 'income' ? 'Ex. Paiement client, salaire de novembre…' : 'Ex. Mise de côté de fin de semaine'}"></label>
    <div class="row-btns">
      ${!isNew ? `<button class="btn ghost danger-t" data-del>${icon('trash', 16)} Supprimer</button>` : ''}
      <button class="btn primary" data-save>${isNew ? 'Ajouter' : 'Enregistrer'}</button>
    </div>`;
  openSheet(isNew ? 'Nouveau mouvement' : 'Mouvement', body(), (el, close) => {
    const wrap = el.querySelector('.sheet-body');
    const collect = () => {
      cur.amount = wrap.querySelector('#ta').value;
      cur.account = wrap.querySelector('#tac').value;
      const to = wrap.querySelector('#tto');
      if (to) cur.to = to.value;
      cur.date = wrap.querySelector('#td').value;
      cur.note = wrap.querySelector('#tn').value;
    };
    const bind = () => {
      bindSeg(wrap, 'ty', (v) => {
        collect();
        cur.type = v;
        if (v !== 'transfer' && !catsFor(v).some((c) => c.id === cur.cat)) cur.cat = catsFor(v)[0]?.id;
        wrap.innerHTML = body();
        bind();
      });
      bindChips(wrap, 'tc', (v) => (cur.cat = v));
      const amt = wrap.querySelector('#ta');
      amt.oninput = () => {
        const raw = amt.value.replace(/[^0-9.,]/g, '');
        const [i, dec] = raw.split(/[.,]/);
        const fmtd = (i || '').replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (dec !== undefined ? ',' + dec.slice(0, 2) : '');
        amt.value = fmtd;
      };
      if (isNew) setTimeout(() => amt.focus(), 250);
      wrap.querySelector('[data-save]').onclick = () => {
        collect();
        const amount = parseAmount(cur.amount);
        if (!(amount > 0)) return toast('Indique un montant');
        if (cur.type === 'transfer' && cur.to === cur.account) return toast('Choisis deux comptes différents');
        if (!cur.date) return toast('Indique une date');
        const p = { type: cur.type, amount, account: cur.account, to: cur.type === 'transfer' ? cur.to : undefined, cat: cur.type === 'transfer' ? undefined : cur.cat, date: cur.date, note: cur.note.trim() };
        if (isNew) newTx(p);
        else Object.assign(tx, p);
        close();
        save();
        toast(isNew ? 'Mouvement ajouté' : 'Mouvement modifié');
      };
      const del = wrap.querySelector('[data-del]');
      if (del)
        del.onclick = () => {
          S.transactions = S.transactions.filter((t) => t.id !== tx.id);
          close();
          save();
        };
    };
    bind();
  });
}

/* ---------- Comptes ---------- */

function accountsSheet() {
  const draw = () => `<div class="list">${S.accounts
    .map((a) => `<button class="li" data-acc="${a.id}"><span class="txic tr">${icon(ACCOUNT_ICON[a.type] || 'wallet', 18)}</span><div class="lt"><b>${esc(a.name)}</b><span>${esc((ACCOUNT_TYPES.find((x) => x[0] === a.type) || [, 'Autre'])[1])}</span></div><b class="amt">${money(balance(a.id))}</b></button>`)
    .join('')}</div>
    <button class="btn ghost block" data-add>${icon('plus', 16)} Ajouter un compte</button>`;
  openSheet('Comptes', draw(), (el, close) => {
    el.querySelector('.sheet-body').addEventListener('click', (e) => {
      const a = e.target.closest('[data-acc]');
      if (a) {
        close();
        editAccount(account(a.dataset.acc));
      }
      if (e.target.closest('[data-add]')) {
        close();
        editAccount(null);
      }
    });
  });
}

function editAccount(acc) {
  const isNew = !acc;
  const a = acc || { name: '', type: 'bank', initial: 0 };
  const bal = isNew ? 0 : balance(acc.id);
  openSheet(
    isNew ? 'Nouveau compte' : a.name,
    `<label class="fld"><span>Nom</span><input id="an" value="${esc(a.name)}" placeholder="Ex. Banque, Airtel Money…" maxlength="40"></label>
    <label class="fld"><span>Type</span><select id="at">${ACCOUNT_TYPES.map(([v, l]) => `<option value="${v}" ${v === a.type ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="fld"><span>${isNew ? 'Solde actuel' : 'Solde réel aujourd’hui'}</span><input id="ab" inputmode="decimal" value="${bal ? String(bal).replace('.', ',') : ''}" placeholder="0"></label>
    ${!isNew ? `<p class="hint">Si le solde réel diffère, une correction est enregistrée à la date du jour : ton historique reste intact.</p>` : ''}
    <div class="row-btns">
      ${!isNew && S.accounts.length > 1 ? `<button class="btn ghost danger-t" data-del>${icon('trash', 16)} Supprimer</button>` : ''}
      <button class="btn primary" data-save>Enregistrer</button>
    </div>`,
    (el, close) => {
      el.querySelector('[data-save]').onclick = () => {
        const name = el.querySelector('#an').value.trim();
        if (!name) return toast('Donne un nom au compte');
        const type = el.querySelector('#at').value;
        const target = parseAmount(el.querySelector('#ab').value);
        if (isNew) {
          S.accounts.push({ id: uid(), name, type, initial: target });
        } else {
          acc.name = name;
          acc.type = type;
          const diff = Math.round((target - balance(acc.id)) * 100) / 100;
          if (diff) {
            if (!S.transactions.some((t) => t.account === acc.id)) acc.initial = (Number(acc.initial) || 0) + diff;
            else newTx({ type: 'adjust', amount: diff, account: acc.id, date: ymd(new Date()) });
          }
        }
        close();
        save();
      };
      const del = el.querySelector('[data-del]');
      if (del)
        del.onclick = () => {
          const used = S.transactions.filter((t) => t.account === acc.id || t.to === acc.id).length;
          confirmSheet('Supprimer le compte', used ? `${used} mouvement(s) utilisent ce compte et seront aussi supprimés.` : 'Ce compte sera supprimé.', 'Supprimer', () => {
            S.transactions = S.transactions.filter((t) => t.account !== acc.id && t.to !== acc.id);
            S.accounts = S.accounts.filter((x) => x !== acc);
            close();
            save();
          });
        };
    }
  );
}

/* ---------- Revenus prévus ---------- */

function incomePlanSheet() {
  const draw = () => `<p class="muted">Ce que tu perçois régulièrement. Sert à comparer ce qui est prévu à ce qui est reçu.</p>
  <div class="list">${S.incomePlan
    .map((p) => `<div class="li"><div class="lt"><b>${esc(p.name)}</b><span>${p.freq === 'week' ? 'Chaque semaine' : 'Chaque mois'}</span></div><b class="amt">${money(p.amount)}</b><button class="ibtn" data-rm="${p.id}" aria-label="Retirer">${icon('trash', 16)}</button></div>`)
    .join('')}</div>
  <div class="grid2">
    <label class="fld"><span>Source</span><input id="pn" placeholder="Ex. Salaire" maxlength="40"></label>
    <label class="fld"><span>Montant</span><input id="pa" inputmode="decimal" placeholder="0"></label>
  </div>
  ${seg('pf', [['month', 'Par mois'], ['week', 'Par semaine']], 'month', 'wide')}
  <button class="btn primary block" data-add>${icon('plus', 16)} Ajouter</button>`;
  openSheet('Revenus prévus', draw(), (el) => {
    const body = el.querySelector('.sheet-body');
    let freq = 'month';
    const bind = () => bindSeg(body, 'pf', (v) => (freq = v));
    bind();
    body.addEventListener('click', (e) => {
      const rm = e.target.closest('[data-rm]');
      if (rm) {
        S.incomePlan = S.incomePlan.filter((p) => p.id !== rm.dataset.rm);
        save();
        body.innerHTML = draw();
        bind();
        return;
      }
      if (e.target.closest('[data-add]')) {
        const name = body.querySelector('#pn').value.trim(), amount = parseAmount(body.querySelector('#pa').value);
        if (!name || !(amount > 0)) return toast('Source et montant requis');
        S.incomePlan.push({ id: uid(), name, amount, freq });
        save();
        body.innerHTML = draw();
        freq = 'month';
        bind();
      }
    });
  });
}
