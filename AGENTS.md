# Règles du dépôt — WarLike Gaming

## Ce dépôt

Deux espaces distincts. **Gaming Public** : un site statique, catalogue et fiches générés depuis `data/games.json` par `npm run build` (sortie `dist/`). **Game Design privé** : `design/`, un Worker indépendant qui héberge les fiches de conception, accessible uniquement à travers WarLike Server.

## Avant de proposer un changement

```sh
npm test
npm run build
```

## Interdit ici

- Copier quoi que ce soit de `design/` dans `dist/`, ou faire apparaître une donnée de conception dans le site public : les tests d'isolation ne se contournent pas.
- Annoncer un téléchargement, un achat, un lancement ou une date tant qu'une vraie version n'existe pas (WL-HONEST-001). Publier une fiche publique sans approbation explicite.
- Donner à Game Design sa propre authentification, un mot de passe ou un accès direct : le Server valide la session et le rôle à chaque requête et ne transmet ni cookie ni en-tête `Authorization`.
- Committer une fiche de conception réelle, une valeur des liaisons `DESIGN_SEED_*` ou un secret.
- Présenter le Worker comme déployé ou testé sur un vrai Durable Object tant que ce n'est pas fait.
- Affaiblir `public/_headers`, écrire un script dans une page, un `onclick="…"` (WL-WEB-004).

## Autorisations

- Travail sur branche dédiée ; cinq pull requests ouvertes au plus (WL-PR-005).
- Ouvrir une PR, fusionner, modifier `main`, déployer un Worker ou toucher à Cloudflare : autorisation explicite du propriétaire (WL-PR-006).

## Règles communes

Ce dépôt suit la bible de production WarLike (dépôt `WarLike-Bible-`). Quand les capacités changent, le README et la version changent dans la même PR (WL-WORK-004).
