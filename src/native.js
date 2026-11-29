// Accès aux fonctions du téléphone : temps d'écran, rappels, sauvegarde, bouton retour.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { App } from '@capacitor/app';
import { S, occurrences, cat } from './store.js';
import { ymd, today, addDays, parseYmd, toMin } from './util.js';

export const isNative = Capacitor.isNativePlatform();
export const isDemo = !isNative && /[?&]demo/.test(location.search);

const UsageStats = registerPlugin('UsageStats');

/* ---------- Temps d'écran ---------- */

const UKEY = 'cadence.usage.v1';
const IKEY = 'cadence.icons.v1';

function loadUsage() {
  try {
    return JSON.parse(localStorage.getItem(UKEY)) || { days: {}, meta: {}, last: 0 };
  } catch {
    return { days: {}, meta: {}, last: 0 };
  }
}
export const U = loadUsage();
let icons = {};
try {
  icons = JSON.parse(localStorage.getItem(IKEY)) || {};
} catch {}
export const appIcon = (pkg) => icons[pkg] || null;

function saveUsage() {
  try {
    localStorage.setItem(UKEY, JSON.stringify(U));
  } catch (e) {
    console.error(e);
  }
}

export async function usageGranted() {
  if (isDemo) return true;
  if (!isNative) return false;
  try {
    return (await UsageStats.hasPermission()).granted;
  } catch {
    return false;
  }
}
export async function openUsageSettings() {
  if (isNative) await UsageStats.openSettings();
}

/** Lit le journal d'Android et met le cache local à jour. Renvoie true si de nouvelles données ont été lues. */
export async function refreshUsage(force = false) {
  if (isDemo) {
    if (!Object.keys(U.days).length) demoUsage();
    return true;
  }
  if (!isNative) return false;
  if (!(await usageGranted())) return false;
  if (!force && Date.now() - (U.last || 0) < 60 * 1000) return false;
  // Premier passage : 35 jours (selon ce qu'Android garde). Ensuite : depuis le dernier jour complet.
  const keys = Object.keys(U.days).filter((k) => U.days[k].complete && !U.days[k].approx).sort();
  let n = 35;
  if (keys.length) {
    const lastFull = parseYmd(keys[keys.length - 1]);
    n = Math.max(2, Math.min(35, Math.round((today() - lastFull) / 86400000) + 1));
  }
  const res = await UsageStats.getDays({ days: n });
  U.own = res.own;
  for (const d of res.days) {
    const cached = U.days[d.date];
    if (cached && d.approx && !cached.approx) continue; // ne pas remplacer un relevé précis par une estimation
    if (cached && cached.complete && !cached.approx && d.total < cached.total) continue;
    if (!cached && !d.total && !d.unlocks) continue;
    const apps = {};
    for (const a of d.apps) apps[a.pkg] = [a.ms, a.launches];
    U.days[d.date] = { total: d.total, unlocks: d.unlocks, apps, hours: d.hours, approx: d.approx, complete: d.complete };
  }
  U.last = Date.now();
  // Noms et icônes des nouvelles applications
  const all = new Set();
  for (const d of Object.values(U.days)) for (const p of Object.keys(d.apps)) all.add(p);
  const missing = [...all].filter((p) => !U.meta[p] || !icons[p] && !U.meta[p].noIcon);
  for (let i = 0; i < missing.length; i += 25) {
    const chunk = missing.slice(i, i + 25);
    try {
      const info = await UsageStats.getAppInfo({ packages: chunk, iconSize: 72 });
      for (const [p, o] of Object.entries(info.apps)) {
        U.meta[p] = { label: o.label, category: o.category, system: o.system, removed: o.removed, noIcon: !o.icon };
        if (o.icon) icons[p] = o.icon;
      }
    } catch (e) {
      console.error(e);
    }
  }
  try {
    localStorage.setItem(IKEY, JSON.stringify(icons));
  } catch {}
  // On garde 400 jours au maximum
  const ks = Object.keys(U.days).sort();
  while (ks.length > 400) delete U.days[ks.shift()];
  saveUsage();
  return true;
}

export function appLabel(pkg) {
  return U.meta[pkg]?.label || pkg.split('.').slice(-1)[0];
}

/* ---------- Rappels ---------- */

let notifAsked = false;
export async function ensureNotifPermission() {
  if (!isNative) return false;
  try {
    let p = await LocalNotifications.checkPermissions();
    if (p.display !== 'granted' && !notifAsked) {
      notifAsked = true;
      p = await LocalNotifications.requestPermissions();
    }
    return p.display === 'granted';
  } catch {
    return false;
  }
}

function notifId(evId, key) {
  let h = 0;
  const s = evId + key;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h % 2000000000) + 1;
}

/** Reprogramme les rappels des 10 prochains jours */
export async function scheduleReminders() {
  if (!isNative) return;
  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
    const now = Date.now();
    const list = [];
    for (const o of occurrences(today(), addDays(today(), 10))) {
      if (!o.ev.remind || o.status !== 'planned') continue;
      const at = new Date(o.date.getFullYear(), o.date.getMonth(), o.date.getDate(), 0, o.start - o.ev.remind);
      if (at.getTime() <= now + 5000) continue;
      list.push({
        id: notifId(o.ev.id, o.key),
        title: o.ev.title || cat(o.cat).name,
        body: `${o.ev.start} – ${o.ev.end} · ${cat(o.cat).name}`,
        schedule: { at, allowWhileIdle: true },
        smallIcon: 'ic_stat_cadence',
      });
      if (list.length >= 60) break;
    }
    if (list.length) await LocalNotifications.schedule({ notifications: list });
  } catch (e) {
    console.error('Rappels', e);
  }
}

/* ---------- Sauvegarde ---------- */

export async function exportBackup() {
  const data = JSON.stringify({ app: 'cadence', exported: new Date().toISOString(), data: S, usage: U }, null, 1);
  const name = `cadence-sauvegarde-${ymd(new Date())}.json`;
  if (isNative) {
    const w = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: 'Sauvegarde Cadence', files: [w.uri], dialogTitle: 'Enregistrer la sauvegarde' });
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    a.download = name;
    a.click();
  }
  S.meta.lastBackup = Date.now();
}

export function restoreUsage(u) {
  if (!u || !u.days) return;
  Object.assign(U, u);
  saveUsage();
}

/* ---------- Bouton retour Android ---------- */

export function onBack(fn) {
  if (isNative) App.addListener('backButton', fn);
}
export function exitApp() {
  if (isNative) App.minimizeApp();
}
export function onResume(fn) {
  if (isNative) App.addListener('resume', fn);
}

/* ---------- Données de démonstration (navigateur uniquement, ?demo) ---------- */

function demoUsage() {
  const apps = [
    ['com.whatsapp', 'WhatsApp', 'Social', 70],
    ['com.zhiliaoapp.musically', 'TikTok', 'Vidéo', 85],
    ['com.google.android.youtube', 'YouTube', 'Vidéo', 55],
    ['com.android.chrome', 'Chrome', 'Productivité', 35],
    ['com.instagram.android', 'Instagram', 'Social', 25],
    ['com.roblox.client', 'Roblox', 'Jeux', 30],
    ['com.github.android', 'GitHub', 'Productivité', 12],
    ['com.anthropic.claude', 'Claude', 'Productivité', 28],
    ['com.spotify.music', 'Spotify', 'Audio', 10],
    ['com.google.android.gm', 'Gmail', 'Productivité', 8],
    ['com.ibispaint.artist', 'ibis Paint X', 'Photo', 22],
    ['org.telegram.messenger', 'Telegram', 'Social', 9],
  ];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 34; i >= 0; i--) {
    const d = addDays(today(), -i);
    const day = { total: 0, unlocks: Math.round(40 + rnd() * 60), apps: {}, hours: new Array(24).fill(0), approx: false, complete: i > 0 };
    for (const [p, , , avg] of apps) {
      const ms = Math.round(avg * (0.3 + rnd() * 1.4) * 60000 * (i === 0 ? 0.55 : 1));
      if (ms < 60000) continue;
      day.apps[p] = [ms, Math.round(2 + rnd() * 20)];
      day.total += ms;
    }
    const w = [0, 0, 0, 0, 0, 0, 0.2, 0.6, 0.8, 0.6, 0.5, 0.6, 1, 1, 0.7, 0.6, 0.7, 0.9, 1.2, 1.4, 1.6, 1.5, 1.1, 0.5];
    const ws = w.reduce((a, b) => a + b, 0);
    day.hours = w.map((x) => Math.round((day.total * x) / ws));
    U.days[ymd(d)] = day;
  }
  for (const [p, label, category] of apps) U.meta[p] = { label, category };
}
