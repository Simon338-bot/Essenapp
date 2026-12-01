# Probenplanung „An der Arche um 8“

Link für die Gruppe: **https://simon338-bot.github.io/Essenapp/probenplan/**
Auswertung für die Leitung: **https://simon338-bot.github.io/Essenapp/probenplan/#leitung**
(oder unten auf der Anmeldeseite „Für die Spielleitung“ antippen)

- Mitspieler geben den **Gruppencode** und ihren **Namen** ein und tippen dann die Tage an.
- Wer mit demselben Namen wiederkommt (auch auf einem anderen Handy), sieht seine Einträge wieder.
- Die Auswertung braucht zusätzlich die **Leitungs-PIN**.
- Die Codes stehen nicht im Klartext im Code, nur ihre Prüfwerte (in `config.js`).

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

## Codes ändern

Gruppencode oder Leitungs-PIN ändern: Claude Bescheid sagen, welche Codes gewünscht sind.
Die Prüfwerte in `config.js` werden so berechnet (Code in Großbuchstaben, ohne Leerzeichen):

```sh
node -e 'const h=s=>require("crypto").createHash("sha256").update(s).digest("hex");console.log(h("pp-check:NEUERCODE"), h("pp-admin:NEUEPIN"))'
```

Achtung: Ein neuer Gruppencode bedeutet einen neuen, leeren Speicherbereich. Also nur ändern, bevor die Gruppe einträgt.

## Gut zu wissen

- Der Gruppencode schützt die Daten vor Fremden. Wer den Code kennt, könnte mit etwas Technikwissen
  die Einträge der anderen lesen. Für eine Probenplanung reicht das, für geheime Daten nicht.
- Andere Monate: in `config.js` bei `MONTHS` eintragen.
