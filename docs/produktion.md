---
title: Kassenbuch – Umzug auf den Produktivserver
tags:
  - kassenbuch
  - docker
  - server
  - produktion
aliases:
  - Kassenbuch Produktion
---

# Kassenbuch – Umzug auf den Produktivserver

> [!info] Was sich gegenüber dem Testbetrieb ändert
> - **HTTPS** über Caddy, mit automatischem Zertifikat von Let's Encrypt. Die App selbst ist von außen nicht erreichbar.
> - **Feste Version** des Images (z. B. `1.0.0`) statt des Branch-Standes. Updates kommen nur, wenn du sie einträgst.
> - **Tägliche Sicherung** mit Aufbewahrungsfrist, möglichst zusätzlich auf einen anderen Rechner.
>
> Alle Dateien liegen im Repo unter `deploy/produktion/`.

| Datei | Zweck |
|---|---|
| `compose.yaml` | Kassenbuch + Caddy |
| `Caddyfile` | HTTPS und Weiterleitung an das Kassenbuch |
| `compose.proxy.yaml` | Variante ohne eigenes Caddy, für einen vorhandenen Reverse-Proxy |
| `.env.beispiel` | Vorlage für Domain und Version, wird zu `.env` |
| `sicherung.sh` | Sicherung im laufenden Betrieb |

---

## Checkliste

- [ ] Version festgelegt (Git-Tag, z. B. `v1.0.0`)
- [ ] Server aufgesetzt, Firewall: nur 22, 80, 443
- [ ] DNS-Eintrag zeigt auf den Server
- [ ] Docker installiert, an `ghcr.io` angemeldet
- [ ] `.env` angelegt
- [ ] Daten vom alten Server übertragen (**vor** dem ersten Start)
- [ ] Gestartet, Anmeldung über `https://` geprüft
- [ ] Tägliche Sicherung eingerichtet, Wiederherstellung einmal ausprobiert
- [ ] Alter Server abgeschaltet

---

## 1. Version festlegen

Für den Produktivbetrieb sollte ein fester Stand laufen, nicht der letzte Push eines Branches.

1. Branch `claude/quirky-mayer-kw752b` per Pull Request nach `main` mergen.
2. Version taggen:
   ```bash
   gh release create v1.0.0 --repo justweitl/kassenbuch --target main --title "v1.0.0" --generate-notes
   ```
3. Unter *Actions* im Repo abwarten, bis der Build grün ist. Danach gibt es das Image `ghcr.io/justweitl/kassenbuch:1.0.0`.

> [!tip] Spätere Versionen
> Jede neue Version bekommt ein neues Tag (`v1.0.1`, `v1.1.0`, …). Der Server bekommt sie erst, wenn du die Version in `.env` änderst.

---

## 2. Server vorbereiten

Beliebiger Linux-Server mit Docker, z. B. Hetzner Cloud **CX22** (2 vCPU, 4 GB RAM) oder **CAX11** (ARM). Das Image läuft auf beiden.

Pakete aktuell halten und Sicherheitsupdates automatisch einspielen (Debian/Ubuntu):

```bash
apt update && apt upgrade -y && apt install -y unattended-upgrades ufw
```

Firewall: nur SSH, HTTP und HTTPS:

```bash
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp && ufw enable
```

> [!warning] Docker und ufw
> Docker umgeht ufw bei veröffentlichten Ports. In unserer `compose.yaml` sind ohnehin nur 80 und 443 veröffentlicht.
> Bei Hetzner zusätzlich die **Cloud Firewall** im Hetzner-Portal mit denselben Regeln anlegen.

Docker installieren:

```bash
curl -fsSL https://get.docker.com | sh
```

---

## 3. Domain einrichten

Beim DNS-Anbieter einen Eintrag für die gewünschte Adresse anlegen, z. B. `kassenbuch.deine-domain.de`:

| Typ | Name | Wert |
|---|---|---|
| A | kassenbuch | IPv4 des Servers |
| AAAA | kassenbuch | IPv6 des Servers (falls vorhanden) |

Prüfen, ob der Eintrag schon greift:

```bash
dig +short kassenbuch.deine-domain.de
```

---

## 4. Dateien holen und konfigurieren

```bash
gh auth login
```

```bash
gh auth refresh -s read:packages && gh auth token | docker login ghcr.io -u justweitl --password-stdin
```

```bash
gh repo clone justweitl/kassenbuch /opt/kassenbuch
```

```bash
cd /opt/kassenbuch/deploy/produktion && cp .env.beispiel .env
```

In `.env` Domain und Version eintragen:

```bash
nano .env
```

```
KASSENBUCH_DOMAIN=kassenbuch.deine-domain.de
KASSENBUCH_TAG=1.0.0
```

---

## 5. Daten vom alten Server übertragen

> [!danger] Vor dem ersten Start erledigen
> Startet das Kassenbuch mit leerer Datenbank, darf der **erste Besucher** das Admin-Konto anlegen.
> Deshalb die Daten übertragen, **bevor** der Dienst öffentlich erreichbar ist.

Auf dem **alten** Server den Dienst stoppen, damit nichts mehr geschrieben wird:

```bash
cd /opt/docker/services/kassenbuch && docker compose down
```

Den **ganzen** Ordner `daten/` kopieren, nicht nur die `.sqlite`-Datei. Daneben liegende `-wal`-Dateien können noch Daten enthalten.

```bash
rsync -av daten/ root@<neuer-server>:/opt/kassenbuch/deploy/produktion/daten/
```

Auf dem **neuen** Server die Rechte setzen:

```bash
cd /opt/kassenbuch/deploy/produktion && mkdir -p daten && chown -R 1000:1000 daten
```

> [!note] Ganz neu ohne Altdaten?
> Dann direkt nach dem Start (Schritt 6) sofort `https://kassenbuch.deine-domain.de` öffnen und das Admin-Konto anlegen.

---

## 6. Starten

```bash
docker compose pull && docker compose up -d
```

Logs beobachten, bis Caddy das Zertifikat geholt hat (dauert meist unter einer Minute):

```bash
docker compose logs -f
```

Dann `https://kassenbuch.deine-domain.de` öffnen und anmelden. Alle Kassenbücher, Rechnungen und Benutzer sind wie vorher da.

---

## 7. Sicherung einrichten

### Täglich auf dem Server

```bash
crontab -e
```

Folgende Zeile ergänzen (jeden Tag um 3:15 Uhr, 30 Tage Aufbewahrung):

```
15 3 * * * /opt/kassenbuch/deploy/produktion/sicherung.sh >> /var/log/kassenbuch-sicherung.log 2>&1
```

Einmal von Hand testen:

```bash
/opt/kassenbuch/deploy/produktion/sicherung.sh
```

Die Sicherungen liegen in `deploy/produktion/sicherungen/` als `kassenbuch_JJJJ-MM-TT_HHMM.sqlite.gz`.

### Zusätzlich außer Haus

> [!important] Eine Sicherung auf demselben Server schützt nicht vor dessen Ausfall
> Geschäftliche Kassenbücher und Rechnungen müssen **10 Jahre** aufbewahrt werden.

Beispiel mit einer **Hetzner Storage Box** (per SSH-Schlüssel angebunden), täglich nach der Sicherung:

```
45 3 * * * rsync -a /opt/kassenbuch/deploy/produktion/sicherungen/ -e "ssh -p 23" u123456@u123456.your-storagebox.de:kassenbuch/
```

### Wiederherstellen

```bash
cd /opt/kassenbuch/deploy/produktion && docker compose down
```

```bash
mkdir -p daten-alt && mv daten/* daten-alt/
```

```bash
gunzip -c sicherungen/kassenbuch_2026-11-20_0315.sqlite.gz > daten/kassenbuch.sqlite && chown -R 1000:1000 daten
```

```bash
docker compose up -d
```

> [!tip] Einmal üben
> Die Wiederherstellung am besten einmal auf einem Testrechner ausprobieren. Eine Sicherung ist erst dann etwas wert.

---

## 8. Updates einspielen

1. Neue Version taggen (siehe Schritt 1) und Build abwarten.
2. Vorher sichern:
   ```bash
   /opt/kassenbuch/deploy/produktion/sicherung.sh
   ```
3. In `.env` die Version erhöhen, z. B. `KASSENBUCH_TAG=1.1.0`, dann:
   ```bash
   docker compose pull && docker compose up -d
   ```

Datenbank-Änderungen laufen beim Start automatisch.

> [!warning] Zurück auf eine ältere Version
> Hat die neue Version die Datenbank erweitert, kann eine ältere Version diese nicht mehr unbedingt lesen.
> In dem Fall: alte Version in `.env` eintragen **und** die Sicherung von vor dem Update wiederherstellen.

---

## Variante: Es läuft schon ein Reverse-Proxy

Läuft auf dem Server bereits ein Caddy (oder Traefik, Nginx …), belegt dieser die Ports 80/443.
Dann kein eigenes Caddy starten, sondern das vorhandene mitbenutzen.

1. Docker-Netz des vorhandenen Proxys herausfinden:
   ```bash
   docker inspect <proxy-container> --format '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}'
   ```
2. In der `.env` des Kassenbuchs ergänzen:
   ```
   COMPOSE_FILE=compose.proxy.yaml
   PROXY_NETZ=<netzname>
   ```
3. Neu starten:
   ```bash
   docker compose down && docker compose up -d
   ```
4. In der Caddyfile des vorhandenen Proxys einen Block ergänzen (Containername = `<projektordner>-kassenbuch-1`):
   ```
   kb-aw.example.de {
   	reverse_proxy kassenbuch-mama-kassenbuch-1:3000
   }
   ```
5. Caddy neu laden:
   ```bash
   docker exec <proxy-container> caddy reload --config /etc/caddy/Caddyfile
   ```

## Fehlersuche

| Problem | Lösung |
|---|---|
| Caddy meldet Fehler beim Zertifikat | DNS-Eintrag prüfen (`dig`), Ports 80/443 in Firewall und Hetzner Cloud Firewall offen? |
| `KASSENBUCH_TAG in .env setzen` | `.env` fehlt oder ist unvollständig (Schritt 4) |
| `manifest unknown` | Version gibt es nicht: Tag geschrieben und Build unter *Actions* grün? |
| Anmeldung klappt, aber man fliegt sofort wieder raus | Seite über `http://` statt `https://` geöffnet. Mit `KASSENBUCH_HTTPS=1` gibt es Cookies nur über HTTPS |
| Leeres Kassenbuch nach Umzug | Ordner `daten/` unvollständig kopiert oder falsche Rechte, siehe Schritt 5 |
