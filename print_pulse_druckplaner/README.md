## 0.13.75 · Produktionspool als kompakte Druckliste

Im Reiter **Nächste Drucke** steht direkt unter den Kennzahlen eine einzige, flache Liste sämtlicher noch zu druckender Artikel/Bauteile, ohne Artikelkarten. Die Bestellungen eines identischen Druckbedarfs werden über ein einklappbares „Details“ aufgerufen.

**Wichtige Korrektur:** Bei farbabhängigen Bauteilen wird die tatsächliche Etsy-Bestellvariation ausgewertet, statt einen festen Bauteilnamen wie „Katze - weiß“ für alle Aufträge zu übernehmen. Bekannte Bauteileigenschaften werden direkt genutzt, eindeutige Farbangaben mit passendem Bauteilnamen (z. B. Katzenfarbe → Katze, Laternenfarbe → Laterne) können zugeordnet werden. Ist die Zuordnung nicht belastbar, wird **„Farbe prüfen“** angezeigt; widersprechen sich Bauteilnamen und Kundenfarbe, erscheint ein Hinweis zur Bauteilkonfiguration. Es werden keine unbekannten Farben geraten.

Zusammengefasst werden nur technisch gleiche Artikel- und Farbvarianten. Die Dringlichkeitsliste darunter bleibt erhalten. Lager- und Druckbuchungen ändern sich nicht. Neue Version **0.13.75** über Home Assistant aktualisieren, nicht deinstallieren.

## Produktionspool in „Nächste Drucke“ (ab 0.13.74)

Die Druckwarteschlange heißt jetzt **Nächste Drucke**. Ganz oben steht der neue **Produktionspool**:
- Alle aktuell offenen Etsy- und lokalen Bestellungen bilden die Datenbasis; es wird nicht nach einzelnen Tagen getrennt.
- Gleiche Artikel und tatsächlich identische Ausführungen werden zusammengefasst. Verschiedene Farben, Stückzahl-Varianten und Personalisierungen bleiben getrennt.
- Je Ausführung: rechnerischer offener Druckbedarf, eindeutig zuordenbarer Fertigwaren-/Bauteilvorrat, laufender Druck, früheste Fälligkeit und die betroffenen Bestellungen.
- Für Bauteile werden gemeinsame Vorräte nur einmal gegen die Summe der benötigten Teile verrechnet. Unklare Artikelzuordnungen erscheinen als Prüfbedarf, nicht als druckfähige 3MF-Empfehlung.
- Freitextsuche, Sortierung nach Termin, Druckmenge oder Namen sowie direkte Buttons zu den Bestellungen und zum 3MF-Editor.
- Die bisherige Fristen-/Prioritätenliste bleibt unter dem Produktionspool erhalten.

**Wichtig:** Die Übersicht ist lesend; sie verbucht **keine** Druckplatte automatisch als fertig und verändert weder Etsy noch den Lagerbestand. Drucke und fertige Mengen weiter über die bestehenden Auftragsfunktionen melden. Nur eine bei Etsy eindeutig dem Inventar zugeordnete Farbvariante darf von vorhandenem Lagerbestand abgezogen werden. Die Kennzahl „Teile zu drucken“ kann bei mehrteiligen Artikeln größer als die bestellte Artikelmenge sein.

Für das Home-Assistant-Update die App nach Aktualisierung des Add-on-Repositories auf Version 0.13.74 aktualisieren; nicht deinstallieren. Bestehende SQLite-Daten werden nicht migriert.

## Druckfarm-Auslastung (ab 0.13.73)

Unter **Statistik → Druckerfarm** zeigt die große Prozentzahl den Druckanteil der tatsächlich erfassten Zeit. Grün steht für Druckzeit, Beige für sonstige erfasste Zeit. Die separate Messabdeckung zeigt, wie viel des ausgewählten Zeitraums überhaupt bekannt ist. Fehlende Messdaten zählen nicht als Leerlauf. Die Filter 24 Stunden, 7 und 30 Tage sind unabhängig von den Verkaufs- und Filamentstatistiken. Der nachgewiesene Anteil der theoretischen 24/7-Kapazität bleibt unter „Weitere Messwerte“ verfügbar.

## Eindeutige Dashboard-Bestellkarten (ab 0.13.44)

Im Dashboard enthält jede Bestellkarte einen schmalen Kopf mit Kunde und Auftragszugriff. Jeder bestellte Artikel mit Foto, Menge, Farbe/Variante und Status wird nur **einmal** als auswählbare Position dargestellt. Bestellnummer, Fälligkeit, Vergrößerung und bestehende Positionssteuerung bleiben erhalten.

## Filament schnell einbuchen (ab 0.13.43)

Unter **Filament → Rollen → Neue Rollen einbuchen** oder oben über **+ Rollen erfassen** die Filamentfarbe auswählen, die Anzahl neuer Rollen und den tatsächlichen Einkaufspreis **je Rolle** eingeben. Beim Speichern werden die vollen Rollen direkt zum Bestand gebucht. Der gewichtete gleitende Durchschnittspreis (GLD) berechnet sich aus dem bisherigen vollen Lagerbestand mal gespeicherter Preisbasis plus neue Rollen mal Einkaufspreis, geteilt durch die neue Gesamtzahl voller Rollen. Angebrochene Rollen werden nicht einbezogen, weil ihr Restgewicht unbekannt ist. Bei vorhandenen Rollen ohne gespeicherten Preis kann die alte Kostenbasis nicht rekonstruiert werden; die Anzeige warnt vor der ersten Buchung. Historische Einzelkäufe werden nicht nachträglich aus dem bisherigen Preis zurückgerechnet.

„+ Neue Farbe“ benutzt weiterhin den vorhandenen Farb-Editor mit internen Codes und Bambu-Farbnummern. Die frühere umfangreiche Bestellerfassung ist nicht mehr sichtbar; alle bisherigen Einträge bleiben in der Datenbank und werden nicht gelöscht. Bestand, Filamente, 3MF und Bestellungen bleiben unverändert.

## Neu: Druckfarm-Auslastung ab v0.13.40

Im Reiter **Druckfarm** lassen sich die realen Druckzeiten der vorhandenen sechs Drucker über **24 Stunden**, **7 Tage** und **30 Tage** auswerten. Der H2D, beide P1S und der Snapmaker U1 nutzen ihre HA-Druckstatussensoren; das Add-on erhebt die Daten im Hintergrund jede Minute, auch nachts und ohne offenen Browser. Für **A1 mini** und **Prusa MK4** gibt es eine manuelle Start- und Fertigmeldung, inklusive Fehldruck.

Wichtig: Ohne verlässlichen Sensorstatus wird keine Betriebszeit erfunden. Die Übersicht zeigt deshalb sowohl den Anteil der real beobachteten Druckzeit an der theoretisch möglichen 24/7-Kapazität als auch die Messabdeckung. Erst eine ausreichend lange, nahezu vollständig beobachtete H2D-Woche erlaubt eine fundierte Engpassbewertung. Bestehende SQLite-Daten, Lager, Aufträge, Druckprofile und Master-3MF-Dateien werden nicht umgeschrieben.

## Version 0.13.25 · Master-3MF direkt über Samba übernehmen

Für größere 3MF-Dateien vom Mac ist der direkte Netzwerkweg zuverlässiger als ein Upload über den Home-Assistant-Ingress-Proxy. In Home Assistant **Lager → Produktkatalog → 3MF & Belegung → Neue Masterdatei speichern** öffnen. Die angezeigte Samba-Adresse im Finder über **⌘ K** verbinden, dann die 3MF in **`/share/print-pulse/3mf-eingang`** kopieren. Im Druckplaner **Dateiliste aktualisieren**, Datei auswählen und **Ausgewählte 3MF übernehmen**. Das Projekt wird auf den gewählten Drucker und die Variante als neue unveränderliche Masterversion registriert, ohne die Quelle aus dem gemeinsamen Ordner zu löschen. Der bisherige Browser-Upload ist weiterhin vorhanden.

## Neu in 0.13.7: Filament-Wareneingang

Im Filament-Bereich **+ Bestellung importieren** wählen: Bild/PDF/TXT hochladen, Bestelltext einfügen oder Positionen manuell eingeben. Jede Position vor dem Speichern kontrollieren. Als **Bestellt** speichern, nach Ankunft **Lieferung erfassen**, bei Teillieferungen Mengen anpassen. Die Lagerbuchung erfolgt nur nach Bestätigung.

## Version 0.11.19

Monitor: vier Drucker (H2D, P1S Old, P1S New, Snapmaker U1). H2D/P1S Old/U1 sind mit verifizierten HA-Sensoren vorbelegt. P1S New enthält derzeit ausschließlich übermittelte Shelly-Entitäten, deshalb keine erfundenen Druckzustände. A1 mini bleibt bei Master-3MF auswählbar. 3MF-Profil-Lesevorgang ist fehlertoleranter und verändert beschädigte ältere Daten nicht.

## Drucker-Erkennung ab 0.11.18

Über `/api/printers` erkennt die App automatisch und lesend Druckergruppen aus tatsächlich vorhandenen Home-Assistant-Druckstatussensoren. Eindeutige H2D/A1 mini/U1 Zuordnungen werden updatefest gespeichert. P1S Old/New werden nur bei eindeutigem Namen automatisch getrennt, sonst mittels einmaligem Gerätedialog. AMS-Schalter gelten nicht als Druckerstatus. Ohne Bambu-/Snapmaker-HA-Integration ist zunächst diese Integration in Home Assistant erforderlich. Die Manuelle Sensorzuordnung bleibt optional. Größere grüne Fertig-Tasten an aktiven Druckaufträgen.

## Etsy-Verfügbarkeitswarnung ab 0.11.17

Das Dashboard zeigt einen kompakten Warnbanner, wenn der zuletzt von Etsy importierte Listing- bzw. aktivierte Variantenbestand unter der eingestellten Schwelle (Standard 3) liegt. Null/ausverkauft rot, 1–2 goldgelb. Aufklappen zeigt betroffene Varianten, und Zur Produktkarte führt zum Listing. Die Daten kommen aus dem Etsy-Katalogabgleich (normalerweise täglich), nicht aus den tatsächlichen gezählten Lagerbeständen. Es erfolgen keine Schreiboperationen bei Etsy.

## Version 0.11.16

Wenn das Laden von 3MF-Druckprofilen in Safari scheitert, zeigt die App jetzt konkrete Fehler für HTML-/Proxy-Antworten, HTTP-Status und Datenbanklesefehler, statt der generischen WebKit-Ausnahme. Bestehende Masterdateien, Druckprofile und Lagerbestände werden nicht verändert. Die CI testet diesen Ablauf mit WebKit.

## Korrektur 0.11.15

S6-Container starten Python mit /command/with-contenv, damit SUPERVISOR_TOKEN aus Home Assistant vorhanden ist. Das behebt den fehlenden Zugriff auf die Sensoren. Der Zuordnungsdialog schlägt bei eindeutigen IDs passende HA-Entitäten vor und versteckt optionale Felder unter „Weitere Sensoren“. Bestehende Konfiguration bleibt erhalten.

## Druckerstatus ab Version 0.11.14

Der Monitor holt fünf Druckerstände lesend aus Home Assistant über den Supervisor-Core-API-Proxy. Eine passende Integration für Bambu und Snapmaker muss in Home Assistant bereits vorhanden sein. Drucker-Reiter öffnen und pro Gerät mindestens den Statussensor auswählen, optional Fortschritt, Restzeit, Temperatur, Dateiname sowie AMS-/Druckkopfsensoren. Zwei P1S niemals automatisch gleich zuordnen. Offline-/fehlende Zustände werden nicht als Druckfortschritt dargestellt. Die Konfiguration wird in der bestehenden SQLite-Datei unter /data gespeichert.


# Print & Pulse · Lager v0.1

Eine bewusst kleine Home-Assistant-App für deinen echten Lagervorrat: Etsy-Produkte mit Bild und Titel, separate Etsy-Menge, echte Bestände mit **− / Zahl / +**, laufende Drucke und nachvollziehbare Nachdruckempfehlungen.

## Update in Home Assistant

Der Neustart heißt in der Oberfläche **Lager v0.1**. Die technische App-Version ist **0.11.0**, damit Home Assistant sie als Update der vorherigen 0.10.0 anbietet. Repository, Ordner und App-Slug bleiben identisch. In der HA-App-Verwaltung nach Updates suchen, sichern und aktualisieren. Nicht deinstallieren oder eine zweite App anlegen.

Die alte Oberfläche (Dashboard, Bestellverwaltung, Drucker, 3MF-Dateien und Produktionslinien) ist vollständig ersetzt. Bestehende Etsy-Zugangsdaten bleiben lokal erhalten. Alte Tabellen werden aus Rücksichtsgründen nicht gelöscht, aber nicht mehr verwendet. Frühere Produktionsstände sind **keine Lagerzählung** und werden nicht übernommen.

**Einmalige Etsy-Freigabe:** Die bisherige Verbindung las nur Bestellungen (`transactions_r`). Für Varianten benötigt Etsy zusätzlich `listings_r`. Bei entsprechendem Hinweis unter **Einstellungen → Etsy-Freigabe öffnen** erneut erlauben und die vollständige Rückleitungsadresse einfügen. Schlüssel müssen bei gleicher Installation nicht neu eingegeben werden. Etsy erhält ausschließlich Lesezugriffe; die angebotenen Mengen werden nie überschrieben.

## So nutzt du das Lager

1. Produkte laden lassen. Aktive, ausverkaufte, inaktive, abgelaufene und Entwurfs-Listings werden eingelesen; entfernte bereits bekannte Produkte bleiben als solche erhalten.
2. Varianten öffnen und einmal **Zählen** wählen. Tatsächliche fertige Stücke inklusive reservierter / gepackter Ware erfassen. Unbekannt wird niemals als null angenommen. Die Einheit ist die Etsy-Verkaufseinheit: ein 2er-Set zählt als ein Set, nicht zwei einzelne Stücke.
3. **− / +** korrigiert den echten Bestand. Auf die Zahl tippen erlaubt die Direkteingabe. Neu sortiert wird erst nach fünf Sekunden Bedienpause.
4. **Im Druck** erfasst die gestartete Menge. **Fertig** bucht die erfolgreiche Menge ins Lager. **Abbruch** entfernt fehlgeschlagene Stücke nur aus der Druckmenge. Es wird kein Drucker ferngesteuert.
5. Offene bezahlte Bestellungen reservieren Bestand. Neu erkannter Versand bereits beobachteter offener Positionen zieht die Stücke genau einmal ab. Historische versandte Bestellungen werden beim ersten Import nicht nachträglich abgebucht. Stornierungen/Erstattungen lösen keine Versandabbuchung aus. Retouren nach Rückerhalt selbst einbuchen. Bestandskorrekturen dürfen den automatischen Versandabzug nicht vorwegnehmen.
6. **Rückgängig** nimmt die letzte Bestands-/Druckmengenänderung zurück, solange die Variante inzwischen nicht weiter verändert oder versendet wurde.

## Empfehlungen und Badges

- Karten mit ungedecktem Kundenbedarf bzw. leerem Vorrat zuerst (rot), danach Nachfüllbedarf (gelb), ungezählte Varianten, ausreichend versorgte Produkte (grün).
- Vorschlag = **offene Bestellmenge + Zielvorrat − gezählter Bestand − im Druck**, mindestens null.
- Zielvorrat = aufgerundeter höherer Tagesdurchschnitt aus 7 bzw. 30 Tagen × Vorratstage (anfangs 7), mindestens der je Variante eingestellte Mindestbestand (anfangs 2).
- Reichweite verwendet nur frei verfügbare fertige Ware; „Im Druck“ reduziert die Nachdruckmenge, nicht die sofortige Verfügbarkeit.
- **Nur auf Bestellung**: manuell pro Produkt. Keine Vorratsempfehlung, aber fehlende Kundenmengen bleiben sichtbar.
- **Bestseller**: mindestens fünf verkaufte Verkaufseinheiten in 30 Tagen und unter den obersten 20 % der geladenen Produkte nach Absatz (aufgerundet, mindestens ein Platz). Die Berechnung zählt offene bezahlte und versandte Verkäufe; Erstattungen und unklare Zahlungen bleiben ausgeschlossen.
- Beide Badges stehen **untereinander unten rechts**. Alle Angaben zu Verkäufen zählen Stück/Verkaufseinheiten, nicht die Anzahl Bestellungen.
- Inaktive/entfernte Produkte erhalten keine Vorratsempfehlung; offene Kundenmengen bleiben berücksichtigt.

Die Prognose ist eine einfache lokale Rechenregel. Sie erkennt keine zukünftigen Saisonspitzen. Neue Produkte haben zunächst den Mindestbestand als Ziel; bei null Verkäufen wird keine erfundene Reichweite angezeigt. Für individuelle Produkte „Nur auf Bestellung“ aktivieren.

## Daten und Sicherheit

Alle 15 Minuten automatischer Abgleich, zusätzlich manuell. Bei unvollständigem Bestellabruf bleibt der letzte komplette Stand erhalten. Nicht eindeutig zuordenbare Bestellvarianten werden ausdrücklich als zusätzlicher Prüfbedarf angezeigt. Bei fehlender Varianten-Leseberechtigung können aktive Produktbilder und Etsy-Mengen schon erscheinen, die Inventarerfassung wartet auf die Freigabe.

Die lokale SQLite-Datenbank unter `/data/production.sqlite3` enthält Zugangsdaten, Lagerbestand, aggregierbare Bestellpositionen und Änderungen. Keine Kundennamen/Adressen werden durch v0.1 neu gespeichert. Vorherige Daten bleiben in alten Tabellen für einen möglichen Rollback erhalten. Eine vollständige Home-Assistant-App-Sicherung enthält die Daten; der frühere JSON-Export ist entfallen. Keine Zugangsdaten, Datenbanken oder echten Shopdaten gehören nach GitHub.

Zugriff ausschließlich über Home Assistant Ingress. Keine externen Ports, keine externe KI, keine laufenden Dienst-Abos. Bestehende App-Daten bleiben bei einem normalen Update erhalten.

## Entwicklung und Prüfung

Python-Standardbibliothek, SQLite, HTML/CSS/JavaScript. Lokale Tests mit ausschließlich synthetischen Daten:

```sh
python -m unittest discover -s tests -v
python scripts/check_public.py
python -m py_compile print_pulse_druckplaner/app.py
node --check print_pulse_druckplaner/web/app.js
```

Die automatisierten Prüfungen ersetzen keinen echten Test mit deiner Etsy-Freigabe und deiner Home-Assistant-Installation. Nach dem ersten Abgleich eine Bestellung und eine Variante gegen Etsy und das Regal prüfen.


## Privates Umsatzcockpit

Die Umsatz-App bleibt privat und ist die einzige Quelle der angezeigten Umsatz-,
Schwellen- und Prognosewerte. Keine zweite Berechnung aus Etsy-Bestellungen.
Im Google-Apps-Script der Umsatz-App einmal die Funktion
`umHaExportEinrichten` ausführen. Sie erstellt ein separates privates
Tabellenblatt "Kennzahlen" und aktualisiert dessen Zelle A1 alle fünf Minuten.
Die bestehende Oberfläche bleibt unverändert. Die ID des neuen Tabellenblatts
steht in der ausgegebenen URL.

Für den Abruf in Home Assistant einen eigenen Google OAuth-Client und
Refresh-Token mit dem Scope
`https://www.googleapis.com/auth/spreadsheets.readonly` verwenden. Möglichst
ein getrenntes Google-Konto verwenden, dem ausschließlich dieses Kennzahlenblatt
als Betrachter freigegeben wird. Keine öffentlichen Freigaben. Die Daten unter
Statistik > Umsatz-App verbinden lokal hinterlegen; niemals in GitHub oder
öffentlichen Nachrichten. Die Zugangsdaten bleiben in der lokalen Add-on-
Datenbank; der API-Abruf liefert ausschließlich die geprüften Kennzahlen.
Das Cockpit zeigt bei fehlender Verbindung keine erfundenen Nullwerte und
markiert einen alten Datenstand. Der Export ist optional und ohne diese
Einrichtung nicht aktiv.
