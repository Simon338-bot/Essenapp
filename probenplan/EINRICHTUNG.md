# Probenplanung „An der Arche um 8“

Link für die Gruppe: **https://simon338-bot.github.io/Essenapp/probenplan/**
Bereich für die Spielleitung: **https://simon338-bot.github.io/Essenapp/probenplan/#leitung**
(oder unten auf der Anmeldeseite „Für die Spielleitung“ antippen)

- Mitspieler geben den **Gruppencode** ihres Plans und ihren **Namen** ein und tippen dann die Tage an.
- Wer mit demselben Namen wiederkommt (auch auf einem anderen Handy), sieht seine Einträge wieder.
- Die Spielleitung meldet sich mit der **Leitungs-PIN** an und kann dort:
  - neue Probenpläne mit eigenem Namen, eigenem Gruppencode und eigenen Monaten erstellen,
  - jeden Plan auswerten (Balkendiagramm, beste Tage, alle Tage, Tabelle, Personen),
  - Personen entfernen, Plan umbenennen, Monate ändern, Plan löschen,
  - die fertige Nachricht für die Gruppe kopieren.
- Der allererste Plan („An der Arche um 8“) wird beim ersten Anmelden übernommen, indem man ihn mit seinem
  bisherigen Gruppencode „erstellt“. Die Einträge bleiben erhalten.
- Gruppencodes und PIN stehen nicht im Klartext im Code. Die Liste der Pläne (mit Codes) liegt in der
  Datenbank unter einem Schlüssel, der nur aus der PIN berechnet werden kann.

## Einmalig: gemeinsamen Speicher anlegen (Firebase, kostenlos, ca. 5 Minuten)

Solange das fehlt, läuft die Seite im **Testmodus**: Einträge bleiben nur auf dem jeweiligen Gerät.

1. Am Computer **https://console.firebase.google.com** öffnen und mit dem Google-Konto anmelden.
2. **„Projekt erstellen“** (bzw. „Firebase-Projekt erstellen“) → Name z. B. `probenplan` → weiter.
   Google Analytics **ausschalten** → „Projekt erstellen“ → „Weiter“.
3. Links im Menü **„Entwickeln“ / „Build“ → „Realtime Database“** → **„Datenbank erstellen“**.
4. Standort: **Belgien (europe-west1)** → weiter → **„Im gesperrten Modus starten“** → „Aktivieren“.
5. Oben auf den Reiter **„Regeln“**, alles darin löschen und das hier einfügen, dann **„Veröffentlichen“**:

   ```json
   {
     "rules": {
       "p": {
         "$gruppe": {
           ".read": true,
           ".write": true
         }
       }
     }
   }
   ```

6. Zurück auf den Reiter **„Daten“**. Oben steht eine Adresse wie
   `https://probenplan-1a2b3-default-rtdb.europe-west1.firebasedatabase.app` – diese Adresse an Claude schicken
   (oder selbst in `config.js` bei `DB_URL` eintragen).

Fertig. Ab dann landen alle Einträge im gemeinsamen Speicher.

## PIN ändern

Leitungs-PIN ändern: Claude Bescheid sagen. Achtung: Mit neuer PIN ist die Liste der Pläne zunächst leer;
die Pläne lassen sich mit ihren Gruppencodes wieder hinzufügen (Einträge bleiben erhalten).
Die Prüfwerte in `config.js` werden so berechnet (Code in Großbuchstaben, ohne Leerzeichen):

```sh
node -e 'const h=s=>require("crypto").createHash("sha256").update(s).digest("hex");console.log(h("pp-check:NEUERCODE"), h("pp-admin:NEUEPIN"))'
```


## Gut zu wissen

- Der Gruppencode schützt die Daten vor Fremden. Wer den Code kennt, könnte mit etwas Technikwissen
  die Einträge der anderen lesen. Für eine Probenplanung reicht das, für geheime Daten nicht.
