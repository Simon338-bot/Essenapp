# Fundus „Theater Dideldum“

Galerie für alle: **https://simon338-bot.github.io/Essenapp/fundus/**
QR-Plakat zum Ausdrucken: **https://simon338-bot.github.io/Essenapp/fundus/plakat.html**

## So funktioniert's

- Am Eingang hängt das QR-Plakat. Wer es scannt, landet in der Galerie und kann nur **ansehen**.
- Kategorien → Unterkategorien → Teile (z. B. *Kostüme › Herren › Pullunder & Westen*), oben gibt es eine Suche.
- Ein Teil antippen: Fotos, Tabelle mit Größe, Farbe, Material, Merkmale, Waschen & Pflege, Getragen in,
  Standort, Zustand, Inventar-Nr., Notizen und eigenen Feldern.
- **„A5-Blatt herunterladen“** erzeugt ein PDF mit Logo, Foto, allen Angaben und einem QR-Code zum Teil.
- Ganz unten **„🔒 Bearbeiten“** → Code eingeben. Dann kann man:
  - Teile hinzufügen (Fotos direkt mit der Handykamera, bis zu 4 pro Teil), ändern, kopieren, löschen,
  - „Speichern & nächstes“ für schnelles Eintragen vieler Teile,
  - Kategorien anlegen, umbenennen, verschieben, löschen (nur leere) und unter „Kategorien ordnen“ sortieren,
  - ein Teil als Titelbild einer Kategorie festlegen.
- Beim allerersten Anmelden werden Startkategorien angelegt (Damen, Herren, Kinder, Non-binär, Allgemein & Unisex, Kostümteile, Perücken, Hüte, Schuhe,
  Accessoires – jeweils mit Unterkategorien). Alles lässt sich danach ändern.

## Speicher und Schutz

- Die Daten liegen in derselben Firebase-Datenbank wie die Probenplanung, im Bereich `fundus`.
- Lesen darf jeder. Schreiben geht nur mit dem Code: Die App schickt bei jedem Speichern einen aus dem Code
  berechneten Schlüssel mit, und die **Datenbank-Regeln** lassen nur Schreibvorgänge mit genau diesem Schlüssel zu.
- Der Code und der Schlüssel stehen **nicht** in diesem Repository (es ist öffentlich). Die fertigen Regeln
  mit dem Schlüssel hat Claude im Chat geschickt.

### Regeln eintragen (einmalig)

Firebase-Konsole → Projekt `probenplan-arche` → **Realtime Database** → Reiter **„Regeln“** → alles ersetzen
durch die Regeln aus dem Chat → **„Veröffentlichen“**. Aufbau:

```json
{
  "rules": {
    "p": { "$gruppe": { ".read": true, ".write": true } },
    "fundus": {
      "pub": {
        ".read": true,
        ".write": "newData.parent().child('wk/k').val() === 'SCHLÜSSEL' && newData.parent().child('wk/t').val() === now"
      },
      "wk": { ".write": "newData.child('k').val() === 'SCHLÜSSEL'" }
    }
  }
}
```

### Code ändern

Neuen Schlüssel berechnen (Code in Großbuchstaben, ohne Leerzeichen) und in den Regeln an beiden Stellen ersetzen:

```sh
node -e 'console.log(require("crypto").createHash("sha256").update("fundus-edit:NEUERCODE").digest("hex"))'
```

Alle, die angemeldet waren, müssen sich danach mit dem neuen Code neu anmelden.

## Gut zu wissen

- Fotos werden beim Hochladen verkleinert (ca. 150 KB pro Foto). Der kostenlose Firebase-Tarif (1 GB) reicht
  für mehrere tausend Teile.
- Vorschaubilder werden auf jedem Gerät zwischengespeichert, damit die Galerie schnell lädt.
- Mitgelieferte Bibliotheken in `vendor/`: [jsPDF](https://github.com/parallax/jsPDF) (MIT),
  [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT).
