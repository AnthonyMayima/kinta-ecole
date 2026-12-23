#!/usr/bin/env bash
# Fabrique « Installer-Kinta-Ecole-<version>.exe » (Linux ou WSL ; demande nsis, unzip, curl, npm et python3-pil).
#   bash installateur/construire.sh [dossier de sortie]
set -euo pipefail
NODE=v24.24.0
ICI=$(cd "$(dirname "$0")" && pwd); RACINE=$(dirname "$ICI")
SORTIE=$(mkdir -p "${1:-$ICI/sortie}" && cd "${1:-$ICI/sortie}" && pwd)
VERSION=$(node -p "require('$RACINE/kinta-backend/package.json').version")
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
CACHE=${KINTA_CACHE:-$HOME/.cache/kinta-installateur}; mkdir -p "$CACHE" "$T/contenu/app"

# Node.js officiel pour Windows, contrôlé avec l'empreinte publiée.
ZIP=node-$NODE-win-x64.zip
[ -f "$CACHE/$ZIP" ] || curl -fsSL -o "$CACHE/$ZIP" "https://nodejs.org/dist/$NODE/$ZIP"
curl -fsSL "https://nodejs.org/dist/$NODE/SHASUMS256.txt" | grep " $ZIP\$" | (cd "$CACHE" && sha256sum -c -)
unzip -p "$CACHE/$ZIP" "node-$NODE-win-x64/node.exe" > "$T/contenu/KintaEcole-serveur.exe"
unzip -p "$CACHE/$ZIP" "node-$NODE-win-x64/LICENSE" > "$T/contenu/LICENCE-Node.txt"

# Seulement les fichiers suivis par git : jamais une base, une sauvegarde ou une clé.
git -C "$RACINE" ls-files -z -- app.html app.webmanifest index.html manifest.webmanifest service-worker.js kintapic.png assets kinta-admin \
  kinta-backend/package.json kinta-backend/package-lock.json kinta-backend/src kinta-backend/outils kinta-backend/database \
  | (cd "$RACINE" && xargs -0 cp --parents -t "$T/contenu/app")
(cd "$T/contenu/app/kinta-backend" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund --silent && rm -rf node_modules/.bin)
# sql.js livre aussi des variantes de débogage et pour navigateur (18 Mo) : le serveur n'utilise que ces deux fichiers.
find "$T/contenu/app/kinta-backend/node_modules/sql.js/dist" -type f ! -name sql-wasm.js ! -name sql-wasm.wasm -delete
if find "$T/contenu" -name '*.db' -o -name 'cle-*.txt' | grep .; then echo 'Des données se sont glissées dans l'"'"'installateur' >&2; exit 1; fi
cp "$ICI/lanceur.js" "$T/contenu/"

# Icône, et image de gauche de l'assistant (164 × 314, aux couleurs de Kinta).
python3 - "$RACINE/assets/icons/app-512.png" "$T/kinta.ico" "$T/assistant.bmp" <<'PY'
import sys
from PIL import Image
logo = Image.open(sys.argv[1]).convert('RGBA')
logo.save(sys.argv[2], sizes=[(n, n) for n in (16, 24, 32, 48, 64, 128, 256)])
image, petit = Image.new('RGB', (164, 314), logo.convert('RGB').getpixel((256, 20))), logo.resize((112, 112), Image.LANCZOS)
image.paste(petit, (26, 90), petit)
image.save(sys.argv[3])
PY
makensis -V2 -INPUTCHARSET UTF8 -DVERSION="$VERSION" -DICONE="$T/kinta.ico" -DSORTIE="$T/contenu/Kinta Ecole.exe" "$ICI/lanceur.nsi"
makensis -V2 -INPUTCHARSET UTF8 -DVERSION="$VERSION" -DICONE="$T/kinta.ico" -DIMAGE="$T/assistant.bmp" -DCONTENU="$T/contenu" -DSORTIE="$SORTIE/Installer-Kinta-Ecole-$VERSION.exe" "$ICI/installateur.nsi"
ls -l "$SORTIE/Installer-Kinta-Ecole-$VERSION.exe"
