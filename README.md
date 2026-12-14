# Photos de groupe

Nommer les personnes d'une photo de groupe (mariage, classe, réunion de famille, jusqu'à 200 personnes environ), sans
rien installer. Les cadres des visages, les noms, les numéros, le titre, la date et le lieu sont **enregistrés dans la
photo elle-même** : ils la suivent partout, et digiKam ou tout logiciel qui lit les zones de visage au format MWG les retrouve.

## Utiliser l'outil

1. Téléchargez le fichier [`dist/photos-de-groupe.html`](dist/photos-de-groupe.html) : sur GitHub, ouvrez-le puis cliquez sur le bouton « Download raw file ».
2. Ouvrez-le d'un double-clic : il s'ouvre dans votre navigateur, sans connexion.
3. Choisissez une photo (JPEG ou PNG), ou déposez-la sur la page.

La photo reste sur votre appareil : rien n'est envoyé nulle part.

Une version en ligne, réservée aux membres admis, est servie par faceDetector : la même, sauf « Détecter les visages »,
fait par le serveur, qui reçoit la photo pour la détection et ne la garde pas. Elle fabrique aussi des liens de
consultation : à partir d'un partage Immich, un lien pour montrer les photos de groupe et leurs noms à quelqu'un, sans
compte et sans qu'il puisse rien modifier (docs/CONCEPTION.md, « Consultation par un lien »).

Dans Chrome et Edge, « Enregistrer » écrit directement dans la photo ouverte ; dans les autres navigateurs, « Enregistrer
une copie » télécharge la photo complétée.

## Ce que fait l'outil

* **Poser les visages** : un clic sur un visage pose un cadre ajusté au visage reconnu ; « Détecter les visages » les
  cherche tous (n'ajoute que ceux qui manquent) ; Maj + glisser trace un cadre à la main.
* **Nommer** : Entrée valide et passe au visage suivant sans nom ; les noms déjà saisis sont proposés.
* **Numéroter** : rang par rang, de haut en bas et de gauche à droite, avec un aperçu des rangs à corriger avant d'appliquer.
* **Exporter** : la photo numérotée, ou la photo légendée (titre, lieu, date, puis les noms rang par rang).
* **Sur téléphone** : consulter (toucher un visage pour voir son nom) et corriger ponctuellement ; appui long pour ajouter un visage.

## Développement

Tout se fait dans Docker (Node et exiftool) :

```sh
bin/npm install
bin/npm test              # tests, chaque photo écrite étant relue par exiftool
bin/npm run dev           # http://localhost:5174
bin/npm run build         # contrôle des types, puis dist/photos-de-groupe.html, à commiter avec toute modification livrée
```

La conception (fonctionnement, données écrites dans la photo, calcul des rangs, technique) est décrite dans
[`docs/CONCEPTION.md`](docs/CONCEPTION.md).

La reconnaissance des visages utilise le modèle BlazeFace de Google (licence Apache 2.0), inclus dans l'outil :
voir [`src/detection/blazeface/README.md`](src/detection/blazeface/README.md).
