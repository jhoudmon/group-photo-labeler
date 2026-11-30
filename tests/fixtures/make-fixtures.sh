#!/bin/bash
# Photos d'essai synthétiques (aucune photo réelle dans le dépôt), refaites par ce script
# Nécessite ImageMagick (convert) et exiftool sur le poste
set -e
cd "$(dirname "$0")"
X="exiftool -q -overwrite_original"

convert -size 64x48 gradient:red-blue -quality 90 plain.jpg
$X -EXIF:DateTimeOriginal='1987:06:12 14:30:00' -EXIF:Orientation#=1 plain.jpg

convert -size 64x48 gradient:green-yellow plain.png

cp plain.jpg mwg.jpg
$X -XMP-dc:Title='Ancien titre' -XMP-dc:Subject=mariage -XMP-dc:Subject=famille \
   -XMP-iptcCore:Location='Mairie' -XMP-photoshop:City='Lyon' -XMP-photoshop:Country='France' \
   -XMP-photoshop:DateCreated='1987-06' \
   '-XMP-mwg-rs:RegionInfo={AppliedToDimensions={W=64,H=48,Unit=pixel},RegionList=[{Area={X=0.25,Y=0.4,W=0.1,H=0.15,Unit=normalized},Name=Jean Martin,Type=Face,Description=Témoin},{Area={X=0.6,Y=0.5,W=0.12,H=0.16,Unit=normalized},Type=Face},{Area={X=0.8,Y=0.8,W=0.2,H=0.2,Unit=normalized},Name=Rex,Type=Pet}]}' \
   mwg.jpg

cp plain.jpg ms.jpg
$X '-XMP-MP:RegionInfoMP={Regions=[{PersonDisplayName=Marie Dupont,Rectangle=0.1|, 0.2|, 0.15|, 0.2},{PersonDisplayName=Paul Dupont,Rectangle=0.5|, 0.25|, 0.1|, 0.2}]}' ms.jpg

cp plain.png mwg.png
$X -XMP-dc:Title='Titre PNG' \
   '-XMP-mwg-rs:RegionInfo={AppliedToDimensions={W=64,H=48,Unit=pixel},RegionList=[{Area={X=0.5,Y=0.5,W=0.2,H=0.2,Unit=normalized},Name=Claire Petit,Type=Face}]}' \
   mwg.png

cp plain.jpg rotated.jpg
$X -EXIF:Orientation#=6 rotated.jpg
