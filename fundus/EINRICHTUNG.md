# Fundus „Theater Dideldum“

Galerie für alle: **https://simon338-bot.github.io/Essenapp/fundus/**
QR-Plakat zum Ausdrucken: **https://simon338-bot.github.io/Essenapp/fundus/plakat.html**

## So funktioniert's

- Am Eingang hängt das QR-Plakat. Wer es scannt, landet in der Galerie und kann nur **ansehen**.
- Teile werden in jeder Kategorie **nach Farbe sortiert** (schwarz, grau, braun, rot, orange, gelb, grün, türkis,
  blau, lila, pink/rosa, beige, weiß, dann bunt/gemustert). Die Farbe wird aus dem Namen gelesen („Pullunder
  dunkelblau“), sonst aus dem Feld „Farbe“. Über die **Regenbogen-Leiste** oben wischt man direkt zu einer Farbe.
- Kategorien → Unterkategorien → Teile (z. B. *Kostüme › Herren › Pullunder & Westen*), oben gibt es eine Suche.
- Ein Teil antippen: Fotos, Tabelle mit Größe, Farbe, Material, Merkmale, Waschen & Pflege, Getragen in,
  Standort, Zustand, Inventar-Nr., Notizen und eigenen Feldern.
- **„A5-Blatt herunterladen“** erzeugt ein PDF mit Logo, Inventar-Nr., Foto, allen Feldern (leere Felder mit
  Leerzeile zum Ausfüllen von Hand) und einem QR-Code zum Teil.
- Die **Inventar-Nr.** wird beim Anlegen automatisch fortlaufend vergeben: 01, 02, 03 … (änderbar).
- Ganz unten **„🔒 Bearbeiten“** → Code eingeben. Dann kann man:
  - in jeder Kategorie unten rechts **„📷 Neues Teil“** antippen → Foto machen → Name eintragen → speichern
    (bis zu 4 Fotos pro Teil; „Speichern & nächstes“ für schnelles Eintragen vieler Teile),
  - an jeder Kachel über **⋯** bearbeiten: Teile ändern, kopieren, verschieben, löschen, als Titelbild setzen;
    Kategorien umbenennen, **Emoji wählen**, nach vorne/hinten, verschieben, löschen,
  - mit der Kachel **„＋ Kategorie“** neue Kategorien und Unterkategorien anlegen.
  - Beim Löschen einer Kategorie werden Unterkategorien mitgelöscht, enthaltene Teile wandern eine Ebene höher.
  - Gespeichert wird sofort im Hintergrund; oben am Knopf „Bearbeiten an“ steht dabei „speichert …“.
- **Status:** Jedes Teil ist „im Fundus“ (grün) oder „vergeben“ (rot), sichtbar als Plakette auf dem Foto.
  Umschalten über ⋯ am Teil, den Knopf auf der Detailseite oder im Formular; optional mit Produktion.
- **Eigene Titelbilder:** ⋯ an einer Kategorie → „Eigenes Titelbild hochladen“ (geht auch für leere Kategorien).
- **Bestellungen:** Im Bearbeitungsmodus zeigt die Startseite oben „neue Bestellungen“ und „Teile vergeben“.
  Bestellungen laufen in drei Schritten: **Neu** → „📤 Ausgeben“ (alle Teile werden „vergeben“ für die Produktion)
  → **Ausgegeben** (jedes Teil einzeln „↩️ Zurück“ oder „Alles zurück in den Fundus“) → **Erledigt**.
  Unter **„📤 Vergeben“** stehen alle vergebenen Teile nach Produktion, mit „Alle zurück“ pro Produktion und
  **Schnell zurückbuchen**: Inventar-Nr. eintippen, Enter, fertig.
- **Warenkorb:** Besucher tippen bei Teilen auf 🛒, oben rechts erscheint der Warenkorb. Dort Name, Produktion
  usw. eintragen und „Anfrage senden“. Das Fundus-Team sieht die Anfragen im Bearbeitungsmodus über
  „Bearbeiten an“ → „🛒 Anfragen“ (mit Fotos, Nr., Standort), kann sie drucken, alle Teile auf „vergeben“ setzen,
  erledigen oder löschen. Anfragen werden verschlüsselt gespeichert; lesen kann sie nur, wer den Code kennt.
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
      "wk": { ".write": "newData.child('k').val() === 'SCHLÜSSEL'" },
      "anfragen": {
        ".read": true,
        "$id": { ".write": "(!data.exists() && newData.child('ct').isString() && newData.child('ct').val().length < 30000) || (newData.parent().parent().child('wk/k').val() === 'SCHLÜSSEL' && newData.parent().parent().child('wk/t').val() === now)" }
      }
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

Außerdem müssen die Schlüssel für die Anfragen (`ANFRAGE_PUB` / `ANFRAGE_PRIV` in `config.js`) neu erzeugt
werden: Der private Schlüssel ist mit `fundus-anfragen:NEUERCODE` verschlüsselt (PBKDF2-SHA-256, 250 000
Runden, AES-GCM). Am einfachsten Claude darum bitten. Alte Anfragen sind danach nicht mehr lesbar.

## Gut zu wissen

- Fotos werden beim Hochladen verkleinert (ca. 150 KB pro Foto). Der kostenlose Firebase-Tarif (1 GB) reicht
  für mehrere tausend Teile.
- Vorschaubilder werden auf jedem Gerät zwischengespeichert, damit die Galerie schnell lädt.
- Mitgelieferte Bibliotheken in `vendor/`: [jsPDF](https://github.com/parallax/jsPDF) (MIT),
  [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT).
