---
title: Kassenbuch – Server einrichten
tags:
  - kassenbuch
  - docker
  - server
aliases:
  - Kassenbuch Installation
---

# Kassenbuch – Server einrichten

> [!info] Worum es geht
> Das Kassenbuch läuft als Docker-Container. Das Image baut **GitHub Actions** fertig für Intel/AMD **und** ARM
> und legt es unter `ghcr.io/justweitl/kassenbuch` ab. Auf dem Server wird **nichts gebaut**, nur heruntergeladen.
> Deshalb läuft es auch auf VMs ohne AVX-fähige CPU, z. B. mit dem Proxmox-Standard-CPU-Typ.

| Was | Wert |
|---|---|
| Repository | `justweitl/kassenbuch` (privat) |
| Image | `ghcr.io/justweitl/kassenbuch` |
| Installationsordner | `/opt/docker/services/kassenbuch` |
| Port | `4000` → `http://<server-ip>:4000` |
| Datenbank | `daten/kassenbuch.sqlite` im Installationsordner |

---

## 1. Voraussetzungen

### Docker installieren

```bash
curl -fsSL https://get.docker.com | sudo sh
```

Prüfen:

```bash
docker compose version
```

### GitHub CLI anmelden

```bash
gh auth login
```

Leserecht für Images (Packages) ergänzen:

```bash
gh auth refresh -s read:packages
```

Docker an der GitHub-Registry anmelden:

```bash
gh auth token | docker login ghcr.io -u justweitl --password-stdin
```

> [!tip] Git ohne Passwortabfrage
> Damit spätere `git pull` ohne Rückfrage funktionieren:
> ```bash
> gh auth setup-git
> ```

---

## 2. Repository holen

```bash
gh repo clone justweitl/kassenbuch /opt/docker/services/kassenbuch
```

```bash
cd /opt/docker/services/kassenbuch
```

> [!warning] Solange der Code noch nicht in `main` ist
> Branch auschecken:
> ```bash
> git checkout claude/quirky-mayer-kw752b
> ```
> Image dieses Branches verwenden:
> ```bash
> echo "KASSENBUCH_TAG=claude-quirky-mayer-kw752b" > .env
> ```
> Sobald alles in `main` gemergt ist: `.env` löschen, dann gilt automatisch `latest`.

---

## 3. Datenordner anlegen

Der Container läuft als Benutzer mit UID 1000 und braucht Schreibrechte auf den Ordner:

```bash
mkdir -p daten && sudo chown 1000:1000 daten
```

---

## 4. Starten

```bash
docker compose pull
```

```bash
docker compose up -d
```

Im Browser `http://<server-ip>:4000` öffnen. Beim **ersten Aufruf** wird das erste Benutzerkonto angelegt. Es ist Admin und kann unter **Verwaltung** weitere Konten anlegen.

Logs ansehen:

```bash
docker compose logs -f
```

---

## 5. Aktualisieren

Nach jedem Push baut GitHub ein neues Image (Dauer etwa 5 Minuten, Status unter *Actions* im Repo). Dann:

```bash
docker compose pull && docker compose up -d
```

> [!note]
> Datenbank-Updates (Migrationen) laufen beim Start automatisch. Die Daten in `daten/` bleiben erhalten.
> **Nicht** `docker compose up --build` verwenden: Auf dem Server wird nicht gebaut.

Nur wenn sich `compose.yaml` selbst geändert hat, vorher:

```bash
git pull
```

---

## 6. Umzug auf einen anderen Server

Auf dem **alten** Server stoppen, damit die Datenbank nicht mitten im Schreiben kopiert wird:

```bash
docker compose down
```

Datenordner kopieren (Ziel anpassen):

```bash
rsync -a daten/ root@<neuer-server>:/opt/docker/services/kassenbuch/daten/
```

Auf dem **neuen** Server die Schritte 1–2 ausführen, dann:

```bash
sudo chown -R 1000:1000 daten && docker compose pull && docker compose up -d
```

---

## 7. Sicherung

> [!important] Aufbewahrungspflicht
> Geschäftliche Kassenbücher müssen **10 Jahre** aufbewahrt werden. Sichere regelmäßig den Ordner `daten/`.

Konsistente Kopie im laufenden Betrieb (ohne Stoppen):

```bash
docker compose exec kassenbuch node -e "require('better-sqlite3')('/daten/kassenbuch.sqlite').backup('/daten/sicherung.sqlite').then(()=>console.log('ok'))"
```

Die Datei `daten/sicherung.sqlite` dann wegkopieren (NAS, Backup-Server, …).

Zusätzlich lässt sich jedes Kassenbuch in der App unter **Verwaltung → Exportieren** sichern:
- **CSV** für Excel/Steuerberater
- **Vollständige Sicherung (JSON)** inkl. Protokoll

---

## 8. Über das Internet erreichbar machen (später, z. B. Hetzner)

> [!tip] Ausführliche Anleitung
> Fertige Dateien (Caddy, Sicherung) und alle Schritte: [[produktion|Kassenbuch – Umzug auf den Produktivserver]] bzw. `docs/produktion.md`.

1. Einen Reverse-Proxy mit HTTPS davorschalten, z. B. Caddy:
   ```
   kassenbuch.example.de {
       reverse_proxy localhost:4000
   }
   ```
2. In `compose.yaml` setzen: `KASSENBUCH_HTTPS: "1"`. Damit werden Anmelde-Cookies nur noch über HTTPS gesendet.
3. Port `4000` in der Firewall **nicht** nach außen öffnen, nur 80/443 für Caddy.

---

## Fehlersuche

| Problem | Lösung |
|---|---|
| `pull access denied` / `unauthorized` | Docker-Anmeldung an ghcr.io wiederholen (Schritt 1) |
| `manifest unknown` | Tag in `.env` prüfen; GitHub-Build abgeschlossen? (Repo → *Actions*) |
| Container startet neu, Fehler zu `/daten` | Rechte: `sudo chown -R 1000:1000 daten` |
| `Illegal instruction` beim Bauen | Nicht auf dem Server bauen, sondern `docker compose pull` verwenden |
| Passwort vergessen | Ein Admin setzt es unter **Verwaltung → Benutzer → Passwort zurücksetzen** zurück |
