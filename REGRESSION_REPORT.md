# Mission BOS – Build 008R.12 RC1 Regression Report

## Release

- Release-ID: `MISSION_BOS_008R12_RC1`
- Ausgangsstand: `Mission-BOS-Build-008R.11(2).zip`
- Vorbereitungspaket: `Mission_BOS_Build_008R12_Preparation(1).zip`
- Testdatum: 23.07.2026
- Testbrowser: Chromium `144.0.7559.96`, Headless-Modus
- getestete Auflösungen: `1920 × 1080`, `1366 × 768`

## Testumgebung und Aussagegrenze

Die Quell-, Hash-, Validator- und Syntaxprüfungen wurden direkt auf dem finalen RC1-Ordner ausgeführt.

Für die automatisierten Interaktions- und Laufzeittests wurde die unveränderte klassische Script-Reihenfolge des RC1 in einer isolierten Chromium-Seite geladen. Da in der Ausführungsumgebung direkte Navigationen zu `file://` und `localhost` administrativ blockiert sind und kein Internetzugang zum Three.js-CDN bestand, wurde für diese Tests ein nicht produktiver Three.js-kompatibler Testadapter verwendet. Dieser Adapter gehört **nicht** zum Release-Archiv.

Die direkte grafische Doppelklick-Prüfung mit dem produktiven CDN-Script konnte deshalb in dieser Umgebung nicht ausgeführt werden und wird nicht als `PASSED` ausgewiesen. Die visuelle Grundlage Build 008R.11 war zuvor vom Nutzer freigegeben; Build 008R.12 verändert keine eingefrorene Darstellung oder Interaktionslogik.

## Zusammenfassung

| Bereich | Ergebnis |
|---|---|
| ZIP- und Dateistruktur | PASSED |
| R.11-Baseline-Hashvergleich | PASSED |
| Freeze der 35 Release-Quelldateien | PASSED |
| JavaScript-Syntax | 35 / 35 PASSED |
| lokale Script-Referenzen | 34 / 34 vorhanden |
| bestehende Planvalidatoren | 10 / 10 PASSED |
| Release-Audit | PASSED |
| Browser-Runtime-Initialisierungen | 3 / 3 PASSED |
| direkte `file://`-/Doppelklick-Navigation | BLOCKED – Umgebungsrichtlinie |
| Missionszyklen vor Soak-Test | 5 / 5 PASSED |
| Missionszyklus nach Soak-Test | PASSED |
| 15-Minuten-Soak-Test | PASSED |
| Auflösungen | 2 / 2 PASSED |
| Kamera- und Presenter-Tests | PASSED |
| Reset-Szenarien | PASSED |
| Duplikatprüfung | PASSED |

## Ausgeführte Tests

| Test-ID | Datum | Browser / Größe | Testschritte | Erwartetes Ergebnis | Tatsächliches Ergebnis | Status |
|---|---|---|---|---|---|---|
| HASH-01 | 23.07.2026 | Offline | Alle Einträge aus `SHA256_BASELINE_BUILD_008R11.txt` gegen R.11 prüfen | Keine Abweichung | 41 / 41 Einträge stimmen | PASSED |
| HASH-02 | 23.07.2026 | Offline | Alle 35 `frozenSourceFiles` des Release-Plans gegen RC1 prüfen | Bytegenau unverändert | 35 / 35 unverändert | PASSED |
| CHANGE-01 | 23.07.2026 | Offline | RC1 gegen R.11 vergleichen | Bestehend nur `index.html` und `app.js` geändert | Genau diese zwei bestehenden Dateien geändert | PASSED |
| JS-01 | 23.07.2026 | Node.js 22.16.0 | `node --check` für alle JavaScript-Dateien | Keine Syntaxfehler | 35 / 35 Dateien bestanden | PASSED |
| PORT-01 | 23.07.2026 | Offline | Script-Referenzen, Module und `fetch()` prüfen | Keine fehlenden lokalen Scripts, keine Module, kein Laufzeit-`fetch()` | 34 lokale Scripts vorhanden; kein `type="module"`; nur Kommentartext `fetch()` | PASSED |
| START-01A | 23.07.2026 | Chromium 144, 1366×768 | Drei isolierte vollständige DOM-/Runtime-Initialisierungen | Jede Initialisierung ohne Fehler; Audit PASSED | 3 / 3 Starts ohne Page- oder Konsolenfehler | PASSED |
| START-01B | 23.07.2026 | Chromium 144 | Direkte Navigation auf `file:///.../index.html` | Produktiver Doppelklick-Start | Chromium meldet `ERR_BLOCKED_BY_ADMINISTRATOR` | BLOCKED |
| VAL-01 | 23.07.2026 | Node.js 22.16.0 | Geometrievalidator | Alle sieben Werte 0 | Alle sieben Werte 0 | PASSED |
| VAL-02 | 23.07.2026 | Node.js 22.16.0 | Static-Props-Validator | Alle Fehlerzähler 0 | Alle Fehlerzähler 0 | PASSED |
| VAL-03 | 23.07.2026 | Node.js 22.16.0 | Traffic-Validator | Alle Fehlerzähler 0 | Alle Fehlerzähler 0 | PASSED |
| VAL-04 | 23.07.2026 | Node.js 22.16.0 | Pedestrian-Validator | Alle Fehlerzähler 0 | Alle Fehlerzähler 0 | PASSED |
| VAL-05 | 23.07.2026 | Node.js 22.16.0 | Response-Vehicle-Validator | Alle Fehlerzähler 0 | Alle Fehlerzähler 0 | PASSED |
| VAL-06 | 23.07.2026 | Node.js 22.16.0 | Incident-Response-Validator | Nur zwei erwartete kontrollierte Konflikte | 2 kontrollierte Konflikte; alle Fehlerzähler 0 | PASSED |
| VAL-07 | 23.07.2026 | Node.js 22.16.0 | Mission-001-Validator | Alle Fehlerzähler 0 | Alle Fehlerzähler 0 | PASSED |
| VAL-08 | 23.07.2026 | Node.js 22.16.0 | Incident-Scene-Validator | Alle Fehlerzähler 0 | Alle Fehlerzähler 0 | PASSED |
| VAL-09 | 23.07.2026 | Node.js 22.16.0 | Telekom-Communication-Validator | Alle Fehlerzähler 0 | Alle Fehlerzähler 0 | PASSED |
| VAL-10 | 23.07.2026 | Node.js 22.16.0 | Presenter-Validator | Alle Fehlerzähler 0 | Alle Fehlerzähler 0 | PASSED |
| AUD-01 | 23.07.2026 | Node.js / Chromium | Release-Audit nach Initialisierung | Alle elf Fehlerzähler 0 | Alle elf Fehlerzähler 0; `STATUS: PASSED` | PASSED |
| AUD-02 | 23.07.2026 | Chromium 144 | Audit vor und nach mehreren Missionszyklen erneut ausführen | Keine Zustands- oder Objektmutation | Mission, Kamera, Last, BOS und Objektzahlen unverändert | PASSED |
| RUN-01 | 23.07.2026 | Chromium 144 | Sämtliche Runtime-Manifeste prüfen | Alle erwarteten Counts | Alle Manifeste `PASSED` | PASSED |
| RUN-02 | 23.07.2026 | Chromium 144 | Traffic-, Pedestrian-, Response-, Incident-, Mission-, Communication- und Presenter-Safety | Keine Kollisionen oder Safety-Fehler | Sämtliche Safety-Status `PASSED` | PASSED |
| MIS-01 | 23.07.2026 | Chromium 144 | Vollständiger Zyklus ausschließlich über Dashboard-Schaltflächen | READY → … → READY | Vollständiger Zyklus, Reset auf 38 %, BOS inaktiv | PASSED |
| MIS-02 | 23.07.2026 | Chromium 144 | Vollständiger Zyklus ausschließlich über Presenter `Nächster Schritt` | READY → … → READY | Vollständiger Zyklus, keine automatische Aktion | PASSED |
| MIS-03 | 23.07.2026 | Chromium 144 | Gemischte Steuerung | Zustandskonforme Aktionen | Vollständiger Zyklus | PASSED |
| MIS-04 | 23.07.2026 | Chromium 144 | Zyklus mit Presenter-Reset aus `COMPLETED` | Kontrollierte Rückfahrt | Rückfahrt statt hartem Reset | PASSED |
| MIS-05 | 23.07.2026 | Chromium 144 | Zyklus mit Kamera-/Freigabetests und aktiver Reset-Sperre | Keine Regression | Vollständiger Zyklus | PASSED |
| MIS-06 | 23.07.2026 | Chromium 144 | Abschlusszyklus nach Soak-Test | Vollständiger Zyklus und Audit PASSED | Abschlusszyklus nach 900.0 Sekunden Wall-Clock-Runtime: vollständige Zustandsfolge, BOS manuell bei 90.3 %, Last danach 96.0 %, Rückkehr auf READY und Release-Audit PASSED | PASSED |
| BOS-01 | 23.07.2026 | Chromium 144 | In allen Zyklen bis `OVERLOADED` warten | Keine automatische BOS-Aktivierung | BOS vor manueller Aktion immer inaktiv | PASSED |
| BOS-02 | 23.07.2026 | Chromium 144 | BOS ab mindestens 90 % Last aktivieren | Zivile Last bleibt hoch | Freigabe bei ca. 90,3 %; danach 96 % Last | PASSED |
| CAM-01 | 23.07.2026 | Chromium 144, beide Größen | Kamera 1, 2 und 3 über Buttons | Jeweiliges Bookmark aktiv | 3 / 3 korrekt | PASSED |
| CAM-02 | 23.07.2026 | Chromium 144, beide Größen | Tasten `1`, `2`, `3` | Jeweiliges Bookmark aktiv | 3 / 3 korrekt | PASSED |
| CAM-03 | 23.07.2026 | Chromium 144 | Freigabe über W/A/S/D/Q/E/Shift und Maus | Zustand `FREE`, keine automatische Rückübernahme | Alle acht Freigabewege korrekt | PASSED |
| RST-01 | 23.07.2026 | Chromium 144 | READY-Reset | Basiszustand und Stadtansicht | READY, 38 %, BOS aus, `CAM_CITY_OVERVIEW` | PASSED |
| RST-02 | 23.07.2026 | Chromium 144 | Reset während aktiver Mission | Deaktiviert, keine Teleportation | Abgewiesen; Hinweis „Reset nach Einsatzabschluss“ | PASSED |
| RST-03 | 23.07.2026 | Chromium 144 | Reset in COMPLETED und RETURNING | Rückfahrt; „Reset läuft“ | Kontrollierte Rückfahrt, Button deaktiviert | PASSED |
| VIEW-01 | 23.07.2026 | Chromium 144, 1920×1080 | Dashboard und Presenter vermessen | Dashboard 390 px, scrollbar, Presenter bedienbar | Dashboard 390 px; `overflow-y: scroll`; Presenter vollständig sichtbar | PASSED |
| VIEW-02 | 23.07.2026 | Chromium 144, 1366×768 | Dashboard und Presenter vermessen | Bedienbar ohne Breitenregression | Dashboard 390 px; Presenter 350 × 275 px; scrollbar | PASSED |
| DUP-01 | 23.07.2026 | Chromium 144 | Objektzahlen vor und nach drei zusätzlichen Zyklen vergleichen | Keine Duplikate | Scene-Objekte 2455 → 2455; Root-Kinder 27 → 27 | PASSED |
| SOAK-01 | 23.07.2026 | Chromium 144, 1920×1080 | 15 Minuten ununterbrochene Browser-Runtime; Verkehr, Kamera und manuelle Netzlast; danach Abschlusszyklus | Keine Fehler oder Kollisionen; Abschlussaudit PASSED | 900.0 Sekunden ununterbrochene Wall-Clock-Runtime; manuelle Netzlast außerhalb der Mission, mehrfache Kamerawahlen und Freigaben; Traffic-, Pedestrian-, Response-, Communication- und Presenter-Safety PASSED; abschließender Missionszyklus und Audit PASSED | PASSED |

## Tatsächliche Runtime-Manifeste

- Recovery-Stadt: 31 Gebäude, 5 Masten, 11 Straßen – `PASSED`
- statische Props: 164 Bodenobjekte und 11 Gebäudeschilder – `PASSED`
- ziviler Verkehr: 5 Fahrzeuge, 4 Pkw, 1 Lieferwagen, 20 Reifen – `PASSED`
- zivile Fußgänger: 8 Personen, 8 Köpfe, 8 Körper, 16 Arme, 16 Beine – `PASSED`
- Einsatzfahrzeuge: 2 Fahrzeuge, 8 Reifen, 2 Blaulichtbalken, 1 Leiter – `PASSED`
- Mission-Visuals: 7 Rauchkörper, 4 Flammen, 1 Fassadenglühen – `PASSED`
- Einsatzstellenszene: 11 Akteure, 6 Smartphones, 2 Gitter, 4 Kegel, 1 Schlauch – `PASSED`
- Telekom-Kommunikation: 10 Endpunkte, 3 BOS-Links, 6 zivile Links, 21 Pakete, 3 Halos – `PASSED`
- Presenter: 3 Kamera-Lesezeichen, 12 Hinweise, 3 Aktionszustände, 0 automatische Übergänge – `PASSED`

## Release-Audit

```text
MISSION BOS BUILD 008R.12 RELEASE AUDIT
sourceDependencyErrors: 0
sourcePhaseErrors: 0
releasePolicyErrors: 0
sourceCountErrors: 0
missionStateErrors: 0
configErrors: 0
domErrors: 0
hashDeclarationErrors: 0
runtimeCheckErrors: 0
presenterPolicyErrors: 0
expectedCountErrors: 0
STATUS: PASSED
```

## Abschlussbewertung

Die Quell-, Freeze-, Validator-, Runtime-, Mission-, Kamera-, Reset-, Layout- und Auditprüfungen sind bestanden. Die direkte grafische Doppelklick-Prüfung des produktiven `file://`-Starts ist aufgrund der administrativen Browserrichtlinie der Ausführungsumgebung als `BLOCKED` dokumentiert und muss lokal auf dem Zielrechner bestätigt werden.
