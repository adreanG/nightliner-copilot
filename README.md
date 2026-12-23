# nightliner-copilot

**WLAN in Laufweite**: Webseite, die Cafés, Restaurants und Freizeitorte mit WLAN in Gehweite zeigt und eigene WLAN-Zugänge ohne Abtippen nutzbar macht.

- `index.html`: die ganze Seite, ohne Build-Schritt
- `vendor/qrcode.js`: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT)

Orte kommen live aus OpenStreetMap (Overpass), die Ortssuche von Photon. Gespeicherte Passwörter bleiben unverschlüsselt im `localStorage` des Browsers.

Lokal starten: `python3 -m http.server` und <http://localhost:8000> öffnen. Der Standort funktioniert nur über HTTPS oder `localhost`.
