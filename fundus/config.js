/* =========================================================
   Einstellungen für den Fundus
   ---------------------------------------------------------
   DB_URL:   Adresse der Firebase-Realtime-Datenbank (dieselbe wie bei der
             Probenplanung). Leer lassen = Testmodus (nur dieses Gerät).
   SITE_URL: öffentliche Adresse der Galerie (für QR-Codes auf den A5-Blättern).
   Der Bearbeitungs-Code steht absichtlich nirgends im Klartext. Geprüft wird er
   von der Datenbank selbst (Regeln, siehe EINRICHTUNG.md).
   ========================================================= */
window.FUNDUS_CONFIG = {
  THEATER: 'Theater Dideldum',
  DB_URL: 'https://probenplan-arche-default-rtdb.firebaseio.com',
  SITE_URL: 'https://simon338-bot.github.io/Essenapp/fundus/',
};
