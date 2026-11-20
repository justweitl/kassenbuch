#!/usr/bin/env bash
# Sichert die Kassenbuch-Datenbank im laufenden Betrieb (konsistente SQLite-Kopie).
#
#   ./sicherung.sh                      # Sicherung nach ./sicherungen
#   ZIEL=/mnt/backup ./sicherung.sh     # anderes Ziel
#   TAGE=90 ./sicherung.sh              # Sicherungen 90 statt 30 Tage aufbewahren
#
# Täglich per cron (als root):
#   15 3 * * * /opt/kassenbuch/deploy/produktion/sicherung.sh >> /var/log/kassenbuch-sicherung.log 2>&1
set -euo pipefail
cd "$(dirname "$0")"

ZIEL="${ZIEL:-./sicherungen}"
TAGE="${TAGE:-30}"
STEMPEL="$(date +%F_%H%M)"
TEMP="sicherung-in-arbeit.sqlite"

mkdir -p "$ZIEL"
rm -f "daten/$TEMP"

docker compose exec -T kassenbuch node -e "
  require('better-sqlite3')('/daten/kassenbuch.sqlite')
    .backup('/daten/$TEMP')
    .then(() => process.exit(0), (e) => { console.error(e); process.exit(1) })
"

DATEI="$ZIEL/kassenbuch_$STEMPEL.sqlite"
mv "daten/$TEMP" "$DATEI"
gzip -9 "$DATEI"
find "$ZIEL" -name 'kassenbuch_*.sqlite.gz' -mtime +"$TAGE" -delete

echo "$(date '+%F %T') Sicherung erstellt: $DATEI.gz ($(du -h "$DATEI.gz" | cut -f1))"
