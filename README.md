# Nightliner Copilot – so kommt die App aufs Handy

Die App ist eine Web-App. Sie muss einmal über eine https-Adresse ins Netz,
sonst erlaubt das Handy kein GPS. Kostenlos und ohne Programmierkenntnisse geht das so:

1. Am Computer **app.netlify.com/drop** öffnen und kostenlos registrieren.
2. Die Datei `nightliner-app.zip` entpacken und den Ordner `nightliner-app`
   auf die Seite ziehen.
3. Netlify zeigt dir eine Adresse wie `https://irgendwas-123.netlify.app`.
   Öffne sie auf dem Handy.
4. **iPhone:** Safari → Teilen → „Zum Home-Bildschirm“.
   **Android:** Chrome → Menü ⋮ → „App installieren“ / „Zum Startbildschirm hinzufügen“.
5. Die App starten, auf **„Starten“** tippen und den Standortzugriff erlauben.

## Was die App kann
- **Bus-Navigation**: Tippe auf „Ziel“ oder im Tourplan auf „Bus-Navi“. Die Route wird für
  deinen Bus berechnet: Länge, Höhe und Gewicht laut „Mehr“, enge Straßen und Abbiegen werden gemieden.
  **Eigene Wegpunkte:** lange auf die Karte drücken → „Hier entlang fahren“. Die Route führt dann dort
  durch (ohne Stopp). Wegpunkte lassen sich verschieben (gedrückt halten und ziehen) oder antippen und entfernen.
  **Gesamtstrecke / Zurück zu GPS:** Knopf rechts auf der Karte wechselt zwischen Übersicht und Fahransicht.
  **Alternativen:** zeigt bis zu zwei andere Strecken (grau, Nummer 2 und 3) mit Zeit und Kilometern zum Auswählen.
  **Koordinaten:** „Position“ zeigt deine Koordinaten zum Kopieren; bei „Ziel“ kannst du Koordinaten eingeben
  (z. B. 53.5503, 9.9937 oder 53°33'01"N 9°59'37"E).
  Mit Abbiegepfeil, Entfernung, Ankunftszeit, Sprachansagen und automatischer Neuberechnung.
- **Tempo-Anzeige** auf der Karte: deine Geschwindigkeit und ein Schild mit dem erlaubten Tempo der Straße,
  gedeckelt durch die Bus-Höchstgeschwindigkeit (Standard 100 km/h, unter „Mehr“). Zu schnell: rote Anzeige und Warnton.
- **Helle 3D-Karte** mit Gebäuden. Hohe Gebäude sind farbig hervorgehoben. Unter „Mehr“
  kannst du auf Nachtmodus umstellen oder 3D abschalten.
- **Feste Blitzer**: rund 15.000 aus OpenStreetMap sind in der App gespeichert (DE, AT, BE, CZ, IT, PL, FR, LU, DK).
  Sie funktionieren auch offline. Wenn der Server erreichbar ist, gleicht die App sie live ab.
- **Abschnittskontrollen** (Section Control, Tutor, Trajectcontrole): rund 1.300 in Europa gespeichert. Vorwarnung,
  während der Strecke dein Durchschnittstempo mit Reststrecke, rot und Warnton wenn der Schnitt zu hoch ist.
- **Mobile Blitzer, Polizeikontrollen, Unfall, Stau, Gefahr, Busparkplatz**: per „Melden“
  an deiner Position speichern, die App warnt beim nächsten Vorbeifahren
- **Durchfahrtshöhe und Gewicht**: Brücken und Straßen, die niedriger sind als dein Bus
  bzw. ein geringeres Gewichtslimit haben, werden rot markiert. Die App warnt dich früh.
  Bushöhe und Gewicht stellst du unter „Mehr“ ein.
- **Verkehr**: Staus, Warnungen, Sperrungen und Lkw-Parkplätze der Autobahn GmbH
  für die Autobahnen, die du eingibst. Aktualisierung alle 5 Minuten, mit Stau-Warnung.
- **Lenkzeit**: Status antippen (Fahren / Pause / Arbeit / Ruhe). Die App zeigt die
  Restzeiten nach EU-Verordnung 561/2006 und sagt 15 Minuten vor der Pause Bescheid.
- **Tourplan**: Stopps mit Venue, Adresse und Notizen. Ein Tipp öffnet die Route in Google Maps oder Waze.

## Wichtig zu wissen
- **Die App muss im Vordergrund offen bleiben.** Sie hält den Bildschirm an. Wechselst du
  in Google Maps, schaltet der Browser das GPS der App ab und die Warnungen kommen nicht mehr.
  Am besten ein zweites Handy oder Tablet in der Halterung nutzen.
- **Gemeldete mobile Blitzer und Kontrollen** bleiben auf deinem Gerät. Andere Fahrer
  sehen sie nicht, denn dafür bräuchte die App einen eigenen Server.
- **Rechtlich:** In Deutschland darf der Fahrer während der Fahrt keine Blitzer-Warnung
  nutzen (§ 23 Abs. 1c StVO: 75 € und 1 Punkt). Die Funktion ist für den Beifahrer gedacht.
  In der Schweiz ist schon das Mitführen mit aktiver Warnung strafbar, dort unter „Mehr“
  abschalten. Das gilt auch für Österreich und Frankreich.
- Alle Daten ohne Gewähr. Verbindlich sind die Beschilderung und der Fahrtenschreiber.

## Lkw-Verbote und Busse
Ist unter „Mehr“ „Lkw-Durchfahrtsverbote gelten nicht für Busse“ an, rechnet die App zusätzlich eine
Bus-Route. Jede Straße darauf wird mit OpenStreetMap geprüft. Aussortiert werden Strecken nur für
Linienbus/Taxi, Busspuren, Einbahn-Ausnahmen für Linienbusse und Gewichts-, Längen-, Höhen- oder
Breitenlimits (Schild 262 usw.). Nur wenn die geprüfte Bus-Route schneller ist, wird sie genommen.
Sonst, oder wenn die Prüfung nicht klappt, gilt die sichere Lkw-Route.

## Grenzen der Bus-Navigation
- Die Route nutzt Daten aus OpenStreetMap. Sie meidet Straßen mit Verboten für Länge, Höhe und Gewicht
  sowie kleine Wohnstraßen und unnötiges Abbiegen. **Wie eng eine einzelne Kurve oder Kreuzung ist,
  kennt sie nicht.** Bei engen Innenstädten und Venue-Zufahrten vorher die Notizen im Tourplan prüfen.
- Die Routen kommen vom kostenlosen Valhalla-Server der FOSSGIS. Er ist ohne Gewähr und kann ausgelastet sein.
