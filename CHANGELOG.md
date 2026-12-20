# Historique

## 0.11.0 - RETRO.04b

- Mega Drive : SRAM « RA » (64 Kio max., octets pairs/impairs) sauvegardée sur l'appareil, restaurée avant démarrage ; EEPROM série refusée explicitement.
- Persistance commune GB/MD (`save-store.mjs`) : clé SHA-256, verrou par ROM, conflit détecté, export/import `.wlmd.json`.
- PAL/NTSC : en-tête, indice du nom de fichier parmi les régions déclarées, choix manuel ; page et Worker alignés.
- Manettes 3 ou 6 boutons par port, deux manettes physiques par l'API Gamepad, protocole six boutons certifié.
- Compatibilité : .smd entrelacé, jusqu'à 8 Mio (SSF2), en-tête « SEGA … », somme/plage/périphériques en avertissements ; 32X et Mega-CD refusés.
- 96 tests Node ; Chromium 158 : 12 scénarios dont SRAM après rechargement, manette simulée, PAL/NTSC, CSP et réseau.

## 0.10.1 - RETRO.03c

- SNES : en-tête copieur de 512 octets accepté et retiré avant le moteur.
- SNES : tailles non puissances de deux (multiples de 32 Kio) avec somme de contrôle sur la ROM répétée comme sur le bus.
- Somme de contrôle fausse en avertissement ; messages précis pour PAL, coprocesseurs, ExHiROM et ROM incomplète.
- Tests : ROM originale avec en-tête copieur et ROM de 96 Kio exécutées par le moteur.

## 0.10.0 - RETRO.SAVE.01

- SRAM et RTC persistantes pour les cartouches Game Boy avec pile ; clés par SHA-256, aucune ROM stockée.
- Checkpoints périodiques et manuels, restauration avant exécution, export/import JSON versionné avec confirmation.
- Verrou exclusif par ROM entre onglets, conflit/quota signalés ; lecture seule et export si stockage indisponible.
- RTC hors session, conservation du halt/carry ; pas de snapshot complet ni de synchronisation distante.
- 85 tests Node réussis ; Chromium : 7 sessions de régression et sauvegarde/restauration après rechargement, isolation multi-onglet, téléchargement et import réels ; zéro violation CSP, erreur JavaScript ou requête externe.

## 0.9.0 - RETRO.04a

- mdcore MIT traduit en JavaScript par Binaryen 132, sans runtime WASM, BIOS ou changements CSP.
- Mega Drive / Genesis PAL/NTSC : .md/.gen/.bin, ROM seule 32 Kio–4 Mio, vidéo, audio et clavier.
- Transport Worker à cadence et fréquence audio déterminées par région ; 180 images identiques au binaire amont.
- 80 tests Node et test de fumée Chromium réussi (sept sessions, clavier, mobile, CSP et réseau).
- SRAM/EEPROM, SMD, CD, 32X et compatibilité commerciale non certifiés ; Z80/YM2612 à couvrir plus profondément.

## 0.8.1 - Correctif GB RTC

- MBC3+RTC types 0F et 10 : registres, verrou, latch, halt, compteur jour et carry, horloge de session.
- Cartouches SGB Enhanced acceptées en mode GB/CGB standard ; fonctions SGB non émulées.
- Diagnostics affichant les codes réels du type, de la taille ROM et RAM.
- SRAM et RTC restent volatiles ; pas de sauvegarde persistante.

## 0.8.0 - RETRO.03b

- SPC700/DSP SnesJs et chargeur WarLike original par protocole de ports, sans IPL ni APU amont embarquant du firmware.
- PCM stéréo 32 040 Hz et lecture bornée, pause silencieuse et arrêt avec nettoyage.
- LoROM/HiROM lente/rapide NTSC, SRAM simple volatile de 2 à 32 Kio, masque de banque HiROM et miroirs corrigés.
- ROM originale 65C816 + programme SPC et BRR synthétique : PCM réel, tests chargeur et Worker.
- Écho DSP, jeux commerciaux, sauvegardes persistantes, Chromium et audio physique non certifiés.

## 0.7.0 - RETRO.03a

- SnesJs MIT auto-hébergé et adapté à un module Worker, sans APU/SPC/DSP ni firmware IPL.
- SNES expérimentale : LoROM lente NTSC ROM seule, contrôle des sommes, vidéo et clavier 12 boutons.
- Accès APU refusé explicitement ; test original 65C816, banque ROM, cycle de vie et isolation.
- HiROM, SRAM, PAL, son, jeux commerciaux et navigateur non certifiés.

## 0.6.0 - RETRO.02d

- APU GB/GBC stéréo et file Web Audio bornée au taux natif (44 151 Hz), sans pont audio hérité.
- MBC2, MBC3 sans RTC et MBC5 sans rumble ; cartouches jusqu’à 8 Mio et RAM réellement bornée.
- Tests de PCM réel, banques ROM/RAM et régression NES ; test de fumée navigateur reproductible, non exécuté faute de Chromium.
- Jeux commerciaux, lecture audio physique, sauvegardes, RTC et autres variantes non certifiés.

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
