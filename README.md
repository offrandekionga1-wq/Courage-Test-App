# Cadence

Application Android hors ligne pour organiser son temps et suivre son train de vie :
planning à l'heure près, bilan de ce qui a réellement été fait, temps passé dans chaque
application du téléphone, et suivi des revenus, dépenses et économies.

## Installer

1. Ouvre la page **Releases** du dépôt et télécharge `Cadence-vX.Y.Z.apk` (version la plus récente).
2. Ouvre le fichier sur le téléphone et autorise l'installation depuis cette source.
3. Dans l'onglet **Écran**, touche « Ouvrir les réglages » et active l'accès aux données d'utilisation pour Cadence.

Les versions suivantes s'installent par-dessus sans perdre les données (même clé de signature).

## Ce que fait l'application

- **Planning** — vues jour, semaine, mois. Activités ponctuelles ou répétées (chaque jour, jours ouvrés, chaque semaine), rappel avant le début, notes. Suivi en direct d'une activité. Les activités passées sont à confirmer : « Fait » ou « Manqué ».
- **Bilan** — par semaine ou par mois : temps réalisé, taux de réalisation, temps par jour et par catégorie, comparaison avec la période précédente, ce qui a été fait, heures les plus actives.
- **Écran** — temps d'écran du jour (heure par heure), de la semaine et du mois ; applications les plus utilisées avec leur icône, ouvertures, déverrouillages, type d'application. Calculé sur le téléphone à partir du journal d'utilisation d'Android. Android ne garde le détail que quelques jours : Cadence le recopie à chaque ouverture, donc il suffit d'ouvrir l'appli au moins une fois par semaine pour garder l'historique.
- **Finances** — soldes des comptes, dépenses et revenus avec catégorie et note (ce qui a été acheté, pour quoi), transferts vers l'épargne, corrections de solde, revenus prévus. Bilans semaine, mois, année : revenus, dépenses, économies, taux d'épargne, postes de dépense, évolution de l'argent disponible.
- **Réglages** — devise (FCFA par défaut), plage horaire du planning, catégories et couleurs, sauvegarde / restauration en JSON.

## Publier une nouvelle version

Changer `version` dans `package.json`, ajouter sa section dans `CHANGELOG.md`, pousser sur la branche `claude/cadence` : GitHub Actions compile l'APK et crée la publication `cadence-vX.Y.Z`.

## Développer

```bash
npm install
npm run build                 # construit www/
cd www && python3 -m http.server   # aperçu dans le navigateur : index.html?demo (données d'exemple)
npm run android               # APK debug (Android SDK et Java 21 requis)
```

- `src/views/` — planning, bilan, écran, finances, réglages
- `src/store.js` — données locales ; `src/native.js` — accès au téléphone ; `src/charts.js` — graphiques SVG
- `android/app/src/main/java/com/kionga/cadence/UsageStatsPlugin.java` — lecture du temps d'écran (UsageStatsManager)
- `android/app/cadence-debug.keystore` — clé de signature fixe (usage personnel)

Technologies : Capacitor 8, JavaScript sans framework, esbuild.
