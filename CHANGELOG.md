# Historique

## 0.5.0 - RETRO.02c

- GameBoy-Online MIT auto-hébergé et adapté à un Worker local sans BIOS, données graphiques de démarrage, réseau ni audio-bridge hérité.
- Émulation GB et Color, ROM seule/MBC1, vidéo native et clavier, validation stricte et RAM volatile.
- Transport Worker mutualisé avec NES ; tests originaux des deux modes, commutation MBC1 et cycle de vie.
- Audio GB, autres cartouches, jeux commerciaux et navigateur à certifier.

## 0.4.0 - RETRO.02b

- Extension NES aux mappers 0, 1, 2, 3, 4 et 7 avec tests synthétiques de démarrage et commutation.
- APU JSNES stéréo 48 kHz et lecture Web Audio locale, file bornée, coupure et libération.
- Test PCM réel par ROM de tonalité originale, lecture simulée et comportement en pause.
- Tests navigateur/audio physique, jeux commerciaux et sauvegardes non certifiés ; Game Boy/Color dans un lot distinct.

## 0.3.0 - RETRO.02a

- JSNES 2.0.0 auto-hébergé, sources Apache-2.0 vérifiées et manifeste SHA-256.
- Émulation NES iNES NROM NTSC dans un Worker local, vidéo et clavier, pause et lecture image par image.
- Validation stricte des ROM, délai borné sur les commandes et arrêt sur erreur ; tests d’une ROM 6502 originale avec entrée clavier réelle.
- Audio, autres mappers, Game Boy/Color et certification navigateur restent à faire.

## 0.2.0 - RETRO.01

- Espace WarLike Retro Gaming local et registre d'adaptateurs.
- Diagnostic Canvas original avec pause, reprise, pas d'une image et arrêt.
- Préparation de fichiers locaux bornée ; aucune ROM distribuée ni aucun moteur de console installé.
- Tests du gestionnaire, des formats et du cycle de vie.
