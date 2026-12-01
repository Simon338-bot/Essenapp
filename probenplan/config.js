/* =========================================================
   Einstellungen für die Probenplanung
   ---------------------------------------------------------
   DB_URL:  Adresse der Firebase-Realtime-Datenbank, z. B.
            "https://probenplan-1234-default-rtdb.europe-west1.firebasedatabase.app"
            Leer lassen = Testmodus (speichert nur auf diesem Gerät).
   GROUP_CHECK / ADMIN_CHECK: Prüfwerte (SHA-256) für Gruppencode und
            Leitungs-PIN. Die Codes selbst stehen absichtlich nirgends im
            Klartext. Neue Werte erzeugen: siehe EINRICHTUNG.md.
   MONTHS:  die Monate, die im Kalender erscheinen (Jahr, Monat 1–12).
   ========================================================= */
window.PROBENPLAN_CONFIG = {
  TITLE: 'An der Arche um 8',
  DB_URL: 'https://probenplan-arche-default-rtdb.firebaseio.com',
  GROUP_CHECK: 'a2b3e058ce93bb47f6425ed7c45c7846dc44fee97de5954b750edd1b9974be88',
  ADMIN_CHECK: '21bc51eb34aec9b0e30dcf983a450528b95141b0acadb603c516b413cd66f2d6',
  MONTHS: [[2026, 12], [2027, 1], [2027, 2]],
};
