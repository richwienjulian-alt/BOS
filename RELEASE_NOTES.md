# Mission BOS – Build 008R.12 RC1

## Release-ID

`MISSION_BOS_008R12_RC1`

## Zweck

Dieser Release Candidate friert den vollständig validierten Stand der Build-008-Recovery-Reihe ein. Er ist für geführte Demonstrationen in Kundenterminen sowie für die interne technische Abnahme vorgesehen.

Build 008R.12 ergänzt keine neue Spiel-, Stadt-, Missions- oder Kommunikationsfunktion. Neu hinzugekommen ist ausschließlich eine nicht manipulierende Release-Prüfung sowie die Release-Dokumentation.

## Enthaltener Demonstrationsumfang

- eingefrorene Recovery-Stadt mit 31 Gebäuden und 5 Mobilfunkmasten
- 164 validierte statische Stadtobjekte
- 4 zivile Pkw und 1 ziviler Lieferwagen mit insgesamt 20 Reifen
- 8 zivile Fußgänger auf festen validierten Routen
- 1 Feuerwehrfahrzeug und 1 Polizeifahrzeug mit insgesamt 8 Einsatzfahrzeugreifen
- kontrolliertes Yielding und validierte Einsatzanfahrt zu W14
- Mission 001 „Wohnungsbrand Innenstadt“
- Brand- und Rauchvisualisierung ausschließlich an W14
- 3 Feuerwehrkräfte, 2 Polizeikräfte und 6 Zuschauer mit 6 Smartphones
- 2 Absperrgitter, 4 Leitkegel und 1 Schlauchleitung
- deterministische Netzlast und ausschließlich manuelle BOS-Aktivierung
- symbolische Telekom-Kommunikationsdarstellung
- Presenter-Bereich mit 3 manuellen Kamera-Lesezeichen und 12 Zustandshinweisen

## Mission 001

Der Missionsablauf umfasst:

1. Notrufannahme
2. kontrollierte Räumung des Einsatzkorridors
3. validierte Anfahrt von Feuerwehr und Polizei
4. Einsatzstellenszene an W14
5. deterministischer Anstieg der zivilen Netzlast
6. manuelle Aktivierung der BOS-Spur
7. sichtbare Stabilisierung der BOS-Kommunikation bei weiterhin hoher ziviler Last
8. kontrollierte Rückfahrt
9. vollständiger Reset auf Bereitschaft

## Telekom-Kommunikationsdarstellung

Die Kommunikationslinien und Datenpakete sind eine vereinfachte symbolische Visualisierung der Priorisierung. Sie bilden keine physische Netztopologie ab und stellen keine Zusage zu Bandbreite, Latenz, Verfügbarkeit oder sonstigen Leistungswerten dar.

## Presenter-Funktionen

- `1 · Stadt`
- `2 · Einsatz`
- `3 · Netz`
- geführte Hinweise ohne automatische Aktionen
- `Nächster Schritt` nur in den drei freigegebenen Zuständen
- zustandssicherer Reset ohne Teleportation
- jederzeitige Rückkehr zur freien WASD-/Maussteuerung

## Release-Audit

Beim Start wird einmalig der nicht manipulierende Release-Audit ausgeführt. Er prüft eingefrorene Quelldaten, erwartete Objektzahlen, Konfigurationswerte, DOM-Abhängigkeiten sowie sämtliche vorhandenen Runtime-Manifeste und Safety-Status.

Eine erneute Prüfung ist in der Browserkonsole möglich:

```javascript
runMissionBosReleaseAudit()
```

Die Funktion verändert weder Mission, Kamera, Netzlast, BOS-Zustand noch Szenenobjekte.

## Lokaler Start

1. ZIP-Archiv vollständig entpacken.
2. Den Ordner `Mission-BOS-Build-008R.12-RC1` öffnen.
3. `index.html` per Doppelklick starten.
4. Eine Internetverbindung muss verfügbar sein, da Three.js über das bestehende CDN geladen wird.
5. Die Browserkonsole öffnen und prüfen, dass alle Validatoren, Manifeste, Safety-Prüfungen und der Release-Audit `PASSED` melden.

Es werden kein Node.js, npm, Build-Prozess, lokaler Webserver, ES-Module oder `fetch()` benötigt.
