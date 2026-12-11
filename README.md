# WarLike Gaming — deux espaces distincts

## Gaming Public
Site statique existant, catalogue public et fiches individuelles générées à partir de `data/games.json`. Node.js 22+, `npm test` puis `npm run build`. Pages : branche main, commande npm run build, sortie dist. Aucun téléchargement, achat ou lancement n'est annoncé tant qu'une vraie version n'existe pas. Les quatre entrées historiques restent inchangées en attente de validation de la publication.

## Game Design privé (GD.01)
Le dossier `design/` est un Worker indépendant, **jamais copié dans dist**. Il héberge les fiches de conception modifiables des projets Engine, le moteur de recherche, les filtres, l'export JSON, les statuts et un CRUD persistant. Les huit fiches initiales sont un inventaire de travail : un prototype identifié, deux concepts et cinq titres à confirmer. Elles ne sont ni des jeux certifiés ni un import des projets privés Engine. Aucune fusion automatique des données vers le catalogue public.

### Déploiement distinct, à effectuer après validation
Le compte D1 a atteint son quota : cette version utilise une Durable Object SQLite par espace de conception interne. Dans le compte Cloudflare, créer un Worker neuf nommé `warlike-game-design` via l'API Workers (ou l'outil Cloudflare cf). Point d'entrée `design/worker.mjs`, modules `domain.mjs` et `ui.mjs` dans le même répertoire virtuel. Utiliser une date de compatibilité moderne (2026-12-11 ou date de déploiement valide). Liaison Durable Object `DESIGN_DB` vers classe `DesignCatalog` du même Worker, migration initiale `new_tag: v1`, `new_sqlite_classes: ["DesignCatalog"]`. Ne pas réappliquer la migration initiale lors des mises à jour. Le secret `DESIGN_PASSWORD` doit être généré aléatoirement (32 à 128 caractères ASCII alphanumériques, tiret ou underscore) et défini dans Cloudflare, jamais commité. Authentification HTTP Basic utilisateur `admin` par HTTPS ; si le secret est absent ou invalide, tout est bloqué (503). Ne publier le domaine workers.dev qu'après configuration. Cette authentification mono-administrateur est provisoire ; prévoir intégration SSO WarLike et rotation du secret. Pas d'Access requis ni de modification des bases existantes. Contrôles d'origine sur les écritures, pas de CORS, révisions pour prévenir l'écrasement concurrent, aucun cache privé. Sauvegarder régulièrement via export JSON ; restauration à implémenter.

### Suite
GD.02 : import contrôlé des métadonnées Engine, SSO et rôles, historique et restauration. GD.03 : bibliothèque de mécaniques et références d'assets. WG.04 : publication explicite d'une fiche publique approuvée. WG.05 : distribution réelle des builds. Aucun service de paiement ni publication automatique pour l'instant.

Tests Node : validation des fiches, inventaire et non-inclusion des données privées dans le build. Le déploiement et les tests d'intégration sur un véritable Durable Object restent à effectuer.
