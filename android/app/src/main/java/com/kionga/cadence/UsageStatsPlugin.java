package com.kionga.cadence;

import android.app.AppOpsManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Build;
import android.os.Process;
import android.provider.Settings;
import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;

import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Temps passé dans chaque application, calculé hors ligne à partir du journal
 * d'utilisation d'Android (UsageStatsManager). Aucune donnée ne quitte le téléphone.
 */
@CapacitorPlugin(name = "UsageStats")
public class UsageStatsPlugin extends Plugin {

    // Types d'événements (valeurs numériques pour rester compatible avec minSdk 24)
    private static final int RESUMED = 1;            // ACTIVITY_RESUMED / MOVE_TO_FOREGROUND
    private static final int PAUSED = 2;             // ACTIVITY_PAUSED / MOVE_TO_BACKGROUND
    private static final int SCREEN_OFF = 16;        // SCREEN_NON_INTERACTIVE (API 28)
    private static final int KEYGUARD_SHOWN = 17;    // API 28
    private static final int KEYGUARD_HIDDEN = 18;   // API 28 : déverrouillage
    private static final int ACTIVITY_STOPPED = 23;  // API 29
    private static final int SHUTDOWN = 26;          // DEVICE_SHUTDOWN (API 29)

    private static final long DAY = 24L * 60 * 60 * 1000;

    private boolean granted() {
        Context ctx = getContext();
        AppOpsManager ops = (AppOpsManager) ctx.getSystemService(Context.APP_OPS_SERVICE);
        int mode;
        if (Build.VERSION.SDK_INT >= 29) {
            mode = ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.getPackageName());
        } else {
            mode = ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.getPackageName());
        }
        if (mode == AppOpsManager.MODE_DEFAULT) {
            return ctx.checkCallingOrSelfPermission("android.permission.PACKAGE_USAGE_STATS") == PackageManager.PERMISSION_GRANTED;
        }
        return mode == AppOpsManager.MODE_ALLOWED;
    }

    @PluginMethod
    public void hasPermission(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", granted());
        call.resolve(r);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
        i.setData(Uri.parse("package:" + getContext().getPackageName()));
        try {
            getActivity().startActivity(i);
        } catch (Exception e) {
            try {
                getActivity().startActivity(new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS));
            } catch (ActivityNotFoundException e2) {
                call.reject("Écran de réglage introuvable sur ce téléphone");
                return;
            }
        }
        call.resolve();
    }

    private static long startOfDay(long t) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(t);
        c.set(Calendar.HOUR_OF_DAY, 0);
        c.set(Calendar.MINUTE, 0);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        return c.getTimeInMillis();
    }

    private static long nextDay(long dayStart) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(dayStart);
        c.add(Calendar.DAY_OF_MONTH, 1);
        return c.getTimeInMillis();
    }

    private static String dateKey(long dayStart) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(dayStart);
        return String.format(java.util.Locale.ROOT, "%04d-%02d-%02d",
                c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
    }

    private Set<String> ignoredPackages() {
        Set<String> s = new HashSet<>();
        s.add("com.android.systemui");
        s.add("android");
        try {
            Intent home = new Intent(Intent.ACTION_MAIN);
            home.addCategory(Intent.CATEGORY_HOME);
            List<ResolveInfo> l = getContext().getPackageManager().queryIntentActivities(home, 0);
            for (ResolveInfo ri : l) {
                if (ri.activityInfo != null) s.add(ri.activityInfo.packageName);
            }
        } catch (Exception ignored) {
        }
        return s;
    }

    /** Un jour du rapport. */
    private static class Day {
        long start, end;
        String key;
        int unlocks = 0;
        int events = 0;
        long[] hours = new long[24];
        Map<String, Long> ms = new HashMap<>();
        Map<String, Integer> launches = new HashMap<>();
        boolean approx = false;
    }

    private static void addInterval(List<Day> days, Set<String> ignored, String pkg, long s, long e) {
        if (pkg == null || e <= s || ignored.contains(pkg)) return;
        for (Day d : days) {
            long a = Math.max(s, d.start), b = Math.min(e, d.end);
            if (b <= a) continue;
            Long cur = d.ms.get(pkg);
            d.ms.put(pkg, (cur == null ? 0 : cur) + (b - a));
            // Répartition par heure
            long t = a;
            while (t < b) {
                int h = (int) ((t - d.start) / (60L * 60 * 1000));
                if (h > 23) h = 23;
                long hourEnd = d.start + (h + 1) * 60L * 60 * 1000;
                long seg = Math.min(b, hourEnd) - t;
                if (seg <= 0) break;
                d.hours[h] += seg;
                t += seg;
            }
        }
    }

    private static Day dayAt(List<Day> days, long t) {
        for (Day d : days) if (t >= d.start && t < d.end) return d;
        return null;
    }

    /**
     * days : nombre de jours (aujourd'hui compris). Renvoie pour chaque jour le temps
     * au premier plan par application, la répartition par heure et les déverrouillages.
     */
    @PluginMethod
    public void getDays(final PluginCall call) {
        if (!granted()) {
            call.reject("Accès aux données d'utilisation non autorisé", "PERMISSION");
            return;
        }
        final int n = Math.max(1, Math.min(62, call.getInt("days", 7)));
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    call.resolve(compute(n));
                } catch (Exception e) {
                    call.reject("Lecture impossible : " + e.getMessage());
                }
            }
        }).start();
    }

    private JSObject compute(int n) {
        Context ctx = getContext();
        UsageStatsManager usm = (UsageStatsManager) ctx.getSystemService(Context.USAGE_STATS_SERVICE);
        long now = System.currentTimeMillis();
        long today = startOfDay(now);

        List<Day> days = new ArrayList<>();
        long s = today;
        for (int i = 0; i < n - 1; i++) s = startOfDay(s - DAY / 2);
        for (int i = 0; i < n; i++) {
            Day d = new Day();
            d.start = s;
            d.end = Math.min(nextDay(s), now);
            if (i == n - 1) d.end = now;
            d.key = dateKey(s);
            days.add(d);
            s = nextDay(s);
        }
        long rangeStart = days.get(0).start;
        Set<String> ignored = ignoredPackages();

        // Lecture des événements (une marge avant le début pour reprendre une session en cours)
        UsageEvents evs = usm.queryEvents(rangeStart - 3L * 60 * 60 * 1000, now);
        UsageEvents.Event ev = new UsageEvents.Event();
        String current = null;
        long currentStart = 0;
        while (evs != null && evs.hasNextEvent()) {
            evs.getNextEvent(ev);
            int type = ev.getEventType();
            long t = ev.getTimeStamp();
            String pkg = ev.getPackageName();
            Day d = dayAt(days, t);
            if (d != null) d.events++;
            if (type == RESUMED) {
                if (current != null && !current.equals(pkg)) {
                    addInterval(days, ignored, current, currentStart, t);
                }
                if (current == null || !current.equals(pkg)) {
                    current = pkg;
                    currentStart = t;
                    if (d != null && !ignored.contains(pkg)) {
                        Integer c = d.launches.get(pkg);
                        d.launches.put(pkg, (c == null ? 0 : c) + 1);
                    }
                }
            } else if (type == PAUSED || type == ACTIVITY_STOPPED) {
                if (current != null && current.equals(pkg)) {
                    addInterval(days, ignored, current, currentStart, t);
                    current = null;
                }
            } else if (type == SCREEN_OFF || type == KEYGUARD_SHOWN || type == SHUTDOWN) {
                if (current != null) {
                    addInterval(days, ignored, current, currentStart, t);
                    current = null;
                }
            } else if (type == KEYGUARD_HIDDEN) {
                if (d != null) d.unlocks++;
            }
        }
        if (current != null) addInterval(days, ignored, current, currentStart, now);

        // Jours anciens sans journal détaillé : statistiques agrégées d'Android (moins précises)
        for (Day d : days) {
            if (d.events > 0 || d.end >= now) continue;
            List<UsageStats> list = usm.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, d.start, d.end);
            if (list == null || list.isEmpty()) continue;
            for (UsageStats us : list) {
                long first = us.getFirstTimeStamp();
                if (first < d.start - 2L * 60 * 60 * 1000 || first >= d.end) continue;
                long fg = us.getTotalTimeInForeground();
                String pkg = us.getPackageName();
                if (fg <= 0 || ignored.contains(pkg)) continue;
                Long cur = d.ms.get(pkg);
                d.ms.put(pkg, (cur == null ? 0 : cur) + fg);
                d.approx = true;
            }
        }

        JSArray out = new JSArray();
        for (Day d : days) {
            JSObject o = new JSObject();
            o.put("date", d.key);
            o.put("start", d.start);
            o.put("complete", d.end < now);
            o.put("approx", d.approx);
            o.put("unlocks", d.unlocks);
            long total = 0;
            JSArray apps = new JSArray();
            for (Map.Entry<String, Long> e : d.ms.entrySet()) {
                if (e.getValue() < 1000) continue;
                JSObject a = new JSObject();
                a.put("pkg", e.getKey());
                a.put("ms", e.getValue());
                Integer l = d.launches.get(e.getKey());
                a.put("launches", l == null ? 0 : l);
                apps.put(a);
                total += e.getValue();
            }
            o.put("total", total);
            o.put("apps", apps);
            JSONArray hours = new JSONArray();
            for (long h : d.hours) hours.put(h);
            o.put("hours", hours);
            out.put(o);
        }
        JSObject r = new JSObject();
        r.put("days", out);
        r.put("own", ctx.getPackageName());
        return r;
    }

    private static String categoryName(int c) {
        switch (c) {
            case 0: return "Jeux";
            case 1: return "Audio";
            case 2: return "Vidéo";
            case 3: return "Photo";
            case 4: return "Social";
            case 5: return "Actualités";
            case 6: return "Cartes";
            case 7: return "Productivité";
            case 8: return "Accessibilité";
            default: return "Autre";
        }
    }

    /** Nom, icône (PNG en base64) et catégorie des applications demandées. */
    @PluginMethod
    public void getAppInfo(final PluginCall call) {
        final JSArray pkgs = call.getArray("packages", new JSArray());
        final int size = Math.max(24, Math.min(192, call.getInt("iconSize", 96)));
        new Thread(new Runnable() {
            @Override
            public void run() {
                PackageManager pm = getContext().getPackageManager();
                JSObject res = new JSObject();
                for (int i = 0; i < pkgs.length(); i++) {
                    String p = pkgs.optString(i, null);
                    if (p == null) continue;
                    JSObject o = new JSObject();
                    try {
                        ApplicationInfo ai = pm.getApplicationInfo(p, 0);
                        o.put("label", pm.getApplicationLabel(ai).toString());
                        o.put("system", (ai.flags & ApplicationInfo.FLAG_SYSTEM) != 0);
                        if (Build.VERSION.SDK_INT >= 26) o.put("category", categoryName(ai.category));
                        else o.put("category", "Autre");
                        try {
                            o.put("icon", iconData(pm.getApplicationIcon(ai), size));
                        } catch (Exception ignored) {
                        }
                    } catch (PackageManager.NameNotFoundException e) {
                        o.put("label", p);
                        o.put("removed", true);
                        o.put("category", "Autre");
                    }
                    res.put(p, o);
                }
                JSObject r = new JSObject();
                r.put("apps", res);
                call.resolve(r);
            }
        }).start();
    }

    private static String iconData(Drawable d, int size) {
        Bitmap bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bmp);
        d.setBounds(0, 0, size, size);
        d.draw(c);
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        bmp.compress(Bitmap.CompressFormat.PNG, 100, bos);
        bmp.recycle();
        return "data:image/png;base64," + Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP);
    }
}
