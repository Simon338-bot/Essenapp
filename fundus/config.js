/* =========================================================
   Einstellungen für den Fundus
   ---------------------------------------------------------
   DB_URL:   Adresse der Firebase-Realtime-Datenbank (dieselbe wie bei der
             Probenplanung). Leer lassen = Testmodus (nur dieses Gerät).
   SITE_URL: öffentliche Adresse der Galerie (für QR-Codes auf den A5-Blättern).
   Der Bearbeitungs-Code steht absichtlich nirgends im Klartext. Geprüft wird er
   von der Datenbank selbst (Regeln, siehe EINRICHTUNG.md).
   ANFRAGE_PUB / ANFRAGE_PRIV: Schlüssel für die Warenkorb-Anfragen. Anfragen werden
   damit verschlüsselt; lesen kann sie nur, wer den Bearbeitungs-Code kennt.
   ========================================================= */
window.FUNDUS_CONFIG = {
  THEATER: 'Theater Dideldum',
  DB_URL: 'https://probenplan-arche-default-rtdb.firebaseio.com',
  SITE_URL: 'https://simon338-bot.github.io/Essenapp/fundus/',
  ANFRAGE_PUB: {"x": "xT60hotf-nGr6O9oNO9sx0jg82NbOSisBfoqu7Hwq3s", "y": "_KDY2Lyzx83_O3U_O3A_2WdtedfUkM1Ix6AgQq7tOHA"},
  ANFRAGE_PRIV: {"s": "BpTFOW1QUlIwQo7Qytclvw==", "iv": "QXFXOC2MYyF3AJD7", "ct": "VL1bGvW/h61j0UU6xNZ1KAbqPo3oFjFdyHfLiiel7+99jF8xNW1HArcI0dBGZYpdHLFLoWauwRGvAGOXfSi2nienPgEKTgcVbxBeTUPvQOxuUGgMYedtMQCdBc/ynYOVg6u6/RWQqveLUWpOy7zAlKX2VKmSWgcJzYZjSkgC6qEko+GHirNCSEOxGN1MGqA+PPJ5gPbkYH41oA=="},
};
