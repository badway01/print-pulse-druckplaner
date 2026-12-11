## 0.14.69 – Register inventory transfer source in strict public file allowlist

- Änderungen: Register inventory transfer source in strict public file allowlist.

## 0.14.68 – Neue Rollen erfassen und unbekannte Barcodes lernen

- Neue Farbe und Wareneingang gemeinsam erfassen: Hersteller, Material, Farbe, Stückzahl mit Plus/Minus, Gesamtpreis und Bestandsvorschau. Kataloganlage ohne Wareneingang bleibt unter Weitere Angaben verfügbar.
- Unbekannte Barcodes vorhandener Farbe zuordnen oder beim Anlegen einer neuen Farbe lernen. Artikelcodes zusätzlich zu EAN/GTIN unterstützen.
- Feststehender Aktionsbereich mit sichtbarem Ladezustand, Fehler und bestätigter Buchung. Rechnungsvorschläge für zugeordnete Farben bleiben erhalten.

## 0.14.67 – Druckmanager: kompakter Produktionszettel, Teilmengen und Plattenvorschläge

- Änderungen: Druckmanager: kompakter Produktionszettel, Teilmengen und Plattenvorschläge.

## 0.14.66 – Rechnungsübersicht und sichtbare Speicherbestätigung

- Rechnungshistorie als Einstieg mit Importzeit, gespeicherten Bestelldaten und offenen Zuordnungen; bestehende Rechnungen direkt öffnen.
- Sichtbare Lade-, Erfolgs- und Fehlermeldungen direkt am feststehenden Speicherbutton, Rückkehr zur Übersicht und Schutz vor ungespeicherten Änderungen.
- Rechnungsimport bleibt ohne Lagerbuchung. Neue mobile Bedien- und Funktionstests.

## 0.14.65 – Rechnungsimport ohne Lagerbuchung

- PDF beliebiger Händler lokal archivieren, auch ohne lesbaren Text oder vollständige Farbzuordnung. Unbekannte Angaben bleiben editierbar, Original-PDF bleibt verfügbar.
- Gespeicherte Positionen liefern nach Zuordnung Preisvorschläge bei separater Rollenerfassung. Der Import verändert weder Bestand noch Einkaufspreis; alte Import-Buchungsroute deaktiviert.
- Lieferantenbezogene SKU-Zuordnung, Rechnungshistorie und Schutz vor mehrfachen Preisvorschlägen.

## 0.14.64 – Rechnungsimport-Webdatei freigeben und ntfy-Push nach erfolgreichem HA-Release ergänzen

- Änderungen: Rechnungsimport-Webdatei freigeben und ntfy-Push nach erfolgreichem HA-Release ergänzen.

## 0.14.63 – Etsy-Abfragen entlasten

- Neue und geänderte Bestellungen alle 3 Minuten mit überlappendem Änderungszeitfenster; offene Bestellungen alle 15 Minuten kontrollieren, vollständiger Bestell- und Katalogabgleich täglich.
- Etsy-Verfügbarkeit alle 30 Minuten, Varianten stündlich in Gruppen, Verkaufszähler stündlich. Manuelle Aktualisierung löst keine vollständige Variantenabfrage aus.
- Anfragenzähler für den Druckmanager, langsamere Receipt-Abfragen und gemeinsamer Sperrschutz für Historienimporte. Vorhandene Bestellungen und physische Bestände bleiben geschützt.

## 0.14.62 – Materialbestand: vier klare Unterreiter und kompakte Farbkarten

- Änderungen: Materialbestand: vier klare Unterreiter und kompakte Farbkarten.

## 0.14.61 – Materialbestand: kompakter Wareneingang und direkt sichtbare Farbfilter

- Änderungen: Materialbestand: kompakter Wareneingang und direkt sichtbare Farbfilter.

## 0.14.60 – Schnellere automatische Veröffentlichung: parallele Prüfungen und stabilere Image-Schichten

- Änderungen: Schnellere automatische Veröffentlichung: parallele Prüfungen und stabilere Image-Schichten.

## 0.14.59 – Materialdetails, Händlerhistorie, Gmail-Preisabgleich und schnellere Fotoerkennung

- Änderungen: Materialdetails, Händlerhistorie, Gmail-Preisabgleich und schnellere Fotoerkennung.

## 0.14.58 – Wareneingang: automatische Einkaufspreise und sichere Teillieferungen

- Änderungen: Wareneingang: automatische Einkaufspreise und sichere Teillieferungen.

## 0.14.57 – Materialbestand und Barcode-Wareneingang

- Bestelldaten als bestätigte Positionsliste importieren; automatische Preisübernahme bei eindeutig passender Farbe im Barcode-Wareneingang.
- Teillieferungen bleiben bis zur tatsächlichen Buchung offen. Exakte anteilige Centbeträge, Schutz vor doppelten Importen und Buchungen, manuelle Eingabe bleibt möglich.
- Direkter Gmail-Abgleich benötigt noch eine eigene autorisierte Verbindung; der lokale Datenimport speichert keine E-Mail-Texte.

- Rollen mit iPhone-Kamera, Foto oder manueller EAN erfassen. Lokale Barcode-Zuordnung lernt beim bestätigten Wareneingang; Candy Red ist als verifiziertes Produkt hinterlegt.
- Gesamtpreis für alle Rollen eingeben; Einzelpreis und gleitender Durchschnitt werden intern berechnet, ohne doppelte Buchungen.
- Bambu-Shoplink automatisch ableiten und eindeutige Varianten bei erreichbarem Katalog auflösen; manuelle Links haben Vorrang.
- Nelko-PNG-Etiketten mit funktionsfähigem lokalen QR-Code zur Filamentidentifikation.

- Materialbestand mit gespeicherten Filtern für Sortiment und interne Produktionsfarben; bestehende Farbcodes und Daten bleiben erhalten.
- Automatische interne Kennungen I-001, I-002 usw., separate Spulengewichte, Mindestbestände und manuell ausgewählte Filamentalternativen.
- Farbige Spulenansicht, Einkaufspreise und Shoplinks, dokumentierte Preisentwicklung aus bisherigen Wareneingängen.
- PNG-Etikett für Nelko PM220 mit einstellbaren, gespeicherten Etikettenmaßen und Vorschau.
- Bestehende Verbrauchsprognose und Historienzuordnung werden weiterverwendet; keine automatische Materialsubstitution.

## 0.14.56 – Moderne Modellfilter und gemeinsame Druckmodelle

- Zeitraum und Sortierung über direkte Auswahlbuttons, sofortige Umsortierung und gespeicherte Auswahl pro Browser.
- Sichtbarer Historienabgleich mit Fortschrittsanzeige, bestätigtem Ergebnis und Anzahl zugeordneter/offener Drucke.
- Identische konkrete Modellausführungen aus verschiedenen Bestellungen lassen sich im Druckmanager ausdrücklich verknüpfen und wieder trennen. Beide Mengen und ursprüngliche Bestellpositionen bleiben erhalten; gemeinsame iCloud-Dateien werden angeboten. Unterschiedliche bekannte Farben und Teile derselben Bestellposition werden nicht automatisch zusammengeführt.
- Keine automatische rückwirkende Zusammenlegung von Druckstatistik, Materialprofilen oder Lagerbeständen. Vorgefertigtes ARM64-Image und vollständige Sicherheitsprüfung bleiben unverändert.

## 0.14.55 – Automatische Modellzuordnung und Änderungsprotokoll

- Modellstatistik gleicht erfolgreiche Cloud-Drucke zusätzlich mit gespeicherten Masterdateien und eindeutigen Modellnamen ab, auch wenn noch kein iCloud-Link hinterlegt ist.
- Namensbasierte Treffer werden separat gekennzeichnet und dienen ausschließlich der Modellstatistik; keine automatische Stückzahl, Materialbuchung oder Auftragsänderung. Mehrdeutige Namen bleiben offen.
- Meistgedruckt und Zuletzt gedruckt berücksichtigen den ausgewählten Zeitraum; fehlende Zuordnungen werden nicht als nachgewiesene Druckzahlen behandelt.
- Ausführliche Änderungsprotokolle für jede Freigabe; fehlende Beschreibungen der Versionen 0.14.52 bis 0.14.54 nachgetragen. Die schnelle ARM64-Update-Methode bleibt erhalten.

## 0.14.54 – Lernende Materialprofile

- Eindeutige erfolgreiche Cloud-Drucke mit bekannter Plattengröße und Materialzuordnung liefern Stückgewichte pro Modell und Bauteil.
- Etsy-Varianten und erlernte Gewichte fließen in die Filament-Einkaufsprognose ein; unvollständige Profile bleiben Schätzungen.
- Erlernte Materialwerte in den Modelldetails, keine automatische Lagerbuchung.

## 0.14.53 – Kompakter Druckmanager

- Gleich hohe Karten mit Versandgruppen, Priorität, Farbanzeige und einheitlichen grünen Aktionen.
- Direkte iCloud-Dateilinks aus der Modellbibliothek; bei mehreren Dateien Auswahl der Datei statt des Druckers. Optionale Mengenangabe und manuelle Druckstartmeldung im Mehr-Menü.
- Verbesserte Rückmeldung beim Ignorieren und Wiederaktivieren von Filamentfarben.

## 0.14.52 – Bereinigung, Stromkosten und Umsatzcockpit

- Einheitliche Stromkosten für alle Geräte, Zeiträume und Gerätegruppen anhand des jeweils gültigen Tarifs. Verbrauch aus Leistungsmessungen bleibt als Schätzung gekennzeichnet.
- Filamentstatistik im Filamentreiter, reversible ignorierte Farben und vorbereitete private Umsatz-App-Anbindung mit zwei Anzeigen im Statistikreiter.
- Nicht mehr benötigte Altlasten bereinigt; vorgefertigtes, geprüftes ARM64-Image ermöglicht Updates ohne lokalen Docker-Build.

## 0.14.51 – Startfehler behoben

- Korrigiert einen Syntaxfehler in der neuen Dateinamen-Zuordnung. Bestehende Daten und die Modellansicht bleiben unverändert.

## 0.14.50 – Kompakte Modelle und Dateierkennung

- Quadratische Produktbilder, direkte Dateibuttons, separates Detailfenster und Dateilink-Eingabe am Modell. Druckertyp aus dem iCloud-Dateinamen; H2D und P1S für beide Geräte. Manuelle Auswahl bei unbekannten Namen.
- Modellstatistik erkennt eindeutige erfolgreiche Cloud-Aufträge anhand gespeicherter Dateinamen und kompatibler Drucker rückwirkend. Manuelle Zuordnungen haben Vorrang. Keine automatische Stückzahl, Lagerbuchung oder Auftragsänderung. Aktualisieren stößt Cloud-Abgleich unter Beachtung der vorhandenen Abrufgrenzen an.

## 0.14.49 – Raumklima mit deutscher Ampelbewertung

- Dezente grüne, gelbe und rote Karten mit Gut, Warnung oder Schlecht; fehlende oder nicht passend skalierte Werte bleiben grau. Temperatur und Luftfeuchte berücksichtigen beide Richtungen. Ausklappbare Bewertungsgrenzen und Hinweise; keine Sicherheitsfreigabe und keine automatischen Schaltaktionen.

## 0.14.48 – Raumklima direkt in der Druckerfarm

- Panda-Sensoren als kompakte Übersicht unter den drei Strombalken und vor den Druckerkarten. Kein zusätzlicher Hauptreiter. Verlauf öffnet sich beim Antippen eines Sensors oder über die aufklappbare Verlaufsanzeige.
- Sicherheitsprüfung: die zwei neuen Raumklima-Quelldateien in der expliziten Dateiliste ergänzt. Keine Änderungen an Stromüberwachung, Druckersteuerung oder Bestelldaten.

## 0.14.47 – Raumklima neben Strom

- Neuer Reiter Raumklima mit acht Panda Sense Pro Messwerten, automatischer Aktualisierung und HA-Verlauf für 24 Stunden, 7 oder 30 Tage. Keine Änderungen an der Stromüberwachung, keine neue Datenbank und keine automatischen Warnungen oder Schaltaktionen.
- Eindeutige MQTT-Sensoren werden automatisch erkannt; fehlende oder mehrdeutige Sensoren werden nicht geraten.

## 0.14.46 – Produktionsbestätigung, Modelllinks und Strom direkt

- Repariert die SQLite-Abfrage für Produktions- und Modellhistorie. Bestandsbestätigung bleibt bei optionalen Historienfehlern verfügbar.
- Haben wir genug bestätigt den Bedarf sofort. Freiwillige Stückzahl separat erfassbar; Teilmengen bleiben offen und Überschuss wird nur dokumentiert.
- Modellname öffnet passende iCloud-Dateien direkt, ohne verpflichtende Druckerauswahl.
- Offline-, nicht verbundene und unklare Druckerkarten zeigen Shelly-Bedienung bzw. Zuordnung. Bekannte eindeutige physische Zuordnungen bleiben nutzbar.
- Strom öffnet direkt den vorhandenen Live-Monitor; Einstellungen darunter aufklappbar.

## 0.14.45 – Lernende Modellbibliothek

- Modelle an zweiter Stelle; standardmäßig nach bestätigten erfolgreichen Cloud-Druckaufträgen sortiert, mit Zeitraum- und Sortierwahl.
- Modellstatistik mit bestätigten Stückzahlen, durchschnittlicher Druckzeit, Filament und Druckerhistorie; keine Druckerbindung.
- Gemeinsame, editierbare Erfahrungsnotizen je Modell (Bewährt, Problem, Verbesserung, Allgemein), optional mit Druckerbezug. Bestehende iCloud- und 3MF-Verknüpfungen bleiben erhalten.
- Korrektur des öffentlichen Sicherheitsscans für eine technische Integer-Grenze aus 0.14.44.


## 0.14.44 – Zentraler Druckmanager

- Druckmanager: zentraler Bestellbedarf vor freier Druckerauswahl; A1/A1 Mini separat als Zusatzdrucker.
- Gemeinsamer Produktionsstand mit Teilmengen, vorhandenen Teilen, manueller Fertigmeldung und Rücknahme; keine automatische Lagerbuchung.
- Bestehende Bambu-Cloud-Historie als Lernbasis: bestätigte Datei-/Farb-/Druckerzuordnungen, Stückzahlen und erfolgreiche Drucke; eindeutige Treffer können bestätigte Produktionsaufträge abschließen.
- Cloud-Abgleich alle 15 Minuten, bestehende Abrufbegrenzung und Fehlerbehandlung bleiben erhalten.


## 0.14.43 – Shelly-Zuordnung für alle Druckerkarten

- Einschaltbutton berücksichtigt zusätzlich die bereits bekannten Shelly-IDs sowie exakt aus den zugeordneten Sensoren ermittelte umbenannte Schalter. Explizite Zuordnungen bleiben vorrangig; widersprüchliche, doppelte oder nicht erreichbare Zuordnungen werden nicht geschaltet. Offline-Karten ohne erreichbaren Shelly zeigen einen deaktivierten Hinweis statt eines fehlenden Buttons.

## 0.14.42 – Drucker direkt einschalten

- Offline-Druckerkarten erhalten bei eindeutig zugeordnetem, ausgeschaltetem Shelly einen grünen Einschaltbutton. Startanzeige bis zur Online-Rückmeldung (maximal 90 Sekunden); bei eingeschaltetem Shelly ohne Druckerverbindung erscheint „Keine Verbindung“. Nur manuelles Einschalten, keine Ausschalt- oder automatische Druckfunktion. Bestehende Kamera- und Leistungsansicht bleibt erhalten.

## 0.14.41 – Druckmanager, Modelle und vereinfachte Druckerfarm

- Druckmanager ist die Startseite. Reihenfolge: Druckmanager, Drucker, Filament, Statistik, Modelle, Strom. Separate Kamerasicherheitsansicht, doppelte Themenwahl und zusätzliche Detailansicht in der Farm ausgeblendet. Einzelne Druckerkarten öffnen weiterhin Kamera und Details; Strombalken bleiben.
- Neue Modellbibliothek mit Etsy-Produktbildern, iCloud-Verknüpfungen und vorhandenen 3MF-Dateien. Dateilinks pro Modell/Bauteil/Variante und mehrere Drucker in einer atomaren Speicherung hinterlegen; Slicer, Stückzahl je Platte und Dauer optional zentral speichern. Bestehende Links und Dateien bleiben erhalten. iCloud öffnet die Freigabe, nicht automatisch den Slicer; gespeicherte 3MFs können weiterhin mit dem installierten Mac-Helfer geöffnet werden.
- Hinterlegte Plattengrößen werden für Verkaufsempfehlungen verwendet; offene Bedarfe bleiben unverändert und abweichende Plattengrößen werden angezeigt. Keine automatische Druckersteuerung.

## 0.14.40 – Strom- und Temperaturbalken in der Druckerfarm

- Kompakte Live-Balken für Gesamtleistung, Stromsumme und wärmsten Shelly oberhalb der Druckerkarten. Bestehende Watt- und Ampere-Warnschwellen; Temperaturwarnung ab 55 °C, hoher Bereich ab 75 °C. Messabdeckung und berechnete Ersatzwerte sind gekennzeichnet. Die bestehende Drucker-API liefert die Daten ohne zusätzliche historische Datenbankabfrage.
- A1/A1 mini nicht mehr in der aktiven Karten- und Kameraübersicht. Historie, gespeicherte Zuordnungen und Strommonitor-Konfiguration bleiben erhalten.

## 0.14.39 – Datenbanksperren entschärft

- Etsy und Bambu: begrenzte Wiederholungen ausschließlich für isolierte, zurückgerollte Datenbanktransaktionen; verständliche Hinweise statt roher SQLite-Meldung. Manuelle Bestandsbuchungen werden nicht automatisch wiederholt.
- Druckfarm: HA-Netzwerkabruf vor der Schreibtransaktion. 3MF-Übersicht gibt die Schreibsperre zwischen Cache-Einträgen frei. Der automatische Etsy-Abgleich bleibt auch nach vorübergehenden Fehlern aktiv. Keine Datenbankmigration oder Bestandsänderung.

## 0.14.38 – Druckplanung auch offline und automatische Filamentprognose

- Reiter Produktion heißt Druckplanung. Empfehlungen sind auch für ausgeschaltete oder nicht erreichbare Drucker sichtbar; Status und Datenalter bleiben gekennzeichnet. Bei gleicher Eignung werden verfügbare Drucker bevorzugt. Keine automatische Druckersteuerung.
- Filament: automatische Prognose beim Öffnen des Reiters direkt unter der Druckhistorie, wählbare Reichweite und geschätzte Lieferzeit, 7/14/30-Tage-Verbrauch, offene Bestellungen, Einkaufsliste und Lieferungen; 15 % Reserve. Explizites Hinzufügen zur Einkaufsliste.
- Mehrere Cloud-Farbcodes je Lagerfarbe sichtbar. Wechselnde Farbcodes lassen sich von der pauschalen Zuordnung ausnehmen; Einzelkorrekturen je Druck und Farb-/Materialcode bleiben nach Cloud-Synchronisation erhalten und wirken in Statistik und Prognose. Kein automatischer Bestandsabzug.

## 0.14.37 – Gemeinsame Filament-Statistik und Farbzuordnung

- Druckhistorie, Cloud-Anmeldung, manueller Abgleich und Farbzuordnungen ganz oben im Filament-Reiter. Die Statistik verwendet direkt die gespeicherten Bambu-Drucke, kombiniert mit tatsächlichen Wareneingängen und Leerbuchungen. Einheitlicher Zeitraum Heute, 7 Tage, 30 Tage, Jahr und Gesamt. Manuelle Druckzähler bleiben erhalten, werden aber bei Cloud-Nutzung nicht doppelt addiert.
- Farben anhand von Material und HEX erkennen, ähnliche Lagerfarben vorschlagen und einmalig bestätigen. Gespeicherte Zuordnungen sind editierbar, wirken rückwirkend und bei neuen Drucken in Statistik, Filamentlager und Einkauf. Unbekannte Gramm bleiben im Gesamtverbrauch. Farbkreise werden ohne blockierte Inline-Stile dargestellt. Historische Kosten sind Schätzungen mit aktuellem GLD; Lagerbestände werden nicht automatisch verändert.

## 0.14.36 – Bambu-Druckhistorie und Filamentbedarf

- Statistik: Bambu-Cloud-Druckhistorie mit einmaliger Anmeldung per E-Mail-Code oder lokal hinterlegtem Cloud-Zugang, täglichem Abgleich und manuellem Abruf. Eindeutige Job-ID verhindert doppelte Cloud-Einträge. Farben, Material, erfolgreiche/abgebrochene Drucke und geschätzte Lagerreichweite; Cloud-Verbrauch getrennt von manuellen Druckbuchungen.
- Einkauf: eindeutig zuordenbare Cloud-Farbverbräuche ergänzen die Etsy-Prognose nach mindestens sieben Tagen zeitlicher Abdeckung, ohne beide Schätzungen zu addieren. Verbrauch der letzten 7 Tage auch direkt je Filamentfarbe. Keine automatische Bestandsänderung. Nicht eindeutige Farben bleiben offen; fehlgeschlagene Drucke ohne Vollverbrauch. Cloud-Schnittstelle inoffiziell, Live-Zugang erforderlich; U1 nicht enthalten.

## 0.14.35 – Zentrale iCloud-Dateiverwaltung

- Einstellungen → iCloud-Dateien verwalten: Links unabhängig von Druckempfehlungen anlegen, suchen, öffnen, bearbeiten und löschen. Auch über Produktion → Einstellungen erreichbar. Die Daten bleiben zentral im Add-on; keine Dateien werden verschoben oder gelöscht.
- Gemeinsame Links je Bauteil bzw. Modell für alle Farben/Varianten sowie für P1S Old + New sind ausdrücklich auswählbar. Exakte Zuordnungen haben Vorrang vor gemeinsamen Links. Bestehende Zuordnungen bleiben erhalten. Gemeinsame Links sind eine bestätigte Dateizuordnung, keine automatische Prüfung des Druckprofils.

## 0.14.34 – Einfache Druckempfehlungen und iCloud-Dateilinks

- Je Drucker nur Status, Fortschritt, Restzeit und eine nächste Empfehlung mit Verkaufszahlen. Keine manuelle Zuordnung laufender Drucke und keine Testbuchungen auf der Produktionsseite. Empfehlungen entstehen unabhängig von Masterdateien; unbestätigte Druckereignung und geschätzte Mengen werden gekennzeichnet. Offene Aufträge zuerst, sonst Verkaufstrends. Keine automatische Bestands- oder Druckersteuerung.
- iCloud-Drive-Freigabelinks pro Modell/Bauteil, Farbe bzw. Variante und Drucker direkt an der Empfehlung hinterlegen. Zentral im Add-on gespeichert; nur Apple-HTTPS-Links erlaubt. Kein Abruf der Datei durch HA. Bestehende Masterdateien bleiben erhalten. „Haben wir genug“ blendet lokal bis zum nächsten Tag aus; „Andere Empfehlung“ wählt eine Alternative für den Drucker.

## 0.14.33 – Druckertool auf das Wesentliche reduziert

- Fünf Hauptreiter: Drucker (Startseite), Produktion, Filament, Strom, Statistik. Bisherige Daten und Ansichten bleiben intern erhalten; Modelle/3MF sind über Einstellungen erreichbar. Strom erhält einen eigenen Reiter.
- Produktion zeigt nur aktuelle und nächste Druckaufträge je aktivem Drucker (ohne A1/A1 mini). Bestellkarten entfallen; offene Zuordnungen sind eingeklappt erreichbar. Verkaufsbasierte Plattenvorschläge nutzen echte variantengenaue Etsy-Verkaufsmengen der letzten 24 Stunden, 3, 7 und 30 Tage sowie eindeutig passende Masterdateien. Auftragsbedarf hat Vorrang. Vorschläge sind keine gemessenen Bestandslücken, keine automatische Druckersteuerung. Heute nicht benötigte Vorschläge lassen sich lokal ausblenden.

## 0.14.32 – Kompakte Bestellkarten im Test Management

- Pro Bestellung wird zunächst nur die erste offene Position angezeigt. Weitere Positionen lassen sich pro Karte ein- und ausklappen; der Zustand bleibt beim Datenabgleich erhalten.
- Karten werden nicht mehr auf die Höhe der längsten Bestellung gestreckt. Zusatzpositionen erhalten einen begrenzten, scrollbareren Bereich; Etsy- und Detailaktionen bleiben erhalten. Produktionsbedarf und Planungslogik berücksichtigen weiterhin alle Positionen.

## 0.14.31 – Test Management im neuen Design

- Warme neutrale Flächen, kontrastreiche blaue Akzente, Kennzahlen, große seitlich scrollbare Bestellkarten, Druckplan mit Druckerbildern und Fortschritt, kompakte Live-Datenquellen und Produktionsbedarf. Bestehende Navigation bleibt auf kleinen Bildschirmen erhalten; Desktop mit seitlicher Navigation im Test-Reiter.
- Groß ansehen öffnet die konkrete Etsy-Bestellnummer im Verkäuferbereich. Test-Bestelldetails und Prüfen-Dialoge zeigen Varianten, Warnungen und passende Masterdateien. Vorhandene Teile können ausschließlich im lokalen Test bestätigt werden. Planungsregeln im Dialog.
- Numerische Farbpräfixe werden beim Vergleich von Bauteilfarben berücksichtigt. Echte Farbkonflikte bleiben prüfpflichtig. Keine Änderungen an produktiven Bestellbuchungen.

## 0.14.30 – Bestellungen und SQLite-Stromabfrage repariert

- Namenskonflikt in `do_GET` behoben: Die lokale Verbrauchsübersicht verdeckte die Funktion für Bestellungen und Produkte. `/api/status` ruft wieder die korrekte Funktion auf.
- Stromtabellen werden beim Start initialisiert. Der normale Abruf des Gesamt-Wattpeaks liest nur noch den vorhandenen Wert; die historische Übernahme findet nur bei fehlendem Peak statt. Der Messsampler reserviert die SQLite-Schreibtransaktion vor seinen Lesezugriffen. Daten, Historie und Resetprotokolle bleiben erhalten.
- Regressionstests für Bestellabruf und Peak-Lesezugriff bei paralleler Schreibtransaktion ergänzt.

## 0.14.29 – Test Management: robuste Datenabfrage

- Bereits geladene Bestellungen werden als Zwischenstand gezeigt; die Datenquellen werden nacheinander aktualisiert und einzeln dargestellt. Doppelte laufende GET-Anfragen werden zusammengefasst. Reguläre Status- und Druckerpolls sowie die versteckte Stromkarte pausieren im Test-Reiter.
- Bei einer fehlgeschlagenen Datenquelle bleibt die Oberfläche nutzbar; keine Druckempfehlung aus unbestätigten Bestell-, Drucker- oder Masterdaten. Fehler beim Bestellabruf werden im Add-on protokolliert und als JSON-Fehler gemeldet statt die Verbindung abzubrechen. Keine Datenmigration oder Änderung der Produktionsbuchungen.

## 0.14.28 – Visuelle Lastspitzen pro Gerät

- Aktuelle Watt- und Ampere-Zellen mit gerätebezogenen Beobachtungsfarben und Pfeil für gemessene Anstiege. Kurzzeit-Peak 60 s per Tooltip/Antippen sichtbar, aktueller Messwert bleibt unverändert. Berechnete Stromwerte bleiben neutral und mit ≈ gekennzeichnet. Bestehende 15-s-Abfrage, keine zusätzliche Spalte und keine automatische Abschaltung.

## 0.14.27 – Temperatur in der Geräteübersicht

- Aktuelle interne Shelly-Temperatur direkt nach Stromstärke in der Geräteübersicht, mit bestehenden Temperaturfarben und Strich für fehlende Werte. Alle bisherigen Spalten bleiben erhalten.

## 0.14.26 – Peak-Kompatibilität und Migrationsprüfung

- Direkt gemessene Teilpeaks von 0 A bleiben mit Messabdeckung gültig; fehlende Gesamtlast wird nicht als Null dargestellt. Regressionstest zur H2D-No1-Migration und neuen Shelly-Zuordnung.

## 0.14.25 – H2D No1 und stabile Live-Anzeige

- H2D No1: logische Druckerbezeichnung vereinheitlicht, bestehende Druckerbindungen, 3MF-Datei-IDs, Dateipfade und Produktionshistorie bleiben erhalten. Eindeutige neue Shelly-Zuordnung nach HA-Entitäten; alter Messpunkt bleibt historisch separat.
- Kurze Live-Ausfälle: letzte gültige Werte maximal 60 Sekunden als veraltet, Wiederholungsversuch nach 3 Sekunden, danach keine aktuellen Werte statt falscher Null. Serverprotokoll und einmalige ntfy-Warnung nach 120 Sekunden ohne verwertbare Leistung/Strom. Keine Schutzabschaltung.

## 0.14.24 – Shelly-Temperaturstatus und Diagnose

- Dritter Lastbalken: höchste erfasste interne Shelly-Temperatur mit Messabdeckung. 55/65/75/85 °C als vorsorgliche Beobachtungsschwellen; echte Shelly-Überhitzungsmeldungen bleiben kritisch. Keine automatische Abschaltung.
- Aufklappbare Diagnose aller aktiven Geräte, Temperatur, Ø/Peak, WLAN, Betriebszeit, beobachtete Neustarts. 5-Minuten-Temperaturhistorie bis 30 Tage mit Druckphase, Leistung und direkt gemessenem Strom; Peak-Reset ohne Verlaufsverlust. Aufzeichnung ab Update. ntfy bei 75/85 °C über bestehendes Topic, Wiederbewaffnung nach Abkühlung unter 70 °C.

## 0.14.23 – Verbrauchsstatistik und Geräteübersicht

- Geräteübersicht: statt letztem Druckpreis und kumuliertem Energiezähler jetzt Ø A (24 h) und geschätzte kWh heute. Peak-Tooltips mit Zeit und verfügbarer Druckphase. Gesamtzähler und optionaler Shelly-Temperaturwert in Gerätedetails. Aufklappbare Drucker-Verbrauchsstatistik heute/Woche/Monat mit tarifbasierten geschätzten Kosten, Messzeit und Balken je Drucker. Keine Hochrechnung von Messlücken. Bestehende Historie, Warnungen und Druckkostenaufzeichnung bleiben erhalten.

## 0.14.22 – Live-Stromwerte in Druckerkarten

- Unter jeder kompakten Druckerkarte Watt und Ampere aus derselben aktiven Shelly-Zuordnung wie in der Stromüberwachung. Dezente grüne Chips bei Messwerten über null, grau bei null/fehlenden Werten, gelb und ≈ bei errechneten Ampere-Ersatzwerten. Auch bei Drucker-Offline werden vorhandene Shelly-Messwerte gezeigt. Keine zusätzlichen HA-Abfragen, keine Schaltaktionen, keine Änderungen an Warnschwellen oder Geräteauswahl.

## 0.14.21 – Wartungsstatus und Farm-Geräte

- Wartung manuell in der Gerätekonfiguration umschaltbar, violetter Status in der Stromübersicht. Verfügbare Messwerte und Schutzmeldungen bleiben aktiv. Einmalige lokale Anpassung der vorhandenen Farm mit H2D No2: A1 nicht mehr aktiv überwachen, alten H2D auf Wartung setzen. Historie und Sensorzuordnungen bleiben erhalten; keine Steckdose wird geschaltet.

## 0.14.20 – Stromübersicht in zwei Spalten

- Vier gleich große dynamisch eingefärbte Live-Karten; Strompeak mit Reset direkt im Laststatus. Gerätetabelle über volle Breite; Shelly-Schutzstatus und Verlauf darunter gleich breit. Weitere Kennzahlen, Tarife, Resetprotokoll und CSV-Export am Ende aufklappbar. Mess- und Schutzlogik unverändert.

## 0.14.19 – Laststatus und gemessener Strompeak

- Lastfarben richten sich nach erfasster Last; fehlende oder unzugeordnete Messpunkte bleiben separat sichtbar. Keine Messwerte bleiben grau, aktive Shelly-Fehler und Grenzwertüberschreitungen bleiben rot/gelb.
- Gesamt-Strompeak speichert ab Update die Summe direkt gemessener Shelly-Ströme auch bei fehlenden Geräten, mit Zeit und Messpunktanzahl. Keine Schätzwerte, kein rückwirkendes Auffüllen. Reset, Historie, 24-h-Durchschnitt und Schutzlogik unverändert.

## 0.14.18 – Laststatus etwas höher

- Nur im Kompaktmodus mehr vertikaler Abstand und Höhe für Watt- und Ampere-Laststatus. Restliche Darstellung und Messlogik unverändert.

## 0.14.17 – Kompaktere Stromübersicht

- Kompaktmodus ab 700 px unabhängig von der Ausrichtung, standardmäßig aktiv (gespeicherte Wahl bleibt erhalten). Flachere Lastbalken, Gruppen und Gerätezeilen; alle Messwerte, Warnhinweise und Schutzfunktionen bleiben erhalten. Geräteübersicht bei schmaleren Fenstern über die volle Breite, Schutzstatus und Verlauf darunter nebeneinander.

## 0.14.16 – Druckstrom-Prüffälle

- Gezielte Tests für vollständige Drucke, Abbruch, Zählerwechsel, Messlücken, Tarifwechsel und unveränderte gespeicherte Kosten. Doppelt zugeordnete Energiezähler liefern keinen Druckpreis. Tarifanzeige bei Verbindungsverlust als nicht aktuell gekennzeichnet.

## 0.14.15 – Tablet-Kompaktmodus und Druckstromkosten

- Kompaktmodus für Querformat, pro Browser gespeichert; bestehende Lastbalken, Geräte, Schutzstatus, Historie und Reset bleiben erhalten.
- Neue Spalte Letzter Druck: Kosten aus kumulativen kWh-Zählern zwischen beobachtetem Druckstart und erfolgreichem Ende, inkl. Vorbereitung/Pause. Lücken, Zählerwechsel und unvollständige Starts liefern keinen erfundenen Preis. Kosten und verwendete Tarife dauerhaft gespeichert.
- Editierbare Arbeitspreise ab 2026 und 2027, automatischer Wechsel nach Europe/Berlin, zeitanteilige Zuordnung eines Zählerintervalls am Tarifwechsel. Summen abgeschlossener Aufträge heute/Woche/Monat. Keine rückwirkende Schätzung und kein Grundpreis. Bestehende Kalkulator-Einstellungen unverändert.

## 0.14.14 – Test Management: unabhängige Produktionsplanung

- Separater Reiter mit echten Bestellungen, Mengenprüfung, Modell-/Bauteilzuordnungen, sieben HA-Druckern, Plan und direkter 3MF-Öffnung. Keine Bestell-, Lager- oder Druckersteuerungs-Schreibzugriffe. Testregeln und Rückmeldungen lokal im Browser.
- Eindeutige Setgrößen werden zusätzlich geprüft; unklare Varianten, Farbkonflikte und fehlende oder unbestätigte Masterdateien werden nicht als sichere Druckaufträge behandelt. Chargengröße und Druckzeit aus vorhandener 3MF; keine lineare Schätzung. Laufende Aufträge nur nach ausdrücklicher Zuordnung, kein automatisches Fertigbuchen.

## 0.14.13 – Druckerfarm: Einzelansicht und Sicherheit

- Umschaltung Meine Drucker / Sicherheit mit kompakten Karten, separater Einzelansicht, Kameraübersicht und Hell-/Dunkel-/Auto-Umschaltung. Vorhandene Kameraentitäten werden im angemeldeten HA-Frontend gelesen; Vorschau nur über gleichursprüngliche HA-Kamera-Proxy-URLs, Live-/Steuerdialog über HA. Keine Tokenkopie und keine neuen Freigaben.
- Eindeutige Zuordnung aus bestehender Farm-Konfiguration bzw. Gerätenamen, weitere erkannte Tapo-/Druckerkameras separat. Messwerte und vorhandene Steuerentitäten aus bestehender Konfiguration; fehlende Werte bleiben offen, geschätzte Ampere sind markiert. Bestehende Detailansicht bleibt erreichbar. Keine Änderungen an Bestellungen oder Produktionsdaten.

## 0.14.12 – Kompakte Druckerfarm

- Drucker-Reiter mit kompakten, responsiven Karten im Stil von Bambu Connect: vorhandene lokale Druckerbilder, Status, Bett-Temperatur, Fortschritt, Schichten, Restzeit und aktuelle Datei, soweit verfügbar. Fehlende Bilder erhalten ein neutrales Druckersymbol.
- Druckerdetails per Kartenklick, bisherige HA-Druckerfarm einschließlich Kameras und Sensorzuordnung über Detailansicht erreichbar. Dashboard, Strommessung, Druckersteuerung und Datenbank unverändert.

## 0.14.11 – Navigation verschlankt: Rechner ausgeblendet

- Rechner aus der oberen Navigation entfernt. Die bestehende Kostenberechnung, Produktdaten und übrige Bereiche bleiben unverändert. Keine Datenmigration.

## 0.14.10 – Dynamische Statusfarben der Stromkarten

- Gesamtleistung und Stromsumme übernehmen unabhängig den bestehenden Laststatus. Dezente Rahmen und Tönungen in Hell/Dunkel; nicht überwachte Geräte bleiben als Hinweis sichtbar. Fehlende zugeordnete Messwerte und Verbindungsfehler erhalten keine grüne Entwarnung.
- Strompeak zeigt die Einstufung des historischen Werts, nicht der aktuellen Last. Gruppen zeigen den jeweils höheren Laststatus, bei unvollständiger Erfassung neutral. Grenzwerte, Messung und Reset unverändert.

## 0.14.9 – ESP32 Strommonitor

- Bestehender HA-Widget-Sensor publiziert alle 15 Sekunden einen kompakten, schreibgeschützten Datenstrom für ESPHome: Watt, Stromsumme, Abdeckung, Grenzwerte, gespeicherter Max-A-Wert, 24h-Mittelwert und alle Geräte mit Status. Keine zusätzlichen Ports, keine Änderungen an Messung oder Reset.

## 0.14.8 – Kompakte Stromüberwachung

- Drei dauerhaft sichtbare Live-Kennzahlen: Gesamtleistung, Stromsumme und Strompeak gesamt inklusive bestehendem Reset.
- Sechs weitere Kennzahlen in einem standardmäßig geschlossenen, tastaturbedienbaren Aufklappbereich. Alle Messwerte und vorhandenen IDs bleiben erhalten und aktualisieren sich weiterhin.
- Drucker gesamt, Sonstige gesamt, Lastbalken, Geräteübersicht und Historie bleiben außerhalb des Aufklappbereichs unverändert. Keine Änderung an Messung, Warnschwellen oder Reset-Logik.

## 0.14.7 – Geräteanalyse für alle Verbraucher und gemeinsame Peak-Resets

- PC, Kühlschrank und Werkstatt Zubehör öffnen dieselbe Geräteanalyse mit Verbrauch, Durchschnitt, Verlauf, Lastanalyse, Shelly-Spannung/Frequenz und Fehlersensoren. Verbrauch und Kosten aus vorhandenen Messungen, Tarif aus der Farm-Konfiguration; Laststarts sind ausdrücklich Schätzungen anhand der gemessenen Gesamtleistung und erst ab neuer Detailerfassung verfügbar.
- Geräteübersicht zeigt Max W und Max A. Detailkarten verwenden dieselben seit Reset gespeicherten Maxima; die Zeitraumauswahl gilt für die historische Auswertung. Alte Detail-Reset-Protokolle bleiben erhalten, die bisher getrennten Kartenwerte werden ab jetzt durch die gemeinsamen Hauptübersicht-Werte ersetzt.
- Einzelreset betrifft nur gewählte Messgröße und Gerät, nicht Gesamtpeak oder andere Geräte. Globaler Max-A-Reset lässt Watt-Maxima bestehen. Separate Ersatzstrom-Maxima werden einmalig aus alten Watt-Maxima übernommen; Rohdaten, CSV-Historie und Audit bleiben erhalten.

## 0.14.6 – Kühlschrank und Werkstatt Zubehör automatisch zuordnen

- Einmalige lokale Einrichtung der bestätigten Verbraucher PC, Kühlschrank und Werkstatt Zubehör anhand eindeutiger HA-Entitäten. Leistung, direkt gemessene Stromstärke, Energie, Schaltstatus und Fehlersensoren werden ohne manuelle Auswahl zugeordnet.
- Bestehende gleichnamige Einträge werden ergänzt und für die Überwachung aktiviert; andere Geräte, Einstellungen und Messhistorie bleiben unverändert. Mehrdeutige oder widersprüchliche Zuordnungen werden nicht übernommen.
- Keine Schaltbefehle, keine automatische Abschaltung, keine privaten Hardware-IDs im neuen Quellcode. Die Gesamtlast umfasst alle aktiv überwachten Verbraucher, einschließlich zeitweise angeschlossener Geräte.

## 0.14.5 – Feste Statusgruppen und automatische PC-Einrichtung

- Feste Reihenfolge gemäß Geräteverwaltung innerhalb der Statusgruppen: eingeschaltet/aktiv (einschließlich Aufheizen, Drucken, Bereit), bestätigt aus, nicht zugeordnet, offline/Störung. Wechsel zwischen Druckphasen ändert die Reihenfolge nicht mehr.
- Einmalige lokale PC-Zuordnung bei eindeutigem passenden HA-Profil: Watt, echte Ampere, Energie, Schalter und zugehörige Fehlersensoren. Vorhandener PC-Eintrag wird ergänzt, andere Geräte und Einstellungen bleiben bestehen. Keine private Hardware-ID im Quellcode. Mehrdeutige Zuordnungen werden nicht übernommen.
- Messwerte und Historie bleiben unabhängig von der Anzeige; fehlende Schalterzustände werden ausdrücklich als unbekannt bezeichnet.

## 0.14.4 – Explizite Stromsensoren und umbenannte Geräte

- Geräteverwaltung: optionaler Stromsensor in A/mA, auch bei umbenannten Leistungs- und Schalterentitäten. Automatische Shelly-ID-Erkennung bleibt verfügbar.
- Umbenannte Schalter sind explizit auswählbar (nur Status); passende Problem-Sensoren mit exakt gleichem Entitätspräfix werden zusätzlich berücksichtigt.
- Bestehende Gerätezuordnungen und Historie bleiben erhalten. Keine privaten Entitäts-IDs fest im Code, keine Schaltbefehle.

## 0.14.3 – Aus, Offline und Störung eindeutig unterscheiden

- Shelly-Schalter off → Aus (grau), Drucker nicht erreichbar → Offline (gelb), gemeldeter Druckerfehler → Störung (rot), bereit → blau, laufend → bisherige Produktionsfarben. Nicht zugeordnete Messpunkte neutral grau.
- Fehlende explizite Schalterbindung wird ausschließlich über die exakte Shelly-ID des zugeordneten Leistungssensors aufgelöst. Keine Ableitung aus 0 W, keine Änderungen an gespeicherten Zuordnungen oder Messwerten.
- Bei Verbrauch trotz gemeldetem Aus bleibt der Messwert vollständig sichtbar und wird mit einem Hinweis versehen. Sortierung und Detailstatus berücksichtigen die Unterscheidung; Gesamtlast, Peaks, Warnungen und Historie bleiben erhalten.

## 0.14.2 – Peak-Karten mit Druckaktion und sortierbaren Phasenspitzen

- Watt- und Ampere-Peak zeigen die gespeicherte Phase zum jeweiligen Spitzenzeitpunkt. Neue Messungen bewahren zusätzlich bekannte konkrete HA-Arbeitsschritte (z. B. Heizbett/Düse heizen); alte Daten behalten die allgemeine Phase.
- Phasentabelle nach höchster Watt- oder Ampere-Spitze sortierbar, mit Zeitpunkt und genauer Aktion je Spitze, sofern bekannt. Zeitraum und Reset-Semantik bleiben unverändert.
- Additive SQLite-Erweiterung: keine historischen Daten werden gelöscht; Null bleibt gültig und fehlende Werte bleiben unbekannt. Gesamtlastberechnung, Poll-Frequenz und Warnungen bleiben unverändert.

## 0.14.1 – iPhone-Homescreen-Direktlink

- Stromüberwachung: Schaltfläche „Homescreen“ öffnet den stabilen HA-Panel-Link mit `?pp_view=strom`. Beim Aufruf leitet der Add-on-Einstieg zur bestehenden Live-Stromansicht weiter. HA übernimmt die Anmeldung und Ingress-Sitzung; keine offenen Ports oder gespeicherten Ingress-Tokens.
- Rückkehr zum Druckplaner entfernt den Direktaufruf. Messung, Warnungen und Widget bleiben unverändert.

## 0.14.0 – iPhone-Stromwidget

- Neuer HA-Zustand sensor.print_pulse_strom_widget mit Gesamtleistung, Stromsumme, Druckaktivität, Messabdeckung, Fehlerstatus und Messzeitpunkt.
- Aktualisierung etwa einmal pro Minute in einem separaten Worker; verwendet die vorhandene Messung, ohne die 15-Sekunden-Aufzeichnung, Historie oder Warnschwellen zu verändern.
- Scriptable-Vorlage mit lokaler Keychain-Anmeldung, Zeitstempel, fehlenden Messpunkten und Lastbalken. iOS steuert den tatsächlichen Widget-Refresh. Keine neuen öffentlichen Ports.

## 0.13.99 – Laststatus: zugeordnete Messpunkte verständlich anzeigen

- Gemessene 0 W / 0 A sind gültige Werte, unabhängig vom Druckerstatus. Watt und Ampere werden getrennt anhand der zugeordneten Shelly-Messpunkte bewertet.
- Nicht zugeordnete Geräte erscheinen namentlich als „Nicht überwacht“, statt alle vorhandenen Messwerte als unvollständig darzustellen. Fehlen Werte eines zugeordneten Shellys oder gibt es nur geschätzte Ampere, bleibt die entsprechende Anzeige unvollständig.
- Warnschwellen und Shelly-Störungen behalten Vorrang. Bei nicht überwachten Geräten bleibt die Gesamtkarte neutral; keine Aussage über die tatsächliche vollständige Stromkreislast.
- Messhistorie, Gesamtspitzenwerte und 24-h-Durchschnitt bleiben unverändert.

## 0.13.98 – Drucker und sonstige Verbraucher getrennt anzeigen

- Geräteübersicht mit zwei Gruppen: Drucker und sonstige Verbraucher (PC, Kühlschrank, Laser, Beleuchtung usw.). Die bestehende Live-Sortierung und Statusfarben bleiben innerhalb jeder Gruppe erhalten.
- Zwei kompakte Live-Karten für Watt und Ampere je Gruppe; fehlende Sensoren und geschätzte Stromwerte werden ausdrücklich gekennzeichnet. Null ist ein gültiger Messwert, fehlende Werte bleiben unbekannt.
- Die Gesamtlast, Warnschwellen, Messhistorie und Reset-Funktionen bleiben unverändert. Der Messpunkt-Zähler umfasst nun sämtliche aktiven Geräte. Die vorhandene Geräteverwaltung unterstützt beide Kategorien.
- Keine automatische Zuordnung unbekannter Shellys; neue Verbraucher werden in der Geräteverwaltung mit ihren tatsächlichen HA-Sensoren eingerichtet.

## 0.13.97 – Aktive Drucker automatisch oben

- Geräteübersicht bei jeder Live-Aktualisierung automatisch gruppiert: laufende/vorbereitende Drucker zuerst, weitere eingeschaltete Geräte danach, Offline-/nicht zugeordnete Geräte darunter und ausdrücklich ausgeschaltete Geräte zuletzt. Innerhalb einer Gruppe bleibt die bisherige Reihenfolge stabil. Vor-/Zurück-Navigation der Geräte-Details nutzt dieselbe Sortierung. Fehlermeldungen, Messungen und Schaltfunktionen bleiben unverändert.

## 0.13.96 – Ausgeschaltete Geräte optisch zurücknehmen

- Geräte mit Status „Aus“ erhalten dezenteren Text, weniger Fettdruck und ein abgeblendetes Gerätesymbol. Status und Messwerte bleiben lesbar; Offline- und Störungsanzeigen bleiben unverändert auffällig. Gilt für helles und dunkles Design.

## 0.13.95 – Ampere-Verlauf auch bei fehlenden Shelly-Sensoren

- Das Diagramm zeigt alle tatsächlich gemessenen Stromwerte als Summe, auch wenn einzelne Geräte fehlen. Unvollständige Messsummen sind gestrichelt; Messabdeckung und fehlende Gerätenamen werden angezeigt. Schätzwerte werden nicht in die Kurve eingerechnet.
- Vollständige Stromsummen, 24-h-Durchschnitt und Gesamt-Ampere-Rekord bleiben unverändert streng. Keine Änderung an Warnschwellen oder Schutzfunktionen.
- Ältere vollständige Messungen bleiben sichtbar. Historische Teilmessungen, die nicht im 15-Sekunden-Gesamtverlauf gespeichert wurden, werden nicht erfunden.

## 0.13.94 – H2D No2 als eigener Produktionsdrucker

- H2D No2 in Dashboard, Drucker-Monitor, Farmstatistik, Rechner, 3MF-Zuordnung mit linker/rechter Düse und Produktionsfilter ergänzt.
- Die bisherige H2D-Shelly-Zuordnung wird einmalig auf No2 übertragen, die alte H2D-Zuordnung freigegeben; keine Doppelzählung. Gerätehistorie und Peak-Werte von No2 beginnen getrennt; bestehende Aufzeichnungen bleiben erhalten. Der alte H2D braucht eine separate Leistungszuordnung.
- Binäre Zustände und AMS-Aktivitätsdaten in der No2-Detailkarte. Fehlende Druckstatus-/Temperatur-/AMS-Slot-Sensoren werden nicht erfunden.
- Externe HA-Druckerfarm unverändert; native Zusatzkarte zeigt No2, solange externe Farm ihn nicht enthält. H2D-Auslastungsvergleich statt Kaufempfehlung.

## 0.13.93 – Watt/Ampere-Umschalter im Gesamtverlauf

- Direkt am Leistungsverlauf der Stromüberwachung zwischen Watt (grün) und Ampere (blau) wechseln; Zeitfilter bleibt erhalten. Die zuletzt gewählte Messgröße wird lokal gespeichert.
- Ampere-Verlauf verwendet ausschließlich die bereits gespeicherten vollständigen, direkt gemessenen Shelly-Stromsummen; keine rückwirkende W/230-Schätzung. Fehlende Werte bleiben Lücken.
- Die Achse zeigt die jeweilige Einheit. Die Ampere-Skala zeigt mindestens 0–16 A und wächst bei höheren Messwerten mit.
- Die API liefert die vorhandenen 15-Sekunden-Messwerte beider Größen auch für 24 Stunden ohne Ausdünnung, um kurze Spitzen und tatsächliche Messlücken zu erhalten. CSV-Export, Reset-Funktionen und Grenzwerte bleiben unverändert.

## 0.13.92 – Einzelne Watt- und Ampere-Peaks zurücksetzen (25.11.2026)

- Kleine Reset-Symbole oben rechts auf beiden Peak-Karten der Drucker-Detailansicht. Bestätigung und Rückmeldung je Messgröße und Drucker; neue Spitzen ab der nächsten gültigen Messung.
- Frühere Spitzen, Reset-Zeit und gewählter Zeitraum werden getrennt in SQLite protokolliert und unter „Zurücksetzungen & frühere Spitzen“ angezeigt. Historische Kurven, Phasenstatistiken und Durchschnitte bleiben unverändert.
- Der bisherige globale Max-A-Reset bleibt bestehen und startet auch die Ampere-Detailkarten aller zugeordneten Drucker neu. Einzelne Detail-Resets ändern keine Gesamt-Rekorde, Grenzwerte oder Steckdosen.
- Auch im verdichteten Verlauf werden vor dem Reset liegende Werte des angebrochenen Fünf-Minuten-Intervalls nicht erneut zum Peak.

## 0.13.91 – Anklickbare Drucker-Details mit Druckphasen-Auswertung (25.11.2026)

- Ein Klick auf eine Druckerzeile in der bestehenden Stromüberwachung öffnet ein eigenständiges, responsives Detailfenster; Schließen per X, „Schließen“, Esc oder Klick außerhalb, Wechsel zum nächsten/vorherigen Drucker über Pfeile. Tastaturbedienung mit Tab und Enter/Leertaste. Die Hauptübersicht bleibt erhalten.
- Im Detailfenster: **aktuelle Watt und echte Shelly-Ampere**, Status/aktuelle Phase, **maximale Watt und Ampere im gewählten Zeitraum**, übersichtlicher gemeinsamer Watt-/Ampere-Verlauf und eine Liste erfasster Spitzenwerte **mit Druckphase und Uhrzeit**.
- Filterbare Zeiträume: **1 Stunde, 24 Stunden, 7 Tage und 30 Tage**. Speichert fein aufgelöste 15-Sekunden-Einzelmessungen für 2 Tage und phasenspezifische, kompakte 5-Minuten-Aggregate für 31 Tage in SQLite. Schmale Anzeige mit scrollbar angeordneter Detailtabelle. Lastkurven unterbrechen sichtbar bei Messlücken.
- Neue Phase-Statistik für jeden Drucker: **Ø Watt, Ø Ampere, Watt-Peak, Ampere-Peak und geschätzter kWh-Verbrauch** für „Heizt auf“, „Nivelliert“, „Düse reinigen“, „Kalibriert / prüft“, „Filamentwechsel“, „Druckt“, „Kühlt ab“, „Bereit“, „Aus“ usw. Die Phase wird ausschließlich aus den tatsächlich zugeordneten Home-Assistant-Drucksensoren abgeleitet; unbekannte Phasen bleiben sichtbar „Weitere Phase“ oder „Unbekannt“.
- Die technische Verknüpfung erfolgt streng über den hinterlegten Shelly-Leistungssensor je Gerät. Der Hintergrundsammler ergänzt alle 15 Sekunden den aktuellen HA-Arbeitsschritt; P1S Old/New und A1/A1 mini werden nicht vermischt. Bei ausgeschaltetem Shelly wird „Aus“ statt eines möglicherweise veralteten Druckstatus gespeichert.
- Ein eigener Home-Assistant-Ingress-geschützter, nur lesender API-Endpunkt `/api/tablet-printer-detail` liefert ausschließlich Daten von aktuell aktiven, zugeordneten Druckern. Kein neuer Safari-Tab, keine Schaltfunktion, keine Änderung des Produktionsworkflows.
- **Ab dieser Version:** Die früheren Watt-/Ampere-Historien bleiben unverändert, enthalten aber keine zuverlässige Zuordnung damaliger Messspitzen zu Druckphasen. Sehr kurze Spitzen können zwischen den 15-Sekunden-Messungen unentdeckt bleiben; kWh sind Schätzwerte aus den vorhandenen Stichproben, keine exakte Verbrauchsabrechnung.
- Neue Regressionstests für Phasenklassifikation, isolierte Druckerwerte, Peak-Zeitpunkte, unvollständige Sensorwerte, 1h-/7d-Anzeige und ungültige Sensor-IDs. Die Browseransicht wurde simuliert geprüft, Live-Test in Home Assistant nach Update steht noch aus.

## 0.13.90 – Ø Ampere 24 h und sichtbarer Max-A-Rücksteller (25.11.2026)

- Die Live-Kennzahlen sind als 3×3-Raster angeordnet: oben Gesamtleistung, Watt-Rekord und Messpunkte; darunter direkt nebeneinander **aktuelle Stromsumme**, **Ø Strom 24 Stunden** und **Strompeak gesamt**; unten Watt-Warnung, Watt-kritisch und 16-A-Nennstrom.
- Neue Karte **„Durchschnittsstrom · 24 h“**: Durchschnitt der alle 15 Sekunden erfassten vollständigen summierten realen Shelly-Ampere-Messwerte innerhalb der letzten 24 Stunden. Fehlende Sensorwerte und Watt-/230-V-Schätzwerte werden nicht als 0 A oder als vollständige Strommessung in den Durchschnitt übernommen. Angezeigt wird auch die Anzahl verwertbarer Stichproben.
- Behutsame SQLite-Migration der vorhandenen `pp_power_history` um eine optionale `amps`-Spalte; der bisherige Watt-Verlauf, die längere CSV-Historie und sämtliche Peak-Protokolle bleiben erhalten. Historische Ampere-Durchschnitte entstehen ab diesem Update; vergangene Einzelwerte können nicht nachträglich rekonstruiert werden.
- **„Max A zurücksetzen“** steht jetzt direkt in der oberen Karte **„Strompeak gesamt“** und ist damit ohne Scrollen erreichbar. Der bisherige, unter der Gerätetabelle versteckte Knopf wurde entfernt, um eine doppelte Aktion zu vermeiden.
- Das aufklappbare Protokoll „Zurücksetzungen und frühere Spitzenwerte“ bleibt unter der Geräteübersicht, ebenso die Aufzeichnungen alter Peaks im CSV-Export. Der Peak-Reset verändert den 24-Stunden-Durchschnitt und die längerfristigen Messverläufe **nicht**.
- Responsive Kartengrößen für Desktop/Tablet (3 Spalten) und iPhone (2 Spalten) angepasst. Keine Änderungen an Schaltschwellen oder ntfy-Warnungen.
- Ergänzte Regressionstests für frühere Watt-Historien ohne Ampere-Spalte, fehlende Messdaten, echten 24h-Durchschnitt und Unabhängigkeit von Peak-Resets.

## 0.13.89 – Max A zurücksetzen, bisherige Rekorde dauerhaft erhalten (24.11.2026)

- Neuer Button „Max A zurücksetzen“ in der Geräteübersicht des Tablet-Schutzmonitors. Ein Bestätigungsdialog schützt vor versehentlicher Rücksetzung.
- Der Button startet die aktuelle Spitzenwertmessung für **alle zugeordneten Geräte** und den **Gesamt-Ampere-Peak** neu. Die laufende Watt-/Ampere-Messung und die bestehenden Watt-Gesamtpeakwerte werden nicht zurückgesetzt. Spätestens mit der nächsten regulären 15-Sekunden-Abfrage werden neue Max-A-Werte erfasst.
- **Kein Verlust bisheriger Max-A-Rekorde:** Bei jeder Rücksetzung werden Zeitstempel, Gerätename, Leistungs-/Stromsensor, vorheriger Ampere-Peak und dessen Messzeitpunkt sowie die Herkunft des Werts (Shelly oder berechnet) dauerhaft in `pp_power_peak_reset_log` protokolliert.
- Aufklappbares Protokoll „Zurücksetzungen und frühere Spitzenwerte“ zeigt im Tablet die zuletzt zurückgesetzten Spitzenwerte mit Datum. Sämtliche gespeicherten Reset-Datensätze bleiben in SQLite erhalten, auch nach Neustarts.
- Bereits bestehende Watt-/Ampere-Trendhistorien (5 Minuten / Stunde, bis 400 Tage) bleiben unverändert. CSV-Export für 24 Stunden, 7 Tage, 30 Tage und 365 Tage enthält die Reset-Ereignisse als zusätzliche `Max-A-Reset`-Datensätze in derselben tabellarischen Datei, mit `max_a_vor_reset` und weiteren Ereignisfeldern.
- Reset über einen dedizierten, Home-Assistant-Ingress-geschützten POST-Endpunkt mit Transaktionssperre. Es werden keine Steckdosen geschaltet und keine Druckjobs beeinflusst.
- Regressionstest für zwei aufeinanderfolgende Resets mit gespeicherten früheren Spitzen und weiterhin vorhandenen Mess-/Watt-Gesamtdaten hinzugefügt. Frontend-Aufruf und Aufrufpfad mit UI-Mock geprüft; Live-Test in HA nach dem Update erforderlich.

## 0.13.88 – Dualer Watt-/Ampere-Laststatus mit drei Warnfarben (24.11.2026)

- Stromüberwachung nach dem freigegebenen Entwurf neu gestaltet: zwei vollbreite Lastbalken direkt untereinander, separat für Watt und die Summe der realen Shelly-Amperewerte; ausschließlich Farbfolge **Grün → Gelb → Rot**, keine orange Zwischenstufe.
- Watt: bisherige einstellbare Warn-/Kritischgrenzen (standardmäßig 2.500/3.200 W) unverändert, separater Wertemarker und eigener Normal-/Warn-/Kritischstatus.
- Ampere: 0–unter 12 A grün; ab 12 A gelb; ab 14 A rot („Hohe Stromlast“); ab 16 A rot mit dem ausdrücklichen Status „16 A erreicht“. Die 16 A sind der vom Nutzer genannte Nennstrom der gemeinsamen Sicherung, kein garantierter Abschaltpunkt.
- Neues KPI-Feld „Strompeak gesamt“: höchster **vollständig aus echten Shelly-Stromsensoren** gemessener summierter Gerätewert, inklusive Zeitpunkt. SQLite-Speicherung über Neustarts hinweg; unvollständige oder rechnerisch geschätzte Werte werden nicht als bestätigter Gesamtpeak verbucht. Die übrigen Watt-/Ampere-Spitzenwerte bleiben erhalten.
- Zweites neues KPI-Feld „Stromkreis-Nennstrom 16,0 A“. Insgesamt acht Kennzahlen mit vier Spalten bei ausreichend breiten Tablets und zwei Spalten auf dem iPhone.
- Beide Lastbalken und ihre Zustandsanzeigen sind getrennt: ein Watt-Alarm setzt nicht fälschlich die Ampere-Anzeige auf Rot; aktive Shelly-Fehlermeldungen werden weiterhin prominent markiert.
- Mobilfreundliche Grenzbeschriftungen unter beiden Balken, mit Korrektur der alten Grid-Regeln, um Überschneidungen zu vermeiden.
- **Wichtige Grenze:** Die Ampere-Summe ist die Summe einzelner Shelly-Geräteströme und keine direkte Messung des Stromkreises. Andere Verbraucher, Blindleistung, Netzphasen, Leitungsschutz und Steckdosenkontakte bleiben außerhalb dieser Anzeigegenauigkeit. Keine automatische Abschaltung oder Änderung der ntfy-Einstellungen.

## 0.13.87 – Jahres-Historie und CSV-Datenexport für den Tablet-Schutzmonitor (24.11.2026)

- Neuer Bereich „Messhistorie exportieren“ direkt unter dem Leistungsverlauf des Tablet-Monitors. Zeiträume: letzte 24 Stunden, 7 Tage, 30 Tage, 365 Tage. Klick auf „CSV exportieren“ startet einen authentifizierten Download innerhalb der bestehenden HA-Ingress-Sitzung, ohne externen Safari-Tab.
- CSV im Excel-kompatiblen UTF-8-/Semikolon-Format mit deutscher Dezimalschreibweise. Enthält die Gesamtfarm und jede überwachte Shelly-Entität: Zeitraum, Anfang/Ende mit deutscher Zeitzone, Gerätename, HA-Sensor, Mittel- und Spitzenleistung in Watt, Mittel- und Spitzenstrom in Ampere, aus 15-Sekunden-Abtastung **geschätzte** kWh, Messlücken/Abdeckung und Anteil direkt gemessener Ampere-Werte. Ausgefallene Sensoren zählen nicht als 0 W.
- Der bestehende 15-Sekunden-Hintergrundsammler zeichnet nun zusätzlich dauerhaft aggregierte Geräteverläufe in SQLite auf: 5-Minuten-Werte für 10 Tage, Stundenwerte für 400 Tage. Exportiert wird für 24 Stunden in 5-Minuten-, 7 Tage in 15-Minuten-, 30 Tage in Stunden- und 365 Tage in Tagesintervallen. Hält CSV-Dateien auch für lange Zeiträume kompakt.
- Historische Einzelgerätedaten beginnen **erst mit diesem Update**; eine rückwirkende Rekonstruktion aus Gesamtleistungsverlauf/Maximalwerten ist nicht möglich. Bei noch leerer Historie meldet der Server dies eindeutig.
- Kennzahlen und bestehender Live-Schutzmonitor bleiben unverändert. Kein Zugriff auf Etsy-Kundendaten oder Druckinhalte; nur technische Messdaten und Gerätebezeichnungen.
- CSV-Download nutzt den bestehenden HA-Ingress-Zugriffsschutz und erhält denselben Dateinamen unabhängig von iPhone-/Tablet-Ansicht.

## 0.13.86 – Tablet: Statussymbol richtig zentriert (24.11.2026)

- Häkchen, Fragezeichen und Ausrufezeichen innerhalb des runden Laststatus-Symbols auf iPhone und Tablet exakt mittig ausgerichtet. Ursache war eine zu allgemeine CSS-Regel, die das zentrierende Grid-Layout überschrieben hatte.
- Vorherige Änderung aus v0.13.85 bleibt bestehen: Keine Überlappung von Warn- und Kritisch-Beschriftung auf schmalen Bildschirmen; konkrete Namen für fehlende oder nicht zugeordnete Shelly-Messpunkte.
- Tablet-CSS-Cacheversion aktualisiert. Keine Änderungen an Stromsensorik, Historie oder Schaltfunktionen.

## 0.13.85 – Tablet: verständliche Messabdeckung und iPhone-Lastbalken (24.11.2026)

- Statt pauschal „Unvollständige Messung“ benennt der Tablet-Laststatus jetzt konkret fehlende Messpunkte („Nicht zugeordnet: A1 mini“) oder zugeordnete Geräte ohne aktuellen Wattwert („Kein Messwert: ...“). Kritische Schwellen- und echte Shelly-Fehlermeldungen haben weiterhin Vorrang.
- Wird ein Drucker derzeit nicht betrieben und hat keinen Shelly, kann er in der bestehenden Geräteverwaltung deaktiviert werden. Dann zählt er nicht als fehlender Drucker-Messpunkt.
- Bei Bildschirmbreiten bis 850 px stehen „Warnung“ und „Kritisch“ in separaten Rasterspalten unter dem Lastbalken und überlappen sich nicht; Nullmarkierung in einer eigenen Zeile. Die dynamischen Grenzwerte und die Lastbalkenposition selbst bleiben unverändert.
- CSS/JS-Cacheversion für die Tabletansicht angehoben. Keine Änderungen an Shelly-Zuordnungen, Verbrauchshistorie, maximalen Stromspitzen, ntfy oder Schaltfunktionen.

## 0.13.84 – Tablet-Monitor: Home-Assistant-Ingress 401 behoben (24.11.2026)

- Ursache: Der Dashboard-Button „Tablet-Monitor öffnen“ nutzte `target="_blank"`. Die Home-Assistant-iOS-App öffnete die Ingress-URL deshalb in Safari, wo keine gültige Ingress-Sitzung vorhanden war (`401: Unauthorized`).
- Statt eines neuen Tabs wird der Monitor mit einem Klick innerhalb des bestehenden, authentifizierten Home-Assistant-Ingress-Frames aufgerufen. Es wird kein Anmelde-Token in eine neue Browser-Session kopiert.
- In der Monitoransicht gibt es nun den Button „‹ Druckplaner“, der zur ursprünglichen Add-on-Startseite derselben Sitzung zurückführt.
- Ressourcen-Versionen für das Dashboard und den Tablet-Monitor aktualisiert, damit der alte Link nicht aus dem Browsercache geladen wird.
- Direkt gespeicherte `/api/hassio_ingress/...`-Links sind keine dauerhaft gültigen, eigenständig nutzbaren Tablet-URLs. Zum Start den Druckplaner aus Home Assistant öffnen. Alle Shelly-Sensoren, Spitzenwerte und Warnungen bleiben unverändert.

## 0.13.83 – Echte Shelly-Ampere und dauerhafter Gesamtleistungs-Peak (24.11.2026)

- Tablet-Monitor nutzt echte Home-Assistant-Stromsensoren (device_class=current, A/mA) je Shelly. Die Zuordnung erfolgt strikt über die Plug-ID: H2D `90706948a600`, P1S Old `80b54e2aaa24`, P1S New `9070694d3d74`, Snapmaker U1 `9070694dac1c`, X2D `80b54e287eac`, A1 `48f6eeb64e1c`.
- Keine pauschale Watt-/230-V-Berechnung mehr, solange der jeweilige Ampere-Sensor Daten liefert. Bei fehlendem Sensor bleibt ein als `≈` gekennzeichneter Ersatzwert. Die Ampere-Gesamtsumme addiert Gerätewerte; sie ist keine direkte Messung eines abgesicherten Stromkreises.
- Geräteübersicht: Strom und Max A mit drei Nachkommastellen, echte Shelly-Spitzenwerte je Gerät dauerhaft in SQLite. Bisherige errechnete Max-A-Spitzen bleiben als Fallback erhalten und sind gekennzeichnet.
- Neue KPI „Gesamtpeak seit Aufzeichnung“: höchste insgesamt beobachtete Leistung in Watt, Zeitpunkt und Abdeckung der Drucker-Messpunkte. Dauerhaft gespeichert; beim ersten Start aus dem vorhandenen 24-Stunden-Verlauf initialisiert, sofern dieser existiert.
- Responsive Anordnung von sechs KPI-Feldern mit Auto-/Hell-/Dunkelmodus. Keine Änderung an Drucker-Schaltern oder Stromwarnschwellen.
- HA-Geräteprüfung: A1 und X2D liefern nach Aktivierung der zuvor deaktivierten Entität jeweils `sensor.shellyplugsg3_<id>_stromstarke`.

## 0.13.82 – Tablet: Max A und detaillierte Druckphasen (24.11.2026)

- Neue Spalte „Max A“ direkt neben „Strom*“: dauerhafter höchster beobachteter Wert pro Shelly-Leistungssensor, berechnet aus Watt / 230 V. 15-Sekunden-Abtastung im Hintergrund, SQLite-Speicherung auch über Add-on-Neustarts hinweg.
- Spitzenwerte beginnen mit dieser Version; ältere einzelne Gerätespitzen lassen sich aus der bisherigen reinen Gesamtleistungs-Historie nicht rekonstruieren. Beim Druckertausch bleibt der Peak an die bisherige Shelly-Leistungsentität gebunden und wird keinem fremden Shelly zugeschrieben.
- Echte Bambu-HA-Arbeitsschritte in der Tablet-Tabelle: beispielsweise „Nivelliert“, „Heizbett heizt“, „Düse heizt“, „Kalibriert Extrusion“, „Filamentwechsel“ oder „Druckt“. Wenn keine verwertbare Phase vorhanden ist, wird weiterhin der normale Druckstatus gezeigt.
- Gesamte Tabellenzeilen dezent eingefärbt: Grün bei Druck, Gelb bei Nivellierung/Vorbereitung, Orange bei Pause, Blau bei Fertig, Neutral bei Bereit/Aus und Rot bei Fehler. Schmaler Statusstreifen links; Hell- und Dunkelmodus unterstützt.
- Keine Änderungen an Shelly-Schaltfunktionen, Leistungsschwellen oder ntfy-Warnungen.

## 0.13.81 – Print & Pulse Tablet-Schutzmonitor (24.11.2026)

- Eigenständige, über den Home-Assistant-Ingress gesicherte Monitorseite `/monitor` für ein dauerhaftes Tablet-Display. Aufruf per „Tablet-Monitor öffnen“ im Dashboard, keine eigene Login- oder Internetfreigabe.
- Helles responsives Layout mit Auto-/Hell-/Dunkelumschalter (Auto folgt Geräte-Systemdesign), Vollbildknopf, Uhrzeit, Live-Leistung, rechnerischen Ampere, Drucker-Messabdeckung, Warn- und kritischer Schwelle.
- Großer Lastbalken mit grün-gelb-rotem Verlauf, aktuellem Marker und nach den bestehenden einstellbaren Watt-Schwellen kalibrierten Farbzonen. Keine Steckdosengruppen.
- Live-Gerätetabelle mit W, berechnetem A, kWh (falls HA-Energiezähler zugeordnet), Druckstatus aus vorhandenen echten HA-Statussensoren, Shelly-Schaltzustand (nur Anzeige).
- Vier Shelly-Fehlerarten einzeln; unbekannte/nicht vorhandene Fehlersensoren werden nicht als fehlerfrei ausgegeben.
- 15-Sekunden-Abtastung der gemessenen Gesamtleistung im Hintergrund mit bis zu 24 Stunden SQLite-Verlauf; Tablet-Diagramm wählbar 15 Minuten, 1 Stunde, 3 Stunden oder 24 Stunden.
- Zentraler „Geräteverwaltung“-Bereich unter der vorhandenen Stromüberwachung: Drucker/Sonstiges hinzufügen, umbenennen, deaktivieren, entfernen sowie Leistungs-, Energie- und Switch-Entitäten auswählen. Maximale 40 Geräte. Bereits bekannte Zuordnungen werden übernommen; nach Änderungen verwendet auch die bestehende Stromkachel und ntfy-Gesamtlastüberwachung dieselbe Liste.
- Monitor bleibt vollständig lesend: kein Druckstart und keine Shelly-Abschaltung; die dargestellte Gesamtsumme ist kein direkter Stromkreismesswert.

## 0.13.80 – Bambu A1 Shelly in Stromüberwachung und Druckerfarm (24.11.2026)

- Bambu A1 als sechsten HA-Produktionsdrucker in Druckstatus und Statistik ergänzt; A1 mini bleibt separat.
- Die vom Nutzer bestätigte Shelly-Leistungsentität des A1 wird automatisch angeboten. Vorhandene Sensorzuordnungen werden nicht überschrieben.
- A1-kWh-Zähler automatisch zur Druckfarm-Energiebilanz hinzufügen, wenn der echte HA-Zähler erreichbar ist.
- Eingebettete HA-Druckerfarm um A1-Ein-/Ausschalter, Watt und kWh erweitert. Ausschalten erfordert eine Bestätigung.
- Bekannte Shelly-Fehlerzustände (Überlast, Überstrom, Überhitzung, Überspannung) werden im Dashboard angezeigt und bei eingerichtetem ntfy-Topic einmal je aktivem Fehler gemeldet.
- Keine automatische Stromabschaltung oder Steuerung von Druckstarts aus Bambu Studio; eine verbindliche Bambuddy-Startwarteschlange ist noch nicht angebunden.
- Die separate Lovelace-Ressource außerhalb des Add-ons bleibt unverändert; der Schalter befindet sich im eingebetteten Druckerfarm-Reiter.

## 0.13.79 – Stromkachel: JavaScript repariert (24.11.2026)

- Syntaxfehler in der neuen Stromkachel-Initialisierung behoben und JavaScript auf Syntax geprüft.
- Kachel zeigt die installierte Anzeigeversion an; HTML-Fallback bleibt auch bei Ladeproblemen sichtbar.

## 0.13.78 – Statische Stromkachel und Ladediagnose (24.11.2026)

- Stromüberwachung sitzt fest als HTML-Kachel direkt nach den Bestellungen; sie bleibt auch bei ausfallendem Javascript sichtbar und zeigt dann eine konkrete Fehlermeldung.
- Das JavaScript befüllt die vorhandene Kachel mit Shelly-Werten, Messpunkt-Konfiguration und ntfy-Test.
- Browser-Caches für beide Scripts und das CSS auf die neue Version gesetzt.

## 0.13.77 – Stromanzeige sofort auf dem Dashboard (24.11.2026)

- Stromüberwachung unmittelbar unter die Bestellübersicht und vor Etsy-Bestandswarnungen verschoben statt unter die lange Druckerliste.
- Beim Wechsel des Arbeitsbereichs wird die Kachel nur im Dashboard angezeigt. Der Script-Cache wird mit der Version aktualisiert.

## 0.13.76 – Stromüberwachung und ntfy (24.11.2026)

- Im Dashboard gemessene Shelly-Leistung, rechnerische Ampere bei 230 V und Sensor-Abdeckung pro Drucker anzeigen; optional Kühlschrank zuordnen.
- Leistungssensoren (W/kW) im Dashboard zuordnen; 2500/3200 W sind anpassbare Warnschwellen und keine Schutzeinstellung.
- ntfy.sh-Topic im Dashboard hinterlegen und per Testnachricht prüfen. Hintergrund-Warnung erst nach mindestens 30 Sekunden hoher Leistung; Entwarnung erfordert zwei Minuten mit vollständigen Messwerten.
- Keine Schaltautomation. Unvollständige Messwerte werden nicht als Null ausgegeben. Die Absicherung der Kellersteckdosen muss weiterhin fachlich geprüft werden.

## 0.13.73 – Drucker-Auslastung verständlich dargestellt (22.11.2026)

- Große gemessene Auslastung je Drucker und für die gesamte Farm: Grün für Druckzeit, Beige für übrige erfasste Zeit.
- Messabdeckung separat, unbekannte Stunden bleiben unbekannt. Der nachgewiesene 24/7-Anteil steht unter weiteren Messwerten.
- Die unabhängigen Filter für die letzten 24 Stunden, 7 und 30 Tage funktionieren wieder. Balken funktionieren auch mit der strengen Sicherheitsrichtlinie des Add-ons.

## 0.13.72 – Bestellungen auf einen Blick (21.11.2026)

- Maximal zwei Bestellkarten nebeneinander, auf schmalen Bildschirmen eine.
- Varianten, Farben, Setgrößen und Kundenwünsche direkt auf der Bestellkarte als große, getrennte Felder. Produktbild und Fertigmeldung bleiben sichtbar.

## 0.13.71 – Schlanker Produktionsablauf (20.11.2026)

- Dashboard mit täglicher Begrüßung, Etsy-Gesamtverkäufen, Bestellzahlen, Etsy-Warnungen und Druckerstatus.
- Alle Positionen einer Bestellung direkt auf der Karte fertigmelden oder die gemeinsame Fertigmeldung rückgängig machen. Versand und Übergabe bleiben separat.
- Druckwarteschlange nach Frist und Variante, ohne Pflicht zur Fertigwarenzählung. Bestehende Lagerdaten bleiben optional in den Einstellungen erreichbar.
- Statistik vereint Etsy-Verkäufe, Bestseller, Filamentverbrauch, Wareneingänge und Druckzeiten inklusive X2D. Shelly-Energiezähler und Strompreis lassen sich einmalig zuordnen.

## 0.13.70 – Versandcenter entfernt (19.11.2026)

- Separaten Versand-Reiter und Hermes-CSV-Export einschließlich separatem Adressabruf entfernt. Bestehende Bestellungen, Versandstatus und Tracking bleiben unverändert.

## 0.13.69 – Druckerfarm im Drucker-Reiter (19.11.2026)

- Vorhandene HA-Druckerfarm (Ressource v0.2.2) mit ihrer eigenen Dashboard-Konfiguration im Drucker-Reiter anzeigen.
- Live-Daten und vorhandene Bedienelemente über die angemeldete HA-Sitzung nutzen; kein neuer serverseitiger Schaltzugriff.
- Bisherigen Monitor als Rückfall und Sensorzuordnung erhalten. Druckfarm-Statistik unverändert.

## 0.13.68 – Kompakter Dashboard-Kopf (19.11.2026)

- Kurzer Titel „Dashboard“, Bestellzahlen direkt am Anfang und unmittelbar danach der Druckerstatus.
- Ausführliche Abgleichinformationen sind aufklappbar; Nachdruckbedarf und kritischer Versand bleiben unter dem Druckerstatus, Etsy-Bestandswarnungen bleiben oben sichtbar.

## 0.13.67 – Schlankes Dashboard mit Bestellzahlen (19.11.2026)

- Kompakte anklickbare Bestellübersicht statt Bestellkarten im Dashboard: heute, Kalenderwoche und Kalendermonat (Etsy und lokal).
- Ein Auftrag zählt einmal, auch nach Versand oder Abholung; stornierte Aufträge zählen nicht. Kalendergrenzen gelten in Europe/Berlin.
- Die Bestellverwaltung bleibt im Reiter Bestellungen; bisherige Detailkarten sind dort optional auswählbar. Auch „Versand kritisch“ führt direkt dorthin.

## 0.13.66 – Stückkosten je 3MF-Druckcharge (18.11.2026)

- Stückzahl je Masterdatei und Drucker in Schritt 3; bestehende Dateien starten mit 1 Stück.
- Gesamtverbrauch und Gesamtdruckzeit bleiben unverändert, Material- und Druckkosten werden zusätzlich je Stück berechnet.
- Druckdaten inklusive Stückzahl, Gramm und Zeit in den Preisrechner übernehmen, ohne gespeicherte Kalkulationen automatisch zu überschreiben.

## 0.13.65 – Versandcenter für Hermes Privatkunden (18.11.2026)

- Neuer Reiter **Versand** mit allen vollständig fertiggestellten Etsy- und lokalen Versandaufträgen. Abholaufträge bleiben in der Bestellverwaltung.
- Lieferadressen aus der vorhandenen Etsy-Verbindung nur auf Auswahl abrufen, bearbeiten und ausdrücklich prüfen. Bei fehlender Etsy-Adressfreigabe manuell ergänzen.
- Sammel-CSV nach dem offiziellen myHermes-Adressimport (Windows-1252, zwölf Felder, Semikolon/CRLF), ohne unnötige Kontaktdaten. Zeichengrenzen, Pflichtfelder, PLZ und Dubletten werden geprüft.
- Paketklassen, Bezahlung und Etiketten weiterhin im privaten myHermes-Konto. Keine automatische Etsy-Versandmeldung, keine Änderungen an Beständen und keine zusätzliche Speicherung der Lieferadressen.

## 0.13.64 – Gespeicherte 3MF für weitere Drucker freigeben (14.11.2026)

- Bereits gespeicherte 3MF-Projekte zeigen „Auch auf anderen Druckern verwenden“ mit direkt anklickbaren Häkchen. Die Datei muss nicht erneut vom Mac hochgeladen oder über Samba importiert werden.
- Nach der Zuordnung wird der ausgewählte Drucker geöffnet. Seine eigene Filament-/Düsenbelegung sowie Druckzeit und Grammzahl können separat gepflegt werden, ohne die H2D-Daten zu überschreiben.
- A1 und A1 mini sind für 3MF-Dateien auswählbar, ohne dadurch in die Produktionslinie aufgenommen zu werden. Prusa MK4 ist ebenfalls für die Dateiverwaltung verfügbar.
- Bestehende Zuordnungen, Dateien, Zeit-/Grammwerte und Versionen bleiben erhalten; wiederholte Zuordnungen werden ohne Doppelanlage erkannt. Neue Druckervarianten übernehmen keine irreführenden Slicer-Zeit- und Grammwerte der Quelldatei.
- Gedruckt wird weiterhin mit dem vom Nutzer selbst gewählten Slicer-/Masterprofil. Keine automatische Konvertierung.

## 0.13.63 – Lokale Sonderleistungen und Plus-Button am Listenende (13.11.2026)

- Jede lokale Position hat eine Auswahl: Katalogartikel, 3D-Eigenanfertigung oder Laserarbeit/Gravur.
- Freie Aufträge haben eigene Bezeichnung, Beschreibung/Vorgaben, Stückzahl, Material/Farbe und Wunschtext, ohne künstliche Katalogartikel und ohne Etsy-Lagerentnahme.
- 3D-Sonderfertigungen und Laserarbeiten nutzen den bestehenden individuellen Fertigstellungsstatus; Laserarbeiten sind als „Lasern“ gekennzeichnet.
- Sonderleistungen werden in Bestellkarten, Details, Historie und beiden A4-PDFs mit ihrer tatsächlichen Bezeichnung angezeigt.
- „Weitere Position hinzufügen“ steht unter der letzten Position, auch auf dem iPhone. Bestehende lokale Katalogaufträge bleiben unverändert.

## 0.13.62 – 3MF-Verwaltung in drei Arbeitsschritten (11.11.2026)

- Schritt 1: Masterdatei, Gültigkeit und Drucker zuerst. Samba-Import, Browser-Upload, Mehrfachzuordnung und Dateiversionen bleiben erhalten.
- Schritt 2: In der 3MF erkannte Originalfarben unmittelbar anklicken und H2D links/rechts oder U1 T0–T3 zuordnen; eindeutige Lagerfarben übernehmen, sonst vorhandene Filament-Suche verwenden. AMS-Quellen weiter einzeln editierbar.
- Schritt 3: Gramm pro zugeordneter Farbe und Druckdauer zusammengefasst, aus der 3MF und dem vorhandenen Profil vorbefüllt; keine geschätzten Mengen.
- Bestehende Datenbanken, 3MF-Dateien, Slicer-Verknüpfungen, Filamentbestände und Kostenberechnung bleiben erhalten.

## 0.13.61 – Infofenster beim Neuzeichnen sauber zurücksetzen (10.11.2026)

- Produktkarten-Aktualisierungen räumen den geöffneten 3MF-Infozustand korrekt auf. Kein dauerhaftes Ausblenden anderer Info-Symbole bei periodischem Daten-Refresh.
- Alle automatischen Farb-/Gramm-Funktionen aus 0.13.60 bleiben erhalten.

## 0.13.60 – Filamentbelegung automatisch in Grammformular übernehmen (10.11.2026)

- Filamentfarben, interne Nummern und Steckplätze werden unten aus der oberen AMS-/Düsenbelegung automatisch übernommen; doppelt belegte Filamente erscheinen nur einmal. Kein zweiter Farbwähler mehr, sobald ein Druckprofil vorhanden ist.
- Bereits vorhandene Verbrauchswerte bleiben mit passender Filament-ID oder eindeutigem Farbwert verknüpft. Fehlende Grammwerte werden nicht erfunden, Druckdauer kann auch einzeln gespeichert werden.
- Farbmodus ist als optionale Einstellung verfügbar. Die Anzeige aktualisiert sich nach Änderungen der oberen Belegung.
- Bei geöffnetem Infofenster in der Produktübersicht verschwinden die anderen grünen Info-Symbole und die geöffnete Datei liegt im Vordergrund.

## 0.13.59 – Freigabe- und HA-Dateiserverkorrektur (10.11.2026)

- Das neue 3MF-Info-Skript wird ausdrücklich vom Home-Assistant-Dateiserver ausgeliefert, vom Sicherheitscheck zugelassen und in der JavaScript-Prüfung validiert.
- Cache-Versionen aktualisiert. Keine Änderungen an Bestandsdaten oder gespeicherten Druckdateien.

## 0.13.58 – 3MF-Dateiinfos und physische Filamentbelegung (10.11.2026)

- Grünes, exakt zentriertes SVG-Info-Symbol statt verschobenem Unicode-Zeichen; Info öffnet per Klick, Escape und Außerklick schließen.
- Die 3MF-Karten zeigen gespeicherte AMS- und Düsenbelegung inklusive Slot, interner Nummer, Farbe und Material: H2D links/rechts, Snapmaker U1 T0–T3 und P1S/X2D nach hinterlegten Quellen.
- Originalfarben und Grammverbrauch laut 3MF sind getrennt von den gespeicherten Steckplatzinformationen dargestellt. Nicht gespeicherte Belegungen werden ausdrücklich als unbekannt markiert.
- Bestehende Masterdateien, Lagerdaten und Druckprofile werden nicht geändert.

# 0.13.57 · Bambu X2D und moderne 3MF-Druckerauswahl

- X2D als fünften Produktionsdrucker für Master-3MF-Upload, Samba-Import, Mehrfachzuordnung, eigene 3MF-Dateien und separate Druck-/Filamentprofile ergänzt.
- Abgerundete Auswahlkacheln mit grün markierter Mehrfachauswahl, NEU-Hinweis und mobiler Zweispaltenansicht.
- Server akzeptiert bis zu fünf eindeutige Produktionsdrucker; Kopien bleiben bis zur Prüfung im Slicer ungeprüft. A1 mini und Prusa MK4 bleiben als historische, optionale Drucker vorhanden.
- Regressionstests für X2D und die Kacheln. Vorhandene 3MF-Projekte und Profile bleiben erhalten.

# 0.13.56 · Gemeinsame Master-3MF für alle Farbvarianten

- „Gemeinsame Masterdatei · alle Farbvarianten“ kann jetzt auch bei Etsy-Artikeln mit mehreren Varianten gespeichert werden. Eine veraltete Backend-Prüfung hat bisher fälschlich HTTP 400 ausgelöst.
- Das gilt für Browser-Upload, gestückelten Home-Assistant-Upload, Samba-Eingangsordner und gemeinsame Druckprofile. Die leer gelassene Varianten-ID ist bewusst die gemeinsame Datei für alle Farbvarianten.
- Individuelle 3MF-Dateien und Filamentprofile für ausdrücklich ausgewählte Varianten bleiben unabhängig und erhalten; unbekannte Varianten werden weiterhin abgelehnt.
- Neue Regressionstests für mehrere Farbvarianten, gemeinsame Dateien, individuelle Ausnahmen und Samba-Import.

# 0.13.55 · Filamentstatistik aus echten Druck- und Rollenbuchungen

- Unter „Filament“ werden bestätigte Materialverbräuche nach Woche, Monat, Jahr oder Gesamt angezeigt: Gramm/Kilogramm, 1-kg-/Spulengewichtsäquivalente, Materialkosten zum damaligen GLD, geschätzte Filamentmeter, leer gebuchte Rollen und dokumentierte Einkaufsausgaben.
- Ein Klick auf „Druck zählen“ bei einer Master-3MF speichert je zugeordnetem Filament eine datierte Verbrauchsbuchung mit der zum Druckzeitpunkt gültigen Preisbasis. Spätere GLD-Änderungen ändern historische Druckkosten nicht rückwirkend.
- „Angebrochene Rolle leer“ zählt transaktional eine leere Rolle, ohne diese mit dem Druckgewicht gleichzusetzen. Echte Einkaufsbuchungen werden separat aus Wareneingängen gelesen.
- Mobilfähige Kennzahlen, Material-Rangliste und Verbrauchsdiagramm. Meter sind ausdrücklich eine Näherung für 1,75-mm-Filament nach üblichen Materialdichten; unbekannte Materialien oder Preise werden kenntlich gemacht.
- Historische Etsy-Verkäufe, vorhandene 3MF-Druckzähler und alte Spulenbestände haben keine verlässlichen Einzelverbrauchszeitpunkte; deshalb werden hierfür keine erfundenen Verbrauchsmengen in die Statistik rückdatiert. Bestehende Daten bleiben unverändert.

# 0.13.54 · Materialtreue Farbvorschläge für neue Filamentrollen

- Beim Filament anlegen bleiben Hersteller und ausdrücklich gewähltes Material unverändert, auch wenn eine Farbe aus den Vorschlägen angeklickt wird. PETG Weiß kann nicht mehr unbemerkt zu PLA Basic Jade-Weiß werden.
- Hersteller-Farbvorschläge und gespeicherte Farbcodes werden nur aus der tatsächlich gewählten Materialfamilie angeboten. Bei Materialien ohne eigenen Herstellerfarbkatalog erscheinen allgemeine Farbmuster ohne behauptete Hersteller-Farbnummern.
- Automatische Schreibweisekorrektur erfolgt nur bei derselben normalisierten Farbbezeichnung, nicht bei abweichenden Aliasnamen wie Weiß → Jade-Weiß. Bei Hersteller- oder Materialwechsel werden nicht manuell geschützte Hersteller-Farbnummern zurückgesetzt.
- Die separate Anlage von PETG Weiß und PLA Basic Jade-Weiß ist durch Browser-Regressionstests abgesichert. Vorhandene Filamentdaten werden nicht verändert.

# 0.13.53 · Modelle, Lagererfassung und versionierte 3MF-Projekte

- „Produktkatalog“ heißt jetzt „Modelle“ und „Meine Modelle“.
- Bei unbekanntem Anfangsbestand fragt das Druck-Ende eindeutig „Nein, bisher 0 Stück“ oder „Ja, vorhandenen Bestand eingeben“. Die neue Druckmenge wird separat hinzugebucht.
- Beim 3MF-Upload beziehungsweise Samba-Import können H2D, P1S Old, P1S New und Snapmaker U1 gemeinsam ausgewählt werden. Nur ein Originalupload; zusätzliche Zieldrucker erhalten zunächst ungeprüfte 3MF-Vorlagen, keine stillschweigend als druckfertig freigegebenen Druckerprofile.
- Die originalen 3MF-Dateien bleiben per Samba editierbar. Das Tool sichert die vorangegangene Version, erkennt geänderte gültige 3MF beim nächsten Dateiladen und zeigt die aktuelle Version samt herunterladbarer Historie. Die ursprüngliche Datei-ID bleibt stabil.
- Ein H2D-Update markiert P1S-Projekte als prüfbedürftig. Bei exakt gleicher Geometrie können ausdrücklich ausgewählte gemeinsame Druckparameter (Wandlinien, Deck-/Bodenschichten, Infill) nach Vorschau und Bestätigung übernommen werden; ein P1S-Druckerprofil/Filamentprofil wird nicht überschrieben. Nach dem Abgleich muss die P1S-Datei im Slicer geprüft und freigegeben werden.
- U1 und abweichende Geometrien werden nicht automatisch konvertiert. Bestehende Bestellungen, Lager, Filamentdaten und alte 3MF-Dateien bleiben erhalten.

# 0.13.52 · Kompakte Bestandswarnung und moderne Etsy-Variantenauswahl

- Die Bestandswarnung im Dashboard erscheint als schmale, auffällige Leiste. Niedrige Etsy-Bestände bleiben standardmäßig eingeklappt, kritische Nullbestände öffnen ihre Artikelliste automatisch. Die Details sind jederzeit manuell auf- und zuklappbar. Direkte Produktlinks und der Etsy-Zeitstempel bleiben erhalten.
- Der 3MF-Variantenfilter bleibt oben neben den Druckdateien, wird aber als modernes schwebendes Auswahlmenü mit Chevron, Markierung und Tastatursteuerung dargestellt. Original-Etsy-Bezeichnungen statt unzutreffender Farbpunkte.
- Die 3MF-Dateien, Bestände und Druckprofile werden durch diese Oberflächenänderung nicht verändert.

# 0.13.51 · 3MF-Farbbedarf und Varianten direkt an den Druckdateien

- Die Datei-Info zeigt den Verbrauch je Filament in Gramm, wenn die 3MF oder gespeicherte Druckdaten eindeutige Einzelmengen enthalten. Profilfarben und Slicer-Mengen werden nur bei eindeutig passender Filament-ID, Farbcode oder HEX verbunden. Unklare Mengen bleiben getrennt, die Gesamtgrammzahl wird niemals auf Farben geschätzt.
- Der Variantenfilter sitzt oberhalb der 3MF-Karten im rechten Bereich statt unter dem Produktfoto. Farbvarianten erscheinen als Farbpunkte mit zugänglichen Namen und klarer Markierung, maximal fünf auf einen Blick; weitere Varianten lassen sich aufklappen. Nicht farbliche Varianten bleiben als Auswahlliste verfügbar.
- Gemeinsame Masterdateien bleiben beim Filtern nach einer Farbe sichtbar. Originaldateien, Bestellungen und Lagerdaten werden nicht verändert.

# 0.13.50 · Snapmaker U1: vier Werkzeugköpfe statt AMS-Auswahl

- Master-3MF-Farben für Snapmaker U1 lassen sich jetzt den vier festen Köpfen T0, T1, T2 und T3 zuordnen; pro Kopf eine Filamentrolle.
- Die Bambu-AMS-Auswahl entfällt nur beim U1. H2D-Düsenzuordnung (links/rechts) und P1S-AMS-Profile bleiben wie gehabt.
- Bereits vorhandene U1-AMS-Altbelegungen werden unverbindlich auf die Köpfe vorgeschlagen und erst nach ausdrücklichem Speichern übernommen. Original-3MF-Dateien bleiben unberührt.
- Das oben rechts verrutschte Schließen-Symbol im Masterdatei-Dialog sitzt wieder innerhalb des Fensters.
- Browser- und Backend-Regressionstests für den U1 sind ergänzt.

# 0.13.49 · Druckfarm nur für vier Produktionsdrucker

- Die Produktionsauswertung umfasst ausschließlich H2D, P1S Old, P1S New und Snapmaker U1. A1 mini und Prusa MK4 werden aus den Druckfarm-Kennzahlen und Einzelkarten ausgeschlossen.
- Erfasste Druckzeit, Messabdeckung, 24/7-Auslastung und Kapazität werden konsequent aus denselben vier Geräten berechnet: 96 h für 24 Stunden, 672 h für 7 Tage und 2.880 h für 30 Tage.
- Vorhandene Zeitaufzeichnungen und manuelle Historien bleiben in der Datenbank gespeichert. Andere Druckerfunktionen, Aufträge und Produktdaten bleiben unverändert.

# 0.13.48 · Etsy-Bestandsalarm und schnellerer Abgleich

- Etsy-Listingstatus (aktiv / ausverkauft) und Etsy-Mengen werden nun mit jeder 15-Minuten-Bestellsynchronisation geprüft, statt nur bei der täglichen Katalogaktualisierung.
- Variantenbestände werden rollierend (12 Artikel je Lauf) sowie nach neu eingegangenen Verkäufen geprüft. „Bestellungen aktualisieren“ prüft alle bekannten Varianten sofort mit.
- Artikel mit 0 Stück werden unabhängig von verzögerten Variantendaten als ausverkauft erkannt. Die rote Warnung oben im Dashboard zeigt betroffene Produktnamen und Varianten automatisch ausgeklappt. Auch geringe Bestände bleiben sichtbar.
- Der Stand der Bestandsprüfung wird angezeigt; bei über 60 Minuten alten Etsy-Daten wird ausdrücklich vor veralteten Zahlen gewarnt.
- Physische Lagerbestände, Nachdruckaufträge, 3MF-Dateien und Kundenbestellungen bleiben von der Etsy-Bestandsprüfung unberührt. Etsy wird weiterhin nur gelesen.

# 0.13.47 · Produktkatalog nach MakerWorld-Prinzip

- Kompakte Produktkacheln mit umschaltbarer Listenansicht; Produktdetails zeigen großes Bild und zugeordnete 3MF-Druckdateien.
- Pro Datei: eingebettete 3MF-Vorschau (mit Produktfoto als Rückfall), Drucker, Druckzeit, Grammwerte und weitere Informationen per Info-Schaltfläche/Mouseover.
- Dropdown „3MF öffnen“ für Bambu Studio, OrcaSlicer, Snapmaker Orca und PrusaSlicer. Auf macOS aktualisierten Print-&-Pulse-Slicer-Helfer installieren; auf anderen Geräten wird die Originaldatei heruntergeladen.
- 3MF-Dateien können standardmäßig für alle Farbvarianten eines Produkts gespeichert werden. Bei der Variantenauswahl bleiben gemeinsame Dateien sichtbar; eine eigene 3MF je Farbe ist nicht mehr notwendig.
- Vorhandene Varianten, Bauteile, Zuordnungen, Druckprofile, Filamente und Kundenbestellungen bleiben unverändert. Die Original-3MF wird nicht automatisch umgefärbt.

# 0.13.46 · Druckfarm lädt wieder und Dashboard-Karten erhalten Styling

- Der HTTP-Server liefert jetzt `farm-ui.js`, `farm-ui.css` und `dashboard-order-cards.css` als zulässige statische Dateien aus. Vorher antwortete er für diese drei Dateien mit 404.
- Druckfarm-Ansicht lädt jetzt ihre Messwerte aus `/api/farm-stats`; 24 h, 7 Tage, 30 Tage und manuelle Drucktimer sind bedienbar, sofern die HA-Druckstatussensoren verfügbar sind.
- Die bisherige Home-Assistant-Datenerfassung bleibt unverändert. Weder Shelly-Stromdaten noch Bambu-Cloud-Kontodaten werden direkt abgefragt.
- Keine Änderung an Etsy-Aufträgen, Lager, Filamenten, Druckerzuordnungen oder 3MF-Dateien.

# 0.13.44 · Dashboard-Bestellungen eindeutig gestalten

- Bestellungen im Dashboard zeigen nur noch eine Artikelkachel je bestellter Position statt einer optisch doppelten Karte.
- Kundenname und Auftragslink erscheinen als schmale Kopfzeile ohne Produktwiederholung. Bestellnummer, Datum, Varianten, Bild, Status, Versandfrist, Positionen und Vergrößerung bleiben erhalten.
- Farb- und Variantenwünsche werden bei der Artikelanzeige ohne identische Dubletten dargestellt.
- Die Filament-Schnellbuchung mit GLD aus 0.13.43 bleibt unverändert.

# 0.13.43 · Filamentrollen direkt buchen und Dashboard-Bestellkarte vereinfachen

- Filament → Rollen → „Neue Rollen einbuchen“: nur Farbe, Anzahl und Einkaufspreis je Rolle. Direkt in den vorhandenen Bestand buchen.
- Schnellzugriff oben im Filamentlager; neue Farben weiterhin über den bestehenden Farbkatalog anlegen.
- Gewichteter gleitender Durchschnittspreis (GLD) je volle Rolle aus bisherigem Bestand und echtem neuem Einkaufspreis; Preis wird für vorhandene Druckkostenrechner übernommen.
- Alle Buchungen mit eindeutiger Kennung gegen Doppelerfassung geschützt und nachvollziehbar archiviert.
- Alter, komplizierter Import-/Bestell-/Wareneingangsbereich wird aus der Benutzeroberfläche entfernt, bestehende Buchungsdaten bleiben gespeichert.
- Dashboard: Der Bestellkopf wiederholt nicht länger den ersten bestellten Artikel; pro Kundenposition genau eine Produktkarte.
- HA-Webserver gibt die neue UI-Datei frei; keine neue Python-Startdatei erforderlich, bestehende Bestellungen, 3MF-Dateien und Filamente bleiben erhalten.

# 0.13.41 · Home-Assistant-Startreparatur

- Die neue Datei `farm_stats.py` wird in das Docker-Image des Add-ons kopiert. Ohne diese Datei konnte 0.13.40 beim Start einen ImportError auslösen.
- Vorhandene Bestellungen, 3MF-Dateien, Lagerbestände und Druckerzuordnungen bleiben unverändert.
- Der CI-Test prüft künftig, dass jedes zur Laufzeit importierte Modul im Add-on-Image enthalten ist.

# 0.13.40 · Druckfarm: 24/7-Auslastung einschließlich Nachtbetrieb

- Neuer HA-Reiter „Druckfarm“ mit 24-Stunden-, 7-Tage- und 30-Tage-Auswertung aller sechs vorhandenen Drucker.
- Unabhängige Hintergrundmessung etwa einmal pro Minute: H2D, P1S Old, P1S New und Snapmaker U1 über vorhandene Home-Assistant-Druckstatussensoren. Läuft auch ohne geöffnetes Handy oder Dashboard.
- Eigene manuelle Start-/Fertig-/Fehldruck-Erfassung für A1 mini und Prusa MK4; löst keine echte Druckersteuerung aus.
- Streng getrennte Kennzahlen für wirkliche Druckzeit, 24/7-Kapazität, erfasste Betriebszeit und Messlücken; fehlende Sensordaten werden niemals als Leerlauf ausgegeben.
- Druckfarm-Daten in eigenständigen SQLite-Tabellen, vorhandene Etsy-Aufträge, Bestände, Druckprofile und Master-3MF-Dateien bleiben unangetastet.
- Kaufhinweis für einen möglichen zweiten H2D erst bei ausreichend belastbaren Messwerten. Zuerst Daten über eine volle Woche sammeln.
- Tests für Leerlauf, Nachtbetrieb, Sensorausfall, Druckabschluss und manuelle Erfassung.

# 0.13.39 · Bauteile eindeutig nach Etsy-Variante zuordnen

- Bestellungen zeigen nur die Bauteile der gekauften Etsy-Variante, nicht alle Farbkarten desselben Produkts.
- Bestehende gleichnamige Farbkarten (weiß, beige, schwarz, gold) werden ausschließlich bei eindeutiger Zuordnung automatisch der passenden Etsy-Variante zugeteilt.
- Im Bauteileditor kann die Variante manuell gewählt werden; gemeinsame Bauteile bleiben weiterhin möglich.
- „Alle Varianten“ im 3MF-Bearbeitungsdialog ist nicht mehr als bearbeitbares Ziel verfügbar. Historische Standarddateien bleiben vorhanden und in der Übersicht lesbar.
- Falsche Varianten können nicht über die Bauteil-API als Druck oder Fertigmeldung gebucht werden. Vorhandene Auftragsbuchungen werden geschont.
- Keine Löschung bestehender Etsy-Bestellungen, Druckdateien, Lagerbestände oder Filamentdaten.

# 0.13.38 · Zuverlässige Farbchips und Farbmuster

- Bei allen Master-Farbpunkten stehen interne Nummer und echter Farbname; auch für H2D links/rechts und beim Editieren.
- Manuell gespeicherte AMS-Belegung hat Vorrang vor Originalfarben der 3MF. Die Originalfarben bleiben separat aufklappbar, ohne scheinbare neue Zuordnungen.
- Bei falschem Farb-HEX kann das Farbmuster direkt in der Auswahl korrigiert werden; Bestand und andere Spulendaten bleiben geschützt.
- AMS-Vorschau aktualisiert sich sofort bei Änderungen, ohne den offenen Editor oder andere Formulare zu schließen.
- Bestell-/Bauteilkarten lesen bevorzugt die bewusst gespeicherten Profilfarben. Keine Migration; Originaldateien unangetastet.

# 0.13.37 · Kompakte Filamente mit H2D-Düsenanzeige

- Farben direkt bei den Master-3MF-Farbpunkten ändern, hinzufügen und löschen, ohne zweite große Belegungskarte.
- AMS, AMS HT und externe Spulen in H2D auf linke/rechte Düse legen; dauerhaft im bestehenden Profil speichern.
- Kein Eingriff in Original-3MF oder gespeicherte Grammwerte und Druckkosten.

# 0.13.36 · Deutliche Kundenvarianten in der Bestellung

- Bestellpositionen zeigen Farbeigenschaften und weitere Kundenwünsche einzeln mit deutlichen Beschriftungen und Werten.
- Einzelbestellungen nutzen die volle Breite; Kundenauftrag und 3MF-Karten sind durch eigene Bereiche optisch getrennt.
- 3MF-Bauteilnamen bleiben als Druckvorlagen erkennbar, damit Katalogbezeichnungen nicht mit der bestellten Farbe verwechselt werden.
- Keine Änderungen an Bestelldaten, Versanddatum, Lager, Druckstatus oder Slicer-Verknüpfungen.

# 0.13.35 · Kompakte Produkt- und Bestellkarten

- Produktkatalog mit Modellfoto, aufklappbaren Varianten und Masterdateien je Drucker beziehungsweise Bauteil.
- Jede Datei zeigt nur Druckzeit, Materialverbrauch, kalkulierte Druckkosten und die hinterlegten Farben; Druckstatistiken und Prozente entfallen aus der Karte.
- Festfarben oder Wunschfarben werden dauerhaft je Master hinterlegt. Grammwerte und Druckzeit werden direkt im vorhandenen Mastereditor gepflegt, Filamentpreise aus der Bibliothek berechnet.
- Drei Slicer-Aktionen pro Datei für Bambu Studio, Orca und Snapmaker Orca; auf Geräten ohne Mac-Helfer wird die 3MF zur Verwendung im Slicer heruntergeladen.
- Bestellkarten enthalten Produktfoto, Modellname und Variante; große Ansicht zeigt Masterdatei, passende Farben, Kosten und Slicer-Zugriff auch je Bauteil.
- Bestehende Versandtermine, Ampeln, Countdown, Kundeninformationen, Status, Produktions- und Lagerbuchungen sowie lokale Auftragshistorie bleiben unverändert.

# 0.13.34 · 3MF-Filamentfarben ohne Prozentwerte

- Prozentangaben neben Filamentnamen in Master-3MF und Bestellübersichten entfernt, da der Anteil nicht laufend protokolliert wird.
- Filamentname, Farbpunkt, optional hinterlegte Grammwerte und bisherige Kostenberechnung bleiben erhalten.
- Bestehende Bestellungen, Druckprofile und 3MF-Dateien werden nicht verändert.

# 0.13.33 · Helle 3MF-Infokarten in Druckprojekten und Bestellungen

- Jede gespeicherte Master-3MF zeigt direkt Druckzeit, erfasste Druckanzahl, letzten protokollierten Druck, Grammverbrauch und aktuelle kalkulierte Druckkosten.
- Helle, mobiloptimierte Filamentübersicht mit Farbpunkten und tatsächlichen Prozentanteilen, sofern Verbrauchsdaten vorhanden sind.
- Der vorhandene Kostenrechner behält seine Etsy-Gebühren, Preisstufen und die gespeicherten Druckerkosten unverändert bei.
- Bambu- und Orca-3MF-Projekte werden beim ersten Abruf auf sichere Slicer-Metadaten geprüft; bestehende Originaldateien werden nicht verändert.
- Verbrauch und Druckzeit können je Datei ergänzt werden. Kalkulation nutzt hinterlegte Rollenpreise und die Strom-/Maschineneinstellungen des Kostenrechners; bei fehlenden Daten werden keine Preise erfunden.
- Gleiche Infokarten bei bereits bestehenden Etsy- und lokalen Bestellpositionen sowie Bauteilen dank Live-Verknüpfung.
- Auf dem Mac stehen „In Bambu Studio öffnen“ und „In Orca öffnen“ zur Verfügung. Der bestehende lokale Öffnen-Helfer unterstützt auch OrcaSlicer.
- Druckzähler wird bewusst nur über „Druck protokollieren“ erhöht. Daten von Lager, Bestellungen, 3MF und Druckprofilen bleiben erhalten.

# 0.13.32 · Filament-Einkaufsdaten & interne Codes

- Import / manuelle Bestellung: bereits gespeicherte interne Farbcodes können direkt ausgewählt und der zugehörigen Stammdatenfarbe zugeordnet werden; keine doppelte Vergabe.
- Kundenbeispiel Kastanienrot 10205, PLA Basic Refill: Bambu-Bestelltext ohne Händlerüberschrift wird erkannt, 9,00 € nach 7,99 € Produkt-Rabatt als tatsächlicher Gesamtpreis übernommen.
- Vor dem Speichern: Warnung bei unbekanntem Händler oder fehlenden Einkaufspreisen und verständliche Hinweise bei Farbcodekonflikten statt vermeidbaren HTTP-400-Fehlern.
- Falls „Speichern + erhalten“ nach erfolgreichem Speichern beim Wareneingang scheitert, verhindert die Oberfläche einen unbemerkten zweiten Bestellversuch.
- Bereits gebuchte Positionen mit unbekanntem Preis können fehlende Kosten und Händlerdaten ergänzen: vorhandene Lagerbestände bleiben unverändert, Wareneingänge werden nicht erneut gebucht, Kostenbuchungen centgenau nachgetragen.
- „Preis offen“ nur bei tatsächlich fehlenden Kosten: wenn der optionale Rechnungs-Gesamtbetrag leer ist, berechnet das System ihn aus den bereits bekannten Positionspreisen; bestehende Einträge werden korrekt dargestellt.
- Regressionstests für Refill-Import Kastanienrot (10205), Kostenkorrektur bei Teillieferungen und Schutz gegen doppelte interne Nummern.

# 0.13.31 · Lokale Bestellungen mit Versanddienstleister und Sendungsnummer

- Bei fertiggestellten lokalen Versandaufträgen kann vor „Versand bestätigen“ ein Versanddienstleister (Hermes, DHL, Deutsche Post, DPD, GLS, UPS, FedEx oder eigener Dienstleister) ausgewählt und optional die Sendungsnummer eingetragen werden.
- Versanddienstleister, Sendungsnummer und Zeitpunkt bleiben direkt in der lokalen Auftragshistorie sichtbar. Die Sendungsnummer lässt sich kopieren.
- Historie auch im Reiter „Bestellungen“ aufrufen, lokal nach Kundenname, Auftragsnummer, Versanddienstleister oder Sendungsnummer suchen, nach Status filtern und ältere Aufträge nachladen.
- Gemeinsamer Versand mehrerer Aufträge desselben Kunden wird nicht mehr automatisch vorausgewählt. Nur aktiv hinzugefügte Aufträge erhalten dieselben Sendungsdaten.
- Rückgängig gemachter Versand stellt die Buchung wieder her und löscht die gespeicherten Versanddaten. Abholung, Direktverkauf, alte Aufträge, Etsy und Lagerbuchungen bleiben kompatibel.

# 0.13.30 · Filament-Wareneingang mit Mengenprüfung

- Wareneingang zeigt je Position und Bestellung die bestellte, bereits erhaltene und noch offene Rollenanzahl getrennt an.
- Falsch erfasste Bestellmengen vor dem ersten Wareneingang direkt korrigierbar, zum Beispiel Jade-Weiß 10100 von 1 auf 3 Rollen bei 31,78 € Gesamtpreis. Keine automatische Einlagerung.
- Nach bereits erfolgter Buchung wird die nachträgliche Mengenänderung gesperrt, damit Lager- und Einkaufswerte erhalten bleiben.
- Rollenanzahl und Positionssumme aktualisieren sich in der manuellen Bestellmaske sofort; gespeicherte Bestellkarten zeigen die Mengen je Farbe.
- Regressionstests für Teillieferungen 2 + 1, Doppelbuchungsschutz, exakte Preisaufteilung und Löschen mit Bestandsrücknahme.

# 0.13.29 · Filamentimport: Echtzeitprüfung und Auswahlhilfen

- Gültige Pflichtfelder werden beim Tippen direkt freigegeben.
- Hersteller- und Materialvorschläge aus dem Katalog.
- Einheitliche Schreibweise bei Bambu Lab und anderen bekannten Herstellern.
- Keine Änderungen an bestehenden Lagerbeständen oder Bestellungen.

# 0.13.28 · Zwei hochwertige A4-Ausdrucke für lokale Bestellungen

- Der bisherige direkte PDF-Link wird durch eine verständliche Auswahl ersetzt: interner Werkstattauftrag oder Kundenbeileger. Bestehende und abgeschlossene lokale Bestellungen sind weiterhin nutzbar.
- Beide A4-Dokumente verwenden das bereits integrierte originale Print & Pulse Logo und ein sauberes, druckfreundliches Layout.
- Werkstattauftrag mit Kunde, Auftragsdaten, Ausführung, Fälligkeitsdatum, internen Notizen, Druck-/Qualitäts-/Verpackungscheckliste und Schreibplatz.
- Kundenbeileger mit Bestellübersicht, Wunschfarben, Varianten, Personalisierung und Dankestext – bewusst ohne Preise, interne Notizen oder Werkstattdaten.
- Authentifizierter PDF-Abruf innerhalb der aktiven Home-Assistant-Sitzung; nur echte PDF-Dateien werden gespeichert. Bei HTTP 401/403 erscheint eine verständliche Fehlermeldung statt eines fehlerhaften Downloads.
- PDF-Vorlagen bleiben vollständig lokal, erzeugen keine Lagerbewegungen und verändern keine Bestellungen.

# 0.13.27 · Filamentbestellungen verständlich prüfen und sicher löschen

- Importprüfung benennt jedes fehlende Pflichtfeld einzeln rot und öffnet Hersteller/Material automatisch, wenn dort etwas fehlt.
- Schaltfläche „Position bestätigen & weiter“ erklärt die Prüfung; erst „Speichern“ legt eine Bestellung an.
- Jede Position zeigt den Preis je Rolle an, auch während der Eingabe; bei nicht teilbaren Centbeträgen mit exakter Aufteilung (z. B. 31,78 € / 3 → 2 × 10,59 € und 1 × 10,60 €).
- Papierkorb an jeder gespeicherten Einkaufskarte und „Bestellung löschen“ im Wareneingang, jeweils mit Sicherheitsabfrage.
- Gelöschte, noch nicht erhaltene Bestellungen verändern weder Lagerbestand noch Filamentpreise.
- Bereits eingebuchte Rollen werden nur bei ausreichendem Lagerbestand transaktional zurückgebucht. Der bisherige Preis wird aus verbleibenden Einkäufen oder einer erfassten Ursprungspreisbasis rekonstruiert. Manuelle spätere Preisänderungen bleiben erhalten.
- Alle Bestellungen, Filamentstammdaten, vorhandenen Lagerdaten, Etsy-Aufträge und Druckaufträge bleiben von der Migration unberührt.

# 0.13.26 · Lokale Aufträge auf dem iPhone zuverlässig anlegen

- Produktvorschläge im mobilen Suchfeld lassen sich jetzt per Fingertipp übernehmen, auch wenn Safari beim Antippen die Tastatur ausblendet.
- Vorschläge stehen mobil direkt unter der Suche, haben größere Tippflächen und schließen nicht vorzeitig.
- Der Speichern-Bereich bleibt beim Scrollen besser erreichbar; unvollständige Positionen werden gezielt benannt.
- Zwei Positionen inklusive Varianten- und Farbauswahl werden mit einem zusätzlichen iPhone-WebKit-Test geprüft. Bestehende Aufträge und Lagerdaten bleiben unverändert.

# 0.13.25 · 3MF direkt vom Mac über Home Assistant sichern

- Einfacher neuer Hauptweg für Masterdateien: 3MF im macOS-Finder in `smb://HA-ADRESSE/share/print-pulse/3mf-eingang` kopieren, danach im Produktkatalog auswählen und übernehmen. Keine 3MF-Binärübertragung mehr durch den Home-Assistant-Ingress-Proxy.
- Netzwerkordner anzeigen/kopieren, Dateiliste aktualisieren, Dateiname und Größe auswählen, direkt für das aktuell gewählte Produkt/Variante/Drucker sichern.
- Datei bleibt unverändert im Eingangsordner, wird als eigenständige, geprüfte Masterversion abgelegt und erscheint sofort in der Druck- und Bestellansicht. Bereits gespeicherte 3MF-Dateien, Druckprofile, Bestellungen und Lagerbestände bleiben erhalten.
- Server übernimmt nur reguläre 3MF-Dateien aus dem fest hinterlegten Eingangsordner (maximal 100 MB), prüft ZIP-CRC und lehnt Verknüpfungen, Pfadmanipulation und unvollständige Dateien ab.
- Bisheriger Browser-Upload bleibt als Alternative bestehen.

# 0.13.24 · Master-3MF deutlich schneller hochladen

- Ingress-Streaming nutzt 2-MB-Dateiteile statt 128 KB: eine 6,7-MB-Datei benötigt nur noch vier statt rund 53 Teilübertragungen.
- Bei 413-Proxy-Fehlern oder Zeitüberschreitungen wird die Teilgröße weiterhin automatisch reduziert; abgebrochene Übertragungen bleiben fortsetzbar.
- Die Fortschrittsanzeige reagiert während des Transfers auf tatsächlich gesendete Bytes; die endgültige Speicherung wird weiterhin erst nach Serverbestätigung und Archivprüfung gemeldet.
- Lagerbestände, Bestellungen, Filamentzuordnungen und bestehende Master-3MF-Dateien bleiben unverändert.

# 0.13.23 · 3MF-Upload ohne Hänger bei 0 Prozent

- Home Assistant Ingress-Streaming aktiviert, damit POST-Dateiteile ohne vollständiges Proxy-Buffering an das Add-on weitergeleitet werden.
- Dateiteile auf 128 KB verkleinert. Jede Anfrage und die Upload-Vorbereitung erhalten verbindliche Zeitlimits; stockende Übertragungen werden kleiner erneut versucht.
- Fortschrittsanzeige mit nachvollziehbaren Statusmeldungen. Bei dauerhaftem Proxy-Fehler wird der Speichern-Button wieder freigegeben und die bereits übertragenen Teile bleiben zum Fortsetzen erhalten.
- Vorhandene Master-3MF-Dateien, Druckprofile, Produktionsaufträge und Lagerbestände bleiben unverändert.

# 0.13.22 · Große Master-3MF-Dateien zuverlässig speichern

- Upload von 3MF-Projekten bis 100 MB über kleine 512-KB-Teilstücke: kein 20-MB-Einzelupload mehr durch den Home-Assistant-Ingress-Proxy.
- Fortschrittsanzeige, automatische Wiederholung fehlgeschlagener Dateiteile und kleinere Teilstücke bei HTTP 413. Unterbrochene Übertragungen können mit derselben Dateiauswahl fortgesetzt werden.
- Upload-Teilstücke bleiben bis zur Bestätigung getrennt von Masterdateien; prüft Archiv-CRC und vollständige Übertragung, bevor eine neue, unveränderliche 3MF-Version gespeichert wird.
- Bestehende Masterdateien, Farbprofile, Druckerfreigaben, Bestellungen, Bauteile und Lagerdaten bleiben unangetastet.

# 0.13.21 · 3D-Druck-Kostenrechner nach Chargen- und Verkaufskosten

- Aufgeräumte responsive Print-&-Pulse-Oberfläche mit Live-Ergebnis, Preisstufen und ausklappbaren Kostenangaben.
- Druckkosten pro kompletter Charge und pro Stück, getrennt von verkauften Stückzahlen und Zahl der Bestellungen. Mehrfarbige Drucke und Suchfeld mit numerischer Lagerfarbensortierung.
- Hinterlegte Druckerstrom-/Anschaffungs-/Wartungswerte, Fehldruckreserve, konfigurierbarer Strom- und Arbeitsstundensatz sowie optionale Fixkostenumlage.
- Etsy-Gebühren inklusive Offsite Ads, Versandkosten, Rabatten, Listinggebühr USD/EUR und einstellbarer USt. auf Verkäufergebühren; Direktverkauf ohne Plattformgebühren.
- Preisempfehlungen mit Break-even/20/40/60 % Umsatzmargen inklusive aller Gebühren und optionaler ,90-/ ,99-Rundung.
- Rechner speichern ohne Druckerfreigaben zu verändern. Historische Kalkulationen bleiben erhalten; Katalogvormerkung ohne Etsy-Preisänderung.

# 0.13.20 · Master-3MF gezielt löschen

- Papierkorb neben jeder hinterlegten Master-3MF mit Dateiname in der Löschbestätigung.
- Entfernt gezielt die gespeicherte Datei und ihre Bauteil-/Bestellzuordnungen. Andere Dateien, Filamentprofile, Bestellungen und Lagerbestände bleiben erhalten.
- Filament-Bedarfsanalyse mit 50 g Standard und Etsy-Historie bleiben unverändert.
- Dateiliste und Anzahl aktualisieren sich direkt; fehlgeschlagene Löschvorgänge werden angezeigt.

# 0.13.19 · Safari 3MF Upload gegen Proxy- und Dateinamenfehler absichern

- Die bisherige 3MF-Upload-URL mit Dateinamen und anderen Parametern wird durch einen POST auf den festen Endpunkt ohne Querystring ersetzt. Produkt, Variante, Drucker und Originaldateiname werden getrennt in ASCII-sicheren HTTP-Headern übergeben.
- Umlaute und Sonderzeichen wie in „My_Acorn_beide_größen.3mf“ können übertragen und als Originaldateiname gespeichert werden; ältere Clients mit Query-Parametern bleiben kompatibel.
- Safari-Fehlermeldung „The string did not match the expected pattern“ wird bei HTML- oder leeren Proxy-Antworten durch HTTP-Status und aussagekräftige Fehlermeldung ersetzt. Ein Upload wird nur nach expliziter JSON-Bestätigung als erfolgreich markiert.
- Tests für deutschen Dateinamen, Browser-Upload ohne Querystring und HTTP-502-Ingress-Antwort.
- Masterdateien, Filamentprofile, Produktions-/Lagerbuchungen, Etsy-Historie und Bedarfsanalyse mit 50 g Standard bleiben unverändert.

# 0.13.18 · 3MF-Direktzugriff für alle vorhandenen Bestellungen

- Auch einfache Bestellpositionen ohne einzeln erfasste Bauteile zeigen das gespeicherte Master-3MF-Projekt direkt im Dialog (Dashboard und Bestellungen).
- Die 3MF-Zuordnung wird beim Öffnen der Bestellung aus dem aktuellen Produktkatalog geladen. Ältere Bestellungen brauchen weder Bearbeitung noch erneutes Anlegen.
- Bei genau einem passenden Druckprojekt (auch mehreren Revisionen mit gleichem Namen) erscheint der Slicer-Button automatisch. Bei mehreren unterschiedlichen Projekten kann eine Datei als Standard für die Produktvariante dauerhaft gespeichert werden.
- Der bestehende Mac-SMB-Helfer öffnet die Originaldatei ohne neue Installation; auf anderen Geräten bleibt der Download.
- Der Klick auf „Im Slicer öffnen“ ist unabhängig von der Produktionsbuchung. Etsy-Historie, Druckstatus und Filament-Bedarfsanalyse mit 50 g Standard bleiben unverändert.

# 0.13.17 · 3MF-Direktstart in der Bestellposition je Bauteil

- Im Bestellungs-Detaildialog erhält jedes separat druckbare Bauteil eine direkte 3MF-Aktion: „In Bambu Studio öffnen“ bzw. „In Snapmaker Orca öffnen“.
- Eindeutige Dateinamen wie Schale.3mf und Halter.3mf werden automatisch dem entsprechenden Bauteil zugeordnet. Bei mehreren möglichen Projekten gibt es eine explizite, dauerhaft speicherbare 3MF-Zuordnung.
- Die Zuordnung ist pro Bauteil, Variante und Drucker gespeichert, auf passende Dateien desselben Etsy-Produkts begrenzt und wird auch in bestehenden und späteren Bestellungen angezeigt.
- Öffnen startet ausschließlich den lokalen Slicer; bestehende Buttons „Drucken“, „Fertig“ und der Lagerbestand bleiben unabhängig und unverändert.
- Etsy-Historie und Filament-Bedarfsanalyse mit 50 g Standard bleiben unverändert.

# 0.13.16 · Master-3MF-Projekte übersichtlich anzeigen und direkt vom Netzwerk öffnen

- Master-3MF-Dateien als übersichtliche Projektkarten mit gut lesbarem Dateinamen, Drucker, Datum, Dateigröße und klar getrennten Bambu-/Snapmaker-Aktionen.
- Filamentbelegung, neue Uploads und Einrichtungsdetails sind aufklappbar. Bestehende 3MF-Dateien erscheinen zuerst und sind auch mobil gut bedienbar.
- Neuer Mac-Helfer öffnet bevorzugt die unveränderte Original-3MF aus der Home-Assistant-Samba-Freigabe unter /share/print-pulse/masterdateien. Die eindeutige Datei-ID identifiziert exakt die richtige Projektversion.
- Falls nötig, kann der Mac die lokale SMB-Freigabe einmalig verbinden. Ist sie nicht erreichbar, bleibt die lokale Dateiauswahl als Notlösung. Ein Browser-Download wird beim Öffnen nicht mehr automatisch ausgelöst.
- Bereits gespeicherte Masterdateien, Druckprofile, Filamentdaten sowie Etsy-Historie und Filament-Bedarfsanalyse mit 50 g Standard bleiben unverändert.

# 0.13.15 · Mac-Slicer: Downloadpfad erkennen und Datei auswählen

- Safari kann 3MF-Downloads anders benennen, blockieren oder in einem abweichenden Ordner speichern. Der lokale Helfer sucht jetzt auch im konfigurierten Safari-Ordner und in iCloud-Downloads.
- Falls keine eindeutige 3MF-Datei gefunden wird, öffnet sich eine native Dateiauswahl. Es wird keine zufällig ähnliche Datei ungefragt geladen.
- Der normale Download bleibt erhalten; neue Hilfe erklärt die sichere zweistufige Ausweichlösung.
- Für den verbesserten Mac-Helfer ist die einmalige Neuinstallation nötig. Bestehende Masterdateien werden nicht verändert.
- Etsy-Historie und Filament-Bedarfsanalyse mit 50 g Standard bleiben unverändert.

# 0.13.14 · Master-3MF direkt im Slicer öffnen

- Auf dem Mac pro Masterdatei „In Bambu Studio öffnen“ und „In Snapmaker Orca öffnen“.
- Einmalig installierbarer lokaler Mac-Helfer. Der Safari-Download bleibt durch die HA-Anmeldung geschützt; keine neue öffentliche Dateischnittstelle.
- 3MF-Dateien erhalten beim Slicer-Download einen eindeutigen Dateinamen. Die vorhandenen Download- und Speicherfunktionen bleiben erhalten.
- Etsy-Historie und Filament-Bedarfsanalyse mit 50 g Standard bleiben unverändert.

# 0.13.13 · Master-3MF: Farben visuell belegen und Speichermeldung korrigieren

- AMS-Plätze mit gut sichtbaren Farbfeldern, kurzen Farbnamen und internen Nummern statt endloser Filament-Dropdowns.
- Suche nach Farbe, Material, internem Code oder Hersteller-Farbcode; direkte Zuordnung per Farbkachel auch mobil.
- 3MF-Upload bestätigt das erfolgreiche Ablegen separat. Ein später fehlgeschlagenes Nachladen der Dateiliste wird nicht mehr fälschlich als Upload-Fehler ausgegeben.
- Direkt im Dialog wird angezeigt, ob Filamentbelegung oder 3MF-Datei gespeichert wurde. Bestehende Profile, Masterdateien und Druckerzuordnungen bleiben erhalten.

- Die Etsy-Historie und die Filament-Bedarfsanalyse mit 50 g Standard bleiben unverändert.

# 0.13.12 · Filamentbestellung ohne Screenshot

- Neuer Standard: Filamentbestellung direkt manuell eintragen. Bestehende Farben per Suche nach Bambu-Code, internem Code, Material oder Farbe übernehmen.
- Neue Farbe direkt beim Erfassen in die Bibliothek aufnehmen. Dabei werden die Angaben erst beim Speichern angelegt und vorhandene Stammdaten nicht ohne Rückfrage verändert.
- Einfache Positionen: Menge, Spule/Refill und Preis; zusätzliche Daten nur bei Neuanlage. Mehrere Positionen als eine Bestellung speichern.
- Foto-/Textimport bleibt optional. Wareneingang nur nach ausdrücklicher Buchung.
- Die Etsy-Historie und die Filament-Bedarfsanalyse mit 50 g Standard bleiben unverändert.

# 0.13.11 · Lange Bambu-Screenshots zuverlässiger importieren

- OCR liest lange Screenshots in mehreren kürzeren Abschnitten und wählt das vollständigere Ergebnis.
- Eine einzelne erkannte Filamentrolle aus einem langen Screenshot gilt nicht mehr als vollständige Bestellung. Stattdessen erscheint eine verständliche Fehlermeldung.
- Fehlende erkannte Hersteller-Farbcodes werden für die Vollständigkeitsprüfung berücksichtigt.
- Keine automatische Lagerbuchung. Vorhandene Filamente, Etsy-Historie und die Bedarfsanalyse (50 g Standard) bleiben erhalten.

# 0.13.10 · Bambu-Bestelldetails vollständig erkennen

- Bambu-Shop-Bestelldetails aus langen iPhone-Screenshots werden als Zahlungsübersicht statt als E-Mail-Format erkannt. Material, Farbcode, Spulenmenge und Positionspreis können dabei auf getrennten Zeilen stehen.
- Doppelte Artikel aus dem Fortschrittsbereich werden ignoriert; Mengenrabatte und Gratisrollen bleiben korrekt.
- Bei fehlenden Produktzeilen wird deutlich vor dem Speichern gewarnt und eine unvollständige Übernahme blockiert.
- Etsy-Historie, Filament-Bedarfsanalyse mit 50 g Standard und getrennte Wareneingangsbuchung sind unverändert.

# 0.13.9 · Filamentimport fürs iPhone: eine Position nach der anderen

- Mobil werden nicht länger mehrere Positionen gleichzeitig aufgeklappt. Ein Bearbeitungsbereich, kompakte Liste und „Geprüft · nächste Position“ sorgen für deutlich weniger Scrollen.
- Erweiterte Stammdaten nur bei Bedarf aufklappen; manueller Import, Nachbearbeitung, Mehrfachauswahl und getrennte Wareneingangsbuchung bleiben.
- Importfehler erscheinen direkt unter der Dialogüberschrift. Zu große Fotos werden vor dem Upload automatisch verkleinert, PDFs über 12 MB sofort gemeldet; Bestelltext aus der Zwischenablage wird direkt eingelesen.
- Beim Wechsel zwischen Positionen bleiben bestätigte Katalogänderungen erhalten.
- Die Etsy-Historie und die Filament-Bedarfsanalyse mit 50 g Standard bleiben unverändert.

# 0.13.8 · Filament-Sammelimport mit manueller Bearbeitung

- Kompakte Bestellliste mit automatischer Erkennung und direkter Anzeige, wie viele Positionen zugeordnet, neu oder noch zu prüfen sind.
- Nur unklare Positionen automatisch geöffnet. Jede Farbe, Menge, Verpackung, jeder Herstellercode und Preis bleibt jederzeit manuell änderbar.
- Kopierten Bestelltext oder Screenshot direkt einfügen, Dateien weiterhin hochladen, Positionen auswählen und gemeinsam bearbeiten; nach bestätigter Prüfung alle gesammelt übernehmen.
- Wareneingang und Teilbuchungen bleiben getrennt. Etsy-Historie und Filament-Bedarfsanalyse (50 g Standard) bleiben erhalten.

# 0.13.7 · Filamentbestellungen und sicherer Wareneingang

- Filamentbestellungen mit Bild-/PDF-/Textimport, vollständiger Positionskorrektur und neuem Bestellarchiv.
- Wareneingang mit Teillieferungen, idempotenten Buchungen, Preis- und Kataloghistorie; Geschenkrollen verändern den letzten bezahlten Preis nicht.
- Lokale Texterkennung via Tesseract (de/en), PDF mit pdftotext; unklare Einträge bleiben prüfpflichtig.
- Bestehende Etsy-Historie und Filament-Bedarfsanalyse mit dem 50 g Standard bleiben erhalten; Kauf- und Lagervorgänge sind davon getrennt.

# 0.13.6 · Bambu-Hersteller-Farbnummer sicher speichern

- Manuell eingetragene Bambu-Farbnummern und HEX-Werte werden beim Speichern nicht mehr von der automatischen Farbzuordnung überschrieben.
- Die Erfolgsmeldung setzt einen Abgleich der Hersteller- und internen Farbcodes mit der Datenbankantwort voraus.
- Filament-Einkaufsanalyse (50 g Standard) und Etsy-Historie bleiben unverändert.
- Bestehende Bestände und Einkaufspositionen werden nicht verändert.

# 0.13.5 · Filament-Einkauf und Etsy-Historie: HA-Startreparatur

- Die neue Bedarfsanalyse mit 50 g Standard verwendet wieder alle erforderlichen Python-Module im Docker-Image.
- Der Startfehler nach 0.13.4 ist behoben, Bestands- und Einkaufsdaten werden nicht geändert.
- Dockerfile-Regressionstest verhindert das versehentliche Auslassen neuer Module.

# 0.13.4 · Filamentbedarf und Einkauf optimieren

- Neue Bedarfsanalyse im Filament-Einkaufswagen, mit 14 Spulen und 60 Tagen voreingestellt.
- 50 g pro Artikel als pauschale Standardschätzung, vorhandene echte Profil-Grammwerte gehen vor.
- Farbzuordnung anhand eindeutiger Etsy-Varianten, Bauteile, Master-3MF-Filamentzuordnung und Kostenprofile.
- Rückwirkende Etsy-Historie ab Juli 2025 separat importierbar. 30- und 90-Tage-Verbrauch begründen die Prognose.
- Keine ungeprüfte Lageränderung; Empfehlungen müssen explizit zur Einkaufsliste übernommen werden.
- Preise sind die bereits gepflegten Filamentpreise, keine Live-Bambu-Preise.

# 0.13.3 · Lokale Bestellungen mit Übergabestatus

- Fertige lokale Aufträge erscheinen automatisch als „Abholbereit“ und verlieren den roten Produktions-Countdown, auch wenn sie vor dem Update angelegt wurden.
- Druckkosten und optionale Etsy-Kalkulation bleiben verfügbar und unverändert.
- Neuer Übergabedialog: vom Kunden abgeholt, an Dritte mitgegeben (Name optional), persönlich ausgeliefert oder versendet.
- Mehrere abholbereite Aufträge desselben Kunden können gemeinsam und atomar übergeben werden; unfertige Aufträge bleiben aktiv.
- Übergabedatum, Art und Empfänger werden im lokalen Archiv gespeichert. A4-PDFs bleiben auch bei abgeschlossenen Aufträgen verfügbar.
- Versehentliche Übergaben lassen sich für neu dokumentierte Übergaben inklusive korrekter Lager-Rückbuchung rückgängig machen; ältere Abschlüsse bleiben unverändert.
- Etsy-Bestellungen, bereits gebuchte Bestände und direkte Verkäufe werden nicht umgestellt.

# 0.13.1 · Druckdauer wie Bambu und optionale Etsy-Kalkulation

- Druckdauer direkt in Stunden und Minuten eingeben; serverseitig werden weiterhin Minuten gespeichert.
- Standardmäßig nur Druckkosten je Stück (Material, Strom, optionale Maschinenkosten). Kein Verkaufspreis erforderlich.
- Etsy-Berechnung über eigenes Kästchen aktivierbar; berücksichtigt Verkauf, Arbeitszeit, Versand je Bestellung, Stück je Bestellung und Etsy-Gebühren.
- Ausgangswerte Deutschland: 6,5 % Transaktion, 4 % + 0,30 EUR Zahlungsbearbeitung, 0,20 USD Listing, 15 % bzw. 12 % Offsite Ads nur bei zugeschriebenen Verkäufen.
- Gebühren-online-Aktualisierung prüft Etsy-Hilfeseiten und den EZB-USD-Kurs; bei nicht eindeutig verifizierbaren Angaben bleiben frühere Gebühren bestehen.
- Bereits gespeicherte Kalkulationen und geprüfte Druckerfreigaben bleiben erhalten; keine Änderungen an Bestell- oder Lagerbuchungen.
- Transparenter Hinweis auf nicht pauschal enthaltene Etsy-Ads-Klickkosten, Etsy Plus und eventuell anfallende USt. auf Verkäufergebühren.

# 0.13.0 · Vernetzter Rechner und geprüfte Drucker

- Neuer Reiter „Rechner“: Kostenkalkulation je Etsy-Produkt, Variante und Drucker, inklusive Mehrfarbenverbrauch, Strom, Maschine, Arbeitszeit, Verpackung, Versand, Plattformgebühren, Gewinn und Marge.
- Filamentfarben, interne Nummern und gespeicherte aktuelle Filamentpreise aus der vorhandenen Lagerverwaltung übernehmen; optionale Vorschlagsbelegung aus Master-3MF-Profilen.
- Druckerfreigabe getrennt für H2D, P1S Old, P1S New, Snapmaker U1, A1 mini und Prusa MK4. Freigabe ausschließlich nach tatsächlich gutem Testdruck; Status und Qualitätsnotiz speichern.
- Produktkatalog, Produktkarten und Auftragskarten zeigen Kalkulationszugang bzw. Druckerfreigaben.
- Prioritäten zeigen freigegebene Drucker und bekannte freie Maschinen; pro Drucker filterbar. Fehlende Druckerfreigaben bleiben sichtbar. Kundenliefertermine bleiben vor Lagerauffüllung; keine automatische Fernsteuerung.
- Investitionsrechner für Anschaffung, Zusatzkosten, zusätzliche verkaufte Stück und daraus abgeleitete Amortisation; speicherbare Szenarien.
- Historische Kostenschnappschüsse je gespeicherter Kalkulation, additive separate SQLite-Tabellen ohne Änderungen an Bestellungen oder Lagerbuchungen.
- Regressionstests für Preisänderungen, Varianten, Druckerfreigaben, Unvollständigkeit und Investitionen.

## 0.12.14 · Druckempfehlungen ausblenden und nachrücken lassen

- Kleiner Papierkorb neben „Druck vorbereiten“ bzw. „Bauteil öffnen“ bei Empfehlungen für Lagerauffüllung und Vorproduktion.
- Entfernte Vorschläge werden serverseitig gespeichert, auch nach Neuladen oder beim Wechsel zwischen Tablet, Mac und iPhone ausgeblendet und durch den nächsten passenden Vorschlag ersetzt.
- „Ausgeblendete Empfehlungen“ erlaubt das gezielte Wiederherstellen. Tatsächliche Kundenaufträge bleiben sichtbar und können nicht versehentlich entfernt werden.
- Keine Löschung von Etsy-Artikeln, Lagerbeständen oder Buchungen. Neue Regressionstests prüfen Speichern, wiederholtes Ausblenden und Wiederherstellen.

## 0.12.13 · Fertigmeldung je Bestellposition rückgängig machen

- Dezenter Button „↶ Fertig rückgängig“ im Positionsdialog, inklusive Stückzahlkorrektur für Teilmengen.
- Normaler Auftragsdruck: atomare Rücknahme von fertigen Kundenstücken und dem zugehörigen gezählten Fertigwarenbestand; kein erneuter Druckauftrag und keine Doppeleinlagerung.
- Bauteilaufträge: Fertigmenge zurücksetzen und zuvor verbrauchte, dem Auftrag zugeordnete Bauteile wieder für den Auftrag freigeben, ohne freien Bestand künstlich zu erhöhen.
- Lokale Sonderanfertigungen: Fertigmenge wieder auf offen setzen, ohne Fertigwarenbestand anzufassen.
- Schutz vor doppeltem Rückgängig, ungültigen Mengen, versendeten Aufträgen und negativen Beständen; Regressionstests für alle drei Produktionsarten.

# 0.12.9 · Einzeilige Navigation und Dashboard

- Dashboard statt „Aufträge & Druckplan“.
- Einheitliche Reiter: Dashboard, Bestellungen, Lagerbestand, Produktkatalog, Filament, Drucker.
- Alle sechs Reiter in einer Zeile; auf kleinen Bildschirmen seitlich wischbar statt zweizeilig.
- CSS-Cache-Busting und Browser-Test für die Navigation. Keine Änderung an Lager- und Auftragsdaten.

# 0.12.8 · Eigene Bereiche für Bestellungen und Regalbestand

- Umbenennung „Produktion“ → „Aufträge & Druckplan“ und neue Reiter „Bestellungen“ sowie „Lagerbestand“.
- Bestellungen in Listen- oder Kachelansicht mit mehr Informationen, Suche, Statusfilter und Sortierung. Die bisherige große Bestellansicht und der kompakte Dashboard-Überblick bleiben erhalten.
- Lagerbestand mit Produktbildern, Farb-/Variantenzeilen, verfügbarem Bestand und Bauteilen. Bearbeiten oder über +1 Rückläufer einlagern, ohne Etsy zu verändern.
- Für Bauteile optionales, updatefest gespeichertes Farbfeld und übersichtliches Hauptformular mit eingeklappten erweiterten Feldern.
- Tests für neue Ansichten und Farbfeld ergänzt.

# 0.12.7 · Auftrags-Großansicht

- Neue Vergrößern-Taste auf jeder kompakten Bestellkarte, bestehender Details-Button öffnet identisches Fenster.
- Breites, responsives Bestellfenster mit Mengenüberblick, größerem Produktbild und sichtbaren Produktionsaktionen.
- Mehrere Positionen werden auf breiten Geräten in zwei Spalten, auf Mobilgeräten untereinander dargestellt.
- Bestehende Etsy-, Lager- und Auftragslogik unverändert.

# 0.12.6 · Komfortables Schließen aller Dialoge

- Klick oder Tippen neben Dialogen schließt diese; X und Escape nutzen dieselbe Sicherheitsprüfung.
- Geänderte Formularinhalte werden vor dem Verwerfen abgefragt; laufende Speicheraktionen bleiben geschützt.
- Innenklick und Drag-Start im Dialog lösen kein Schließen aus; keine Änderungen an Lager- oder Bestelldaten.

# 0.12.5 · A4-Kundenaufträge als PDF

- Lokale Bestellkarten und Details: „Auftrag A4 · PDF“ als Download-Button.
- Bündelt alle offenen lokalen Aufträge zum selben Kundennamen, mit individuellen Auftragsnummern und Terminen sowie allen Positionen.
- A4-Dokument mit Kopfzeile, sauber umgebrochenen Details und Seitenzahlen. Interne Notizen, Etsy-Aufträge und abgeschlossene Aufträge bleiben draußen.
- Keine Rechnung: Verkaufspreise werden im lokalen Auftrag noch nicht gespeichert.
- PDF nur während des Downloads im Speicher erstellt; kein dauerhaftes Ablegen von Kundendaten.

# 0.12.4 · Nachdruck-Post-its & Produktfilter

- Produktkarten tragen ein kleines, nicht klickbares Post-it mit gesamter offener Nachdruckmenge.
- Die Post-it-Farbe passt sich automatisch an die **vorhandene Karten-Akzentfarbe** an; keine zusätzliche Ampellogik und keine Anzeige bei null.
- Bauteilprodukte zeigen ihren echten Nachdruckbedarf. Produktfilter sind kontrastreicher und erhalten Live-Zähler.
- Keine Änderung an Etsy-API, physischen Lagerständen, Filamentverwaltung oder Druckbuchungslogik.

# 0.12.3 · Dashboard umgestaltet und lokaler Etsy-Abgleich korrigiert

- Hero-Kennzahlen reduzieren auf „Nachdrucken“ und „Versand kritisch“; direkte Navigation zu den betreffenden Produktions- und Bestellansichten.
- Hinweise übersichtlicher; prominentere vier Bereiche mit Icons; Druckerstatus gleich darunter, vor den aktuellen Bestellungen.
- Responsive Darstellung für Tablet, Mac-Split und Handy ohne Verlust der bisherigen Druckerinformationen.
- Lokalaufträge `LOK-…` nicht mehr als Etsy-Receipts abrufen; dadurch keine HTTP-400-Abfrage für lokale Bestellnummern.

# 0.12.2 · Filament-Einkaufsliste automatisieren

- Einkaufsliste und Spulenverwaltung zeigen während eines laufenden Vorgangs Ladeanimation und Status; zeitlich begrenzte Anfragen lösen graue, lange Wartezustände und prüfen anschließend den Bestand.
- Preiseingabe: ohne Kommatippen fortlaufend Cent eingeben. Beispiel: 1990 zeigt 19,90 €.
- Letzte volle Spule angebrochen oder bisher positive volle Stückzahl auf null korrigiert: einmal eine Rolle auf die Einkaufsliste setzen, wenn nicht bereits vorgemerkt.
- Keine automatischen Bestellungen, keine Verdoppelung vorhandener Einkaufsmengen; Lager, Codes und Druckprofile bleiben geschützt.

# 0.12.1 · Interne Filamentcodes 2.1, 2.2, 2.10

- Hauptfarbe und Farbton über Punkt nummerieren (z. B. 2 für Weiß, 2.1 und 2.2 für Weißtöne, 2.10 für den zehnten Farbton).
- Eindeutige Textkennungen und numerische Sortierung der Untercodes, ohne Dezimalzahlen zu verwenden.
- Kommaeingaben über die deutsche Smartphone-Tastatur werden mit Punkt gespeichert; Bestände, Preise, Einkaufsliste und Druckprofile bleiben erhalten.

# 0.12.0 · Lokale Aufträge mit Varianten und Personalisierung

- **+ Lokale Bestellung** führt Produkt-Vorschläge beim Tippen und die tatsächlich gespeicherten Varianten direkt aus dem Katalog zusammen. Verschiedene Größen/Farben können als mehrere Auftragspositionen angelegt werden.
- Pro Position Stückzahl, Wunschfarbe, Gravur/Personalisierung und Hinweis. Kundendaten, Abholung/Versand, Datum und Auftragsnotiz für den gesamten Auftrag.
- Offene lokale und Etsy-Aufträge erscheinen in denselben Dringlichkeits- und Produktionsansichten; Sonderfertigungen werden ohne automatisches falsches Lagerbuchen separat geführt.
- Fertigmeldung, Übergabe, Stornierung, Sofortverkauf mit Transaktionsschutz, Endterminänderung und dauerhafter lokaler Historie.
- Updatefeste separate Datensätze, ohne Änderungen an Etsy-Zugang oder Master-3MF-Dateien.

# 0.11.49 · Bauteilvorrat direkt und schneller bearbeiten

- Plus/Minus, direkte Mengeneingabe, Sammeländerungen sowie Start/Fertig/Abbruch von Vorratsdruckmengen erhalten nach der bestehenden transaktionalen SQLite-Buchung nur noch die bestätigten geänderten Bauteile. Die teure vollständige Etsy-/Produktübersicht wird für diese Aktionen nicht mehr pro Klick neu berechnet.
- Nur die betroffene Produktionskarte und relevante Auftragshinweise/Druckprioritäten werden unmittelbar aktualisiert; die übrigen Produktkarten, der Katalog und Eingabefelder bleiben unberührt. Das Mengenfeld öffnet ohne Gesamt-Render.
- Bereits laufende Hintergrundabfragen können einen neuen Lagerwert nicht überschreiben. Sammelbuchungen und konkurrierende Änderungen behalten ihre atomaren Prüfungen. Buchungsverlauf, Etsy-Aufträge, Fertigwaren, Druckprofile, Master-3MF und gesicherte Bestände bleiben erhalten.
- HTTP-Regressionstest für den schlanken Buchungsweg, Bestandsbestätigung, veraltete Eingaben und Audit-Protokoll ergänzt.

# 0.11.47 · Bauteilvorrat direkt auf der Produktionskarte ändern

- Jede Vorratsposition auf einer Vorproduktionskarte hat jetzt kleine **− / Menge / +**-Bedienelemente. Plus und Minus buchen jeweils genau ein Teil atomar in derselben lokalen Bauteildatenbank wie die ausführliche Bearbeitung.
- Antippen der angezeigten Menge öffnet direkt in der Kartenzeile ein numerisches Eingabefeld. Enter oder das grüne Häkchen speichert; beim Verlassen des Zahlenfeldes wird die Änderung ebenfalls übernommen.
- Im Fenster **Bauteile / Vorrat bearbeiten** gibt es jetzt den Button **Alle geänderten Bestände speichern**. Mehrere Zahlen können damit in einer einzigen atomaren Buchung gespeichert werden; vorher mussten sie einzeln bestätigt werden.
- Absolutbuchungen verhindern das unbemerkte Überschreiben zwischenzeitlich veränderter Bestände; Plus/Minus ist gegen negative Lagerbestände abgesichert.
- Die Produktionskarte liest nach jeder Bestandsbuchung unmittelbar dieselben gespeicherten Mengen. Etsy-Angebotsmengen, fertige Produktvarianten, Bauteildefinitionen, laufende Aufträge und Master-3MF-Dateien werden nicht zurückgesetzt.
- Synthetische Funktionstests und Browsertests für direkte Mengenänderung, gespeicherte Werte und gemeinsame Bestandsquelle ergänzt.

# 0.11.46 · Vorproduktions-Schalter bleibt bei der Katalogsuche sichtbar

- Behoben: Beim Tippen in die Suche des Produktkatalogs wurden die Bauteil-/Vorproduktions-Schalter ausgeblendet; beim Löschen des Suchbegriffs blieben sie bis zum Tabwechsel verschwunden.
- Ursache: Die Suche hatte beim Laden die ursprüngliche Katalog-Renderfunktion gespeichert, bevor die Vorproduktions-Erweiterung diese ersetzte. Der Such-Listener ruft jetzt immer die aktuell gültige Darstellung auf.
- Regressionstest ergänzt: Suche nach einem Artikel, Suche löschen, erneut suchen – der Schalter bleibt in jeder Ansicht vorhanden.
- Keine Änderung an Lagerbeständen, Etsy-Synchronisation, Vorproduktions-Einstellungen, Bauteilen oder 3MF-Dateien.

# 0.11.45 · Etsy-Produktimport über Einstellungen

- **Einstellungen → Etsy-Produktimport**: neue aktive Etsy-Listings stehen als Vorschläge mit Titel und ID bereit. Einzelimport oder Sammelimport (maximal 20 pro Vorgang), ohne zusätzliche Dashboard-Karten.
- **Neue Etsy-Artikel suchen** fragt die aktiven Shop-Listings direkt bei Etsy ab. Ein täglicher Katalogabgleich erkennt ebenfalls unbekannte Etsy-IDs und legt sie in der Importliste ab.
- Bestehende Produkte werden anhand der Etsy-Listing-ID beim Katalogabgleich weiterhin aktualisiert; neue Produkte erscheinen erst nach bewusst bestätigtem Import in Produktion und Produktkatalog. Bereits importierte IDs werden nicht doppelt angelegt.
- Ein Import muss gültige Varianten bei Etsy erhalten; sonst bleiben die Vorschläge erhalten. Vorhandene Lagerbestände, Bauteile, Etsy-Auftragsbuchungen und Master-3MF-Dateien werden nicht zurückgesetzt.
- Die Produktsuche kann bekannte, auf Etsy aktive Produkte nach einem veralteten lokalen Status wieder sichtbar machen. API-Limits und laufende Synchronisationen bleiben geschützt.

# 0.11.44 · Produktionsübersicht mit sichtbaren Farben

- Etsy-Bestelldetails zeigen direkt den bestellten Artikel, die gewählten Ausführungen und Farbwerte in gut lesbaren Feldern.
- Pro Auftragsposition wird der nächste konkrete Arbeitsschritt hervorgehoben: Drucken, aus Bauteillager zuordnen, laufender Druck, fehlender Vorrat oder Montage.
- Vorproduktions-Bauteile haben größere Namen, farblich klar getrennte Status und weiterhin dieselben Buchungsaktionen.
- Buchungshinweise sind einklappbar. Die Dialogansicht passt sich Wandtablet, Desktop, Split View und Handy an.
- Keine Änderung an Etsy-Daten, vorhandenen Bauteilen, Lagerbeständen oder Buchungslogik.

# 0.11.43 · Schnelle Lagerbearbeitung ohne graue Karten

- Bei Bestandsänderungen werden nicht mehr sämtliche Produktkarten und Bedienelemente deaktiviert. Eine dezente Meldung „Änderung wird gespeichert …“ zeigt die laufende Buchung an; Doppelbuchungen bleiben blockiert.
- Nach einer erfolgreichen Buchung aktualisiert sich die Oberfläche einmal statt zweimal.
- Unveränderte Serverantworten verursachen keinen neuen Kartenaufbau. Identische HTML-Karten werden gar nicht erneut verarbeitet.
- Der DOM-Abgleich großer Variantenlisten verwendet jetzt eine lineare Zuordnung statt wiederholter quadratischer Suchen.
- Die reine Hintergrundanzeige aktualisiert sich alle 15 statt alle 5 Sekunden. Während Bearbeitungsdialogen und bei ausgeblendeter App wird keine neue Gesamtansicht gezeichnet. Beim Zurückwechseln wird aktualisiert.
- Noch laufende alte Hintergrundanfragen überschreiben keine neueren Lagerbuchungen mehr.
- Der Server fasst Etsy-Aufträge und Druckjobs für den Status einmalig je Artikel/Variante zusammen, statt wiederholt vollständige Listen zu durchsuchen.
- Bestehende Lager-, Bauteil-, Etsy- und Master-3MF-Daten bleiben unverändert erhalten.

# 0.11.42 · Punkt 3: Buchungssicherheit, Verlauf und verifizierte Datensicherung

- Etsy-Versandabgleich korrigiert: Der SELECT der Auftragsdruck-Buchung berücksichtigt jetzt auch `assembled`. Dadurch werden bereits montierte Kundenaufträge nicht erneut vom Fertigwarenbestand abgebucht und der Abgleich bricht nicht mehr wegen eines fehlenden Feldes ab.
- Änderungen an Fertigwarenbestand, Bauteilvorrat, laufenden Druckmengen, Auftragsteilen, Montage sowie Etsy-Auftragsstatus werden ab diesem Update direkt innerhalb derselben SQLite-Transaktion in `pp_audit` erfasst; zurückgerollte Buchungen hinterlassen keinen falschen Verlauf.
- Im Menü **Einstellungen → Buchungsverlauf & Datensicherung** stehen die neuesten 80 Buchungen mit Vorher-/Nachherwerten und eine Schaltfläche **Sicherung als ZIP herunterladen** zur Verfügung.
- Die ZIP enthält eine konsistente SQLite-Sicherung per Backup-API, die registrierten und zusätzlichen Master-3MF-Dateien, eine Prüfsummenliste und ein Manifest. Bei fehlenden registrierten 3MF-Dateien bricht der Download ab statt eine unvollständige Sicherung auszugeben.
- Vor dem Download werden alle Dateiprüfsummen geprüft, die Datenbankintegrität kontrolliert und die komplette Sicherung probeweise in ein separates temporäres Verzeichnis wiederhergestellt. Es gibt bewusst **keine** automatische Rücksicherung in die laufende Datenbank.
- Archiv und Datenbank enthalten Etsy-Zugangs-/Refresh-Daten: heruntergeladene ZIP vertraulich aufbewahren. Keine Änderungen an vorhandenen Beständen oder 3MF-Dateien; die SQLite-Migration ist wiederholbar.
- Regressionstests für idempotente Etsy-Versandabbuchungen, Journal/Rollback, Sicherung/Wiederherstellung, fehlende 3MF-Dateien und die geschützte HTTP-Ausgabe ergänzt.

# 0.11.41 · Dein nächster Druck – priorisierte Produktionsübersicht

- Auf der Produktionsseite steht unter den aktuellen Etsy-Bestellungen und vor den Produktkarten eine kompakte Liste „Als Nächstes drucken“.
- Sortierung: (1) offene und noch nicht produzierte Etsy-Auftragsmengen nach Versandtermin, (2) Vorratsbauteile mit freiwillig hinterlegtem Auffüllziel, (3) Fertigwarenvarianten mit belegten Verkäufen der letzten 30 Tage und echtem Nachdruckbedarf.
- Bis zu drei Vorschläge sofort sichtbar; „Alle Vorschläge anzeigen“ klappt den Rest aus. Je Eintrag führt eine Schaltfläche direkt zur richtigen Bestellung, Bauteilverwaltung oder zur Druckvorbereitung der passenden Variante. Kein Drucker wird ferngestartet.
- Bereits vorhandene Fertigware und als „Im Druck“ gemeldete Auftrags-, Varianten- und Vorratsbauteildrucke werden berücksichtigt, um Doppelvorschläge zu verhindern. Nicht gezählte klassische Lagerbestände werden zur Prüfung statt als sichere Druckempfehlung angezeigt.
- Gemeinsame Vorratsbauteile erhalten ein optionales Auffüllziel (0 = keine automatische Auffüllempfehlung) und getrennte Aktionen „+ Im Druck“, „Fertig“ und „Abbruch“. Fertigmelden erhöht erst dann ihren physischen Bauteilbestand.
- Kundenbezogene fehlende Bauteile haben Vorrang vor Lageraufbau; Mengen anderer Etsy-Varianten werden nicht als freie Bestände oder Auftragsdrucke interpretiert.
- Darstellung responsiv für Home Assistant, den Mac im Split View und das 11-Zoll-Wandtablet. Keine zusätzliche Hauptnavigation, keine Änderungen an Etsy-Artikeln und keine Rücksetzung bestehender Lagerdaten.

# 0.11.40 · Bauteilvorrat direkt auf Produktionskarten

- Wenn „Vorproduktion verwenden“ eingeschaltet ist, zeigt die Produktionskarte die tatsächlich gespeicherten Bauteile samt gemeinsamem Vorrat (z. B. „Geist Weiß – 8 × im Vorrat“) und variablen Bauteilen („Buch – Nach Auftrag“).
- Die große Etsy-Variantenliste, „Noch zählen“, variantenspezifische Nachdruckhinweise und der allgemeine „In Druck“-Knopf verschwinden aus der normalen Kartenansicht dieses Produkts. Stattdessen öffnet ein großer Button direkt „Bauteile / Vorrat bearbeiten“.
- Bereits gepflegte Fertigvarianten bleiben unter „Fertige Varianten (optional)“ erreichbar; nichts wird gelöscht oder zurückgesetzt. Ohne Vorproduktionsschalter bleibt die bisherige Produktkarte unverändert.
- Produktionskennzahlen und Filter ignorieren die irreführenden Variantennachdrucke aktivierter Bauteilartikel und beziehen echten Bauteildruck für Etsy-Bestellungen ein. Etsy-Verfügbarkeitswarnungen bleiben bestehen.
- Die vollständigen Produktfotos bleiben frei von zusätzlichen Lager-Overlays. Responsive für Home Assistant, Mac Split View und 11-Zoll-Tablet.

# 0.11.39 · Vorproduktions-Schalter im Produktkatalog sichtbar

- Der Home-Assistant-Webserver erlaubt jetzt auch die neue Datei `components-ui.js`. In 0.11.38 wurde sie zwar ausgeliefert, aber mit HTTP 404 blockiert. Deshalb fehlten die Vorproduktions-Schalter im Produktkatalog.
- Jeder aktive Etsy-Artikel zeigt nach dem Update den zunächst ausgeschalteten Schalter „Vorproduktion verwenden“ und nach Aktivierung „Bauteile verwalten“.
- Keine Änderung an bereits gespeicherten Lagermengen, Bauteilen, Bestellungen, Druckprofilen oder 3MF-Dateien.

# 0.11.38 · Vorproduktion und gemeinsame Bauteile pro Etsy-Produkt

- Im Produktkatalog hat jedes aktive Etsy-Produkt einen eigenen, zunächst ausgeschalteten Schalter „Vorproduktion verwenden“. Ein aktivierter Artikel bietet „Bauteile verwalten“.
- Standardbauteile können gemeinsam über alle Varianten bevorratet werden; variable Bauteile werden auf Wunsch anhand einer Etsy-Variation erst bei Bestellung gedruckt.
- Die Bauteilmenge je Verkaufseinheit und eine optionale Setgrößen-Eigenschaft lassen sich je Bauteil hinterlegen.
- Im Etsy-Auftrag werden Vorratsbauteile zugeordnet, Farbteile gedruckt und der fertige Zusammenbau bestätigt, ohne den allgemeinen Fertigwarenbestand doppelt zu verändern.
- SQLite-Bestände bleiben nach Updates erhalten. Der klassische Ablauf bleibt bei ausgeschaltetem Schalter unverändert.

# 0.11.37 · Schnellaktionen und geschützte Bestellungen

- Direkte Schnellaktionen für Drucken, Aus Lager und Fertig ohne unnötige Mengendialoge; fertig zugeordnete Auftragsdrucke werden vor Zweitzuordnung geschützt.

# 0.11.36 · Einheitliche Filament-Buttons in Split View und auf dem Tablet

- „Shop“, „Auf Liste“, „Rollen“ und „Bearbeiten“ verwenden nun vier feste Button-Positionen in genau dieser Reihenfolge.
- Ohne Einkaufslink wird der Shop-Platz freigehalten, damit alle übrigen Buttons von Zeile zu Zeile exakt ausgerichtet bleiben.
- Das responsive Layout richtet sich nach der tatsächlichen verfügbaren Breite im Home-Assistant-Fenster, nicht nur nach der Bildschirmgröße (Mac Split View, Dashboard-Seitenleiste, Tablet).
- In breiten und mittleren Ansichten bleiben alle vier Buttons in einer Reihe; in sehr schmalen Ansichten werden sie kontrolliert in zwei gleichmäßige Reihen aufgeteilt.
- Kleine Änderungen an Abständen und Button-Größen verhindern das unerwartete Umbrechen von „Bearbeiten“.
- Die Einkaufsliste nutzt weiterhin ihren eigenen Bedienbereich. Bestände, Preise und Filamentdaten bleiben unverändert.
- Browser-Regressionstests prüfen gleiche Button-Positionen und Kartenhöhen bei acht Panelbreiten, mit und ohne Einkaufslink.

# 0.11.35 · Volle und angebrochene Filamentrollen ohne Wiegen

- Das Filamentlager unterscheidet jetzt volle und angebrochene Spulen pro Hersteller/Farbe/Material – ausschließlich als Stückzahlen, ohne Grammangaben oder Nachwiegen.
- Der kompakte „Rollen“-Button öffnet eine einfache Verwaltung: „Eine Rolle öffnen“ verschiebt genau 1 volle Spule zu den angebrochenen; „Eine Rolle leer“ entfernt eine angebrochene Spule. Beide Änderungen werden sofort und atomar gespeichert.
- Beim ersten Abgleich lassen sich volle und angebrochene Stückzahlen im bestehenden Bearbeitungsformular auch manuell eingeben.
- Die Filament-Gesamtwertanzeige enthält weiterhin nur volle Spulen mit bekanntem Preis. Angebrochene Spulen werden separat gezählt und bewusst nicht monetär geschätzt.
- Einkaufsliste, Preise, Hersteller/Farbvorschläge und Bestandssortierung bleiben unverändert. Bereits gespeicherte Spulen erhalten beim Update automatisch den Startwert 0 angebrochen; wiederholte Migration verändert keine Mengen.
- Tests decken Umwandlung, Leerbuchung, Grenzfälle, Datenerhalt, Tablet-Dialog und Wertanzeige ab.

# 0.11.34 · Dezentes Fertig-Lesezeichen ohne größere Bestellkarten

- Statt des großen grünen Balkens zeigt eine vollständig bediente Etsy-Bestellung jetzt ein kleines, leicht angewinkeltes, hellgrünes Papier-Lesezeichen „✓ FERTIG“ an der rechten oberen Kartenecke.
- Das Lesezeichen ist rein informativ, kein Button. Es ragt knapp über den Kartenrand und verdeckt weder Bilder noch Bestellpositionen.
- Fertige, teilweise fertige und offene Bestellkarten behalten dieselbe Höhe. Auch die verkürzte Teilfertig-Anzeige „1/2 fertig“ liegt außerhalb des Inhalts.
- Die ausführliche Fertigmeldung in den Bestelldetails bleibt erhalten; Lagerzuordnung, Druckbuchungen und Etsy-Abgleich werden nicht verändert.
- Browserprüfung für die korrekte Position, Nicht-Klickbarkeit, unveränderte Bildposition und identische Kartenhöhen ergänzt.

# 0.11.33 · Fertige Lagerware direkt einer Etsy-Bestellung zuordnen

- Hat eine passende Etsy-Bestellvariante fertigen Lagerbestand, heißt die Hauptaktion auf der Bestellung „Aus Lager“ statt „Drucken“.
- Nach Bestätigung der Menge wird die fertige Ware der exakten Etsy-Bestellposition zugeordnet und sofort aus dem Lagerbestand ausgebucht. Die grüne Fertig-Markierung berücksichtigt sowohl abgeschlossene Auftragsdrucke als auch aus dem Lager zugeordnete Stücke.
- Mehrere Bestellpositionen können einzeln über „Details“ aus Lager zugeordnet werden; nur vollständig bediente Bestellungen erhalten den großen Fertig-Haken.
- Irrtümlich zugeordnete Stücke lassen sich bei noch offenen Bestellungen über „Zurück ins Lager“ wieder freigeben.
- Bei einer späteren Etsy-Versandmeldung werden bereits zugeordnete Lagerstücke nicht erneut abgezogen. Laufende Drucke und bereits gedruckte Stücke bleiben sauber getrennt.
- Alte Bestands-, Filament-, Etsy- und Masterdatei-Daten bleiben erhalten. Sichere, wiederholbare Migration eines zusätzlichen Zuordnungsfeldes; Validierung gegen Überbuchung und parallele Bestandsänderungen.
- Erweiterte Backend- und Browsertests für Lagerzuordnung, Rückbuchung, Teilmengen, Mischaufträge und Versandabgleich.

# 0.11.32 · Sichtbare Druckfertig-Markierung je Etsy-Bestellung

- Jede offene Etsy-Bestellkarte erhält nach vollständigem Fertigmelden aller bestellten Positionen einen gut sichtbaren grünen Balken „✓ DRUCK FERTIG“ und einen grünen Kartenrand.
- Bei nur teilweise fertiggemeldeten Drucken steht stattdessen „X von Y Stück fertig“. Das bloße Starten eines Drucks reicht nicht für den Fertig-Haken.
- Der Haken wird nur angezeigt, wenn alle Positionen eindeutig zugeordnet und vollständig fertiggebucht sind; nicht zuordenbare Varianten bleiben offen.
- Auch in den Bestelldetails ist der Status sichtbar. Die Versanddringlichkeit bleibt unabhängig erhalten.
- Der Status wird aus dem vorhandenen Auftragsdruckprotokoll berechnet: keine zusätzliche Datenbank, keine manuelle Pflege, keine Änderungen an Etsy.
- Browserprüfungen für vollständige, teilweise, noch druckende und nicht zugeordnete Aufträge sowie die vorhandene Lagerbuchung ergänzt.

# 0.11.31 · Shop-Button und Filamentsortierung

- Bei „Meine Farben“ wird der Shop-Link links vor „Auf Liste“ und „Bearbeiten“ angezeigt.
- Auf der Einkaufsliste steht „Shop“ bei vorhandenem Link ebenfalls an erster Stelle.
- Sortierung der Filamente nach vorrätigen Spulen: Standard, meiste zuerst oder wenigste zuerst.
- Die Sortierung gilt nur für „Meine Farben“, funktioniert zusammen mit der Suche und bleibt auf dem Gerät gespeichert.
- Rein visuelle Änderung: Filamentbestände, Preise und Einkaufslisten-Einträge bleiben unangetastet.

# 0.11.30 · Auftragsfertigung und Bestellübersicht

- Bei „Auf Bestellung“ entfallen störende „Noch zählen“-Hinweise in der Hauptkarte und Lager-Variantenübersicht.
- Vorhandene fertige Stücke werden weiterhin angezeigt und können jederzeit manuell eingetragen werden; die Auftrags- und Etsy-Buchungslogik bleibt unverändert.
- „Aktuelle Bestellungen“ wird als gesamte Karte mit grünem Rahmen, klarerem Hintergrund und dezenter Schattenwirkung hervorgehoben, auch im Dunkelmodus.
- Zusätzliche UI-Prüfungen sichern diese Darstellung ab.

# 0.11.29 · Filament-Gesamtwert und Zahlentastaturen

- Im Filamentlager zeigt „Meine Farben“ den Wert der erfassten vollen Spulen: Anzahl × hinterlegter Spulenpreis.
- Spulen ohne Preis werden separat angezeigt, damit eine unvollständige Gesamtsumme nicht als vollständiger Lagerwert erscheint.
- Die Einkaufsliste fließt nicht in den Lagerwert ein; ihre bestehende Kostensumme bleibt erhalten.
- Im Filamentformular öffnen Mobilgeräte die Zifferntastatur für volle Spulen und die Dezimaltastatur für den Preis.
- Kein Datenbankeingriff: Filamentfarben, Bestände, Preise, Druckaufträge, Etsy-Daten und Master-3MF-Dateien bleiben unverändert.

# 0.11.28 · Lagerbestand ohne Foto-Overlay

- Großes Lager-Overlay entfernt: Produktfotos bleiben auf Tablet und iPhone sichtbar.
- Oben rechts nur noch ein kleiner antippbarer Lager-Button (mindestens 44 Pixel).
- Unter dem Bild steht eine kompakte, für offene Aufträge relevante Bestandszeile: echte Lagerwerte, nicht Etsy-Mengen oder Nachdruckbedarf.
- Vollständige Lagerübersicht erst nach Antippen: alle Varianten in einer scrollbar begrenzten Liste, nach Auftragsbezug priorisiert.
- „Noch zählen“ und erfasster Nullbestand sind ausdrücklich verschieden. Geöffneter Zustand bleibt beim automatischen Aktualisieren erhalten.
- Keine Datenbankänderung; vorhandene Lagerbestände, Etsy-Zugänge, 3MF-Dateien und Druckaufträge bleiben unverändert.

# 0.11.27 · Lagerbestand auf der Produktkarte

- Etsy-Menge bleibt auf dem Produktbild links oben.
- Rechts oben jetzt die **gezählten Lagerbestände** der Varianten, maximal drei kompakte Zeilen mit „+ weitere“ bei langen Listen.
- Nicht erfasste Bestände heißen „Noch zählen“; kein Vermischen mit Nachdruckbedarf.
- Sofortige Aktualisierung nach Lagerbuchungen und Fertigmeldung, lesbar auf dem iPhone und im Dunkelmodus.

# 0.11.26 · Etsy-Verfügbarkeit prozentual überwachen

- 25 % der höchsten gemerkten Etsy-Artikelmenge, aufgerundet, statt fixer Stückzahl; je Listing und Variante separat.
- Mengen bleiben bei Verkäufen als Vergleichswert erhalten und steigen bei höherem Etsy-Bestand automatisch.
- Einstellbarer Prozentsatz und verständliche Mengenanzeige in der Warnung.
- Keine Verknüpfung mit dem lokalen Lagerbestand, keine Veränderungen an Etsy selbst.

# 0.11.25 · Logo direkt ins Dashboard eingebettet

- Ursprüngliches Print-&-Pulse-Logo erhält einen transparenten Bildhintergrund ohne weißen Kasten.
- Heller Kopfbereich leicht salbeigrün, Logo passt sich im hellen und dunklen Modus an.
- Browser-Test prüft echte Pixeltransparenz und Erhalt der Logoelemente.

# 0.11.24 · Mobilnavigation und klare Status-Texte

- Produktionsbereich: „PRODUKTION · LIVE“ statt „WERKSTATT · LIVE AUS HOME ASSISTANT“.
- Etsy-Bestellungen: „ETSY · DEIN SHOP“ statt „ETSY · LIVE NACH ABGLEICH“. **Wichtig:** Datum und Uhrzeit der letzten Etsy-Bestellungs- und Katalogaktualisierung bleiben unverändert sichtbar, einschließlich der Abgleichintervalle.
- Auf dem iPhone und anderen kleinen Displays stehen Produktion, Produktkatalog & 3MF, Filament & Einkauf und Drucker in einer einzigen horizontal wischbaren Leiste, ohne Seitenumbruch; der aktive Reiter wird automatisch ins Sichtfeld gebracht.
- Das originale Print-&-Pulse-Logo bleibt unverändert; der eingebettete helle Bildhintergrund fügt sich über eine CSS-Mischung in den hellen beziehungsweise dunklen Header ein.
- Browser-Regressionstests kontrollieren Überschriften, Etsy-Aktualisierungsanzeige, das helle/dunkle Logo und mobile Reiter ohne horizontales Scrollen der gesamten Seite.
- Keine Änderung an Etsy-Synchronisation, Lagerbeständen, Druckersteuerung oder gespeicherten Master-3MF-Dateien.

# 0.11.23 · Theme-Switch, Tag/Nacht-Automatik und klarere Oberfläche

- Im Header ersetzt ein kompakter Dreifach-Switch die alte, falsche Anzeige „LAGER v0.1“: Sonne (Hell), Halbmond (Dunkel), Auto.
- Auto nutzt den Home-Assistant-Sonnenstand `sun.sun` für Sonnenaufgang und Sonnenuntergang, bei fehlenden HA-Daten die Geräteeinstellung. Regelmäßige Aktualisierung und sofortige Prüfung beim Wiederöffnen der App.
- Gewählter Modus bleibt auf dem jeweiligen Gerät gespeichert. Alle Ansichten einschließlich Filamentlager, Drucker, Warnungen und Dialoge erhalten ein angepasstes dunkles Design.
- Heller Modus mit weißerem Hintergrund und dezent kräftigeren Kartenrahmen; auch iPhone- und Tablet-Layouts berücksichtigt.
- Die echte installierte Version und eine aufklappbare Änderungshistorie stehen jetzt unter Einstellungen → Version & Änderungen.
- Die neue Funktion liest HA-Zustände ausschließlich serverseitig und ändert keine Drucker, Etsy-Daten, Lagerbestände oder Master-3MF-Dateien.

# 0.11.22 · Alte Druckprofil-Tabelle blockiert Masteransicht nicht mehr

- Schließt den Fehler `no such column: listing_id` beim Laden der 3MF-/Filamentprofile.
- Eigene Datenbanktabelle für Master-Filamentbelegungen; ältere inkompatible Tabellen bleiben unberührt.
- Bereits kompatible Profile werden ohne Löschung oder Überschreiben übernommen.
- Zusätzliche Datenbank-Migrationstests.

# 0.11.21 · Auftragsdruck per Touch zuverlässig fertigmelden

- Bei noch nicht erfasstem Bestand bisherigen Lagerbestand direkt im Dialog eingeben, danach Fertigmeldung atomar buchen.
- Kein scheinbar reaktionsloser Bestätigen-Button; Speichern und Fehlermeldungen deutlicher.
- Größeres X für das Schließen auf iPhone und Wandtablet.
- Bestehende Lagerbestände bleiben unangetastet.

# 0.11.20 · P1S New: Bambu-Sensoren korrekt zuordnen

- Deutsch benannte Bambu-HA-Drucksensoren für P1S New automatisch zuordnen, sofern tatsächlich vorhanden.
- Zustände „Fertig“, „Bereit“, „Druckt“ und „Pausiert“ erkennen.
- Kein manueller Eintrag von Sensor-IDs; keine Änderung an Lager, Bestellungen oder 3MF.

# 0.11.19 · Drucker direkt verbinden, 3MF-Daten vorsichtig laden

- Echte Sensor-IDs für H2D, P1S Old und Snapmaker U1 voreingestellt, ausschließlich bei vorhandenen HA-Entitäten.
- P1S New ohne Druckdaten bleibt unverbunden; Shelly-Werte werden nicht als Druckstatus verwendet.
- A1 mini aus Dashboard und Drucker-Reiter entfernt, 3MF-Profile weiterhin verfügbar.
- Vorhandene beschädigte JSON-Zuordnungen oder ältere Spulen-Spalten blockieren nicht mehr alle Druckprofile.

# 0.11.18 · Druckerautomatik + großer Fertig-Button

- Echte HA-Druckstatus-Sensoren werden je Drucker erkannt und eindeutig zugeordnet.
- P1S Old/New werden nicht automatisch vertauscht; bei fehlender Namenszuordnung eine einmalige Auswahl.
- Ohne Druckerintegration klarer Hinweis statt zahlreicher ungeeigneter AMS-Sensoreinträge.
- „Fertig“ in Produktionskarten deutlich größer und grün für das Wandtablet.

# 0.11.17 · Frühwarnung für Etsy-Verfügbarkeit

- Übersichtlicher Warnbanner bei niedrigen Etsy-Mengen (rot 0, gelb 1–2, Standardwarnschwelle 3).
- Varianten im aufklappbaren Bereich und direkter Sprung zur Produktkarte.
- Schwellenwert in den Einstellungen; Anzeige nur für aktive/ausverkaufte Listings und Daten mit tatsächlichem Etsy-Bestand.
- Letzte Etsy-Katalogaktualisierung sichtbar, keine automatische Schreibaktion bei Etsy.

# 0.11.16 · Safari-Fehlermeldung beim Laden der Druckprofile

- API-Fehler und HTML-Fehlantworten werden als verständliche Meldung angezeigt.
- Fehlender Abruf löscht keine gespeicherten Druckprofile, 3MF-Dateien oder Lagerdaten.
- Neue automatische Browserprüfung mit Safari/WebKit.

# 0.11.15 · Home-Assistant-Sensoren repariert

- Home-Assistant-API-Token wird beim Start korrekt aus der S6-Containerumgebung übernommen.
- Druckersensoren werden bei eindeutigen Treffern vorausgewählt; zunächst nur vier Felder sichtbar.
- Weitere Temperatur-, AMS- und Druckkopfsensoren bleiben einklappbar.

# 0.11.14 · Druckerstatus im Dashboard

- Fünf kompakte Bambu/Snapmaker-Tachos mit Fortschritt, Restzeit und Status.
- Detailansicht mit Sensorzuordnung, Temperaturen und optionalen Filamentfachdaten.
- Lokale Home-Assistant-API, Lesemodus und sicherer Offline-Zustand.

# 0.11.13 · Masterdateien & Filamentbelegung

- 3MF-Masterdateien drucker- und variantenbezogen ablegen und als Versionen sichern.
- AMS-/AMS-HT-/externe Filamentquellen aus dem eigenen Spulenbestand zuweisen.
- Farbnummern und Filamentnotizen mit rückwärtskompatibler Datenbankmigration.
- Produktkatalog und kompakte Farbcodes auf Produktionskarten.
- SMB-Ordnerpfad kopieren, Datei-Download und separates Backup über die HA-share-Freigabe.

# Changelog

## 0.11.12 – Filamentvorschläge und HEX-Farben

- Hersteller-, Material- und Farbvorschläge bei der Eingabe, mit Farbmuster und automatisch eingetragenem HEX-Farbcode.
- Vorhandene Farben und eigene Hersteller werden für spätere Eingaben wieder vorgeschlagen.
- Duplikatsperre für unterschiedliche Schreibweisen; Farbwerte manuell korrigierbar.

## 0.11.11 – Filament & Einkauf

- Neuer eigener Filament-Reiter mit kompakter Farbliste, Preise, Links, Regalspulen und Einkaufsliste.
- Warenkorb mit Spule als Icon, Mengenänderung und Eingangsbuchung erst nach tatsächlicher Lieferung.
- Vierte Kennzahl „Versandkritisch“ statt 9.738 ungeprüfter Varianten.
- Lokale getrennte Speicherung ohne Etsy-Änderungen.

## 0.11.10 – Versand-Countdown

- Versanddatum plus Countdown auf jeder aktuellen Etsy-Bestellkarte und in den Details.
- „Noch N Tage“, „Heute versenden“ oder „N Tage überfällig“; Ampelfarben unverändert.
- Aktualisierung zum Berliner Tageswechsel ohne neuen Etsy-Aufruf; keine Änderung von Beständen oder Datenbanken.

## 0.11.9 – Etsy-Auftragsdruck

- Direkt in offenen Etsy-Bestellkarten auf „Drucken“ tippen, Position und Stückzahl bestätigen.
- Auftragsdruck je Etsy-Transaktion starten, fertigmelden oder abbrechen; direkte Rückwirkung auf „Im Druck“, die Nachdruckempfehlung und den Lagerbestand.
- Schutz vor doppelten Fertigbuchungen und saubere einmalige Versand-Abbuchung.
- Bereits laufende Auftragsdrucke bleiben nach Versand/Stornierung über die Produktkarte bearbeitbar.
- Bestehende Bestände und Etsy-Zugangsdaten bleiben erhalten. Keine Druckerfernsteuerung, keine Etsy-Schreibzugriffe.


## 0.11.8 – Lagerbestand je Variante direkt sichtbar

- Produktkarten zeigen die vorhandenen Stückzahlen mit Variantennamen direkt unter „In Druck“, ohne Aufklappen.
- Kleine Variantenlisten zeigen auch Nullbestände und ausdrücklich noch ungezählte Varianten. Bei großen Listen werden vorhandene Varianten einzeln und leere/ungezählte Varianten als Anzahl angezeigt.
- Antippen einer Bestandszeile öffnet genau diese Variante zum Bearbeiten.
- Lagerbestand und Nachdruckbedarf bleiben getrennt erkennbar; gespeicherte Mengen unverändert.

## 0.11.7 – Druckaktionen direkt auf der Produktkarte

- Gut antippbarer „In Druck“-Button direkt auf jeder Produktkarte, auch bei eingeklappten Varianten.
- Variante und Stückzahl im gemeinsamen Dialog wählen und bestätigen; bei vielen Kombinationen Auswahl nach Merkmalen.
- Laufende Druckmengen je Variante sowie „Fertig“ und „Abbruch“ direkt auf der Karte sichtbar.
- Erst erfolgreich fertig gemeldete Stücke erhöhen den Lagerbestand; Teilmengen bleiben möglich.
- Bestellkarten und Bestelldetails verwenden die deutschen Produkttitel aus dem gespeicherten Shopkatalog statt der käufersprachigen Etsy-Bestelltexte. Unbekannte Produkte erscheinen als „Artikel“ mit Listing-ID.
- Keine zusätzlichen Etsy-Abfragen und keine Änderung am Datenbankschema. Gespeicherte Bestände und Zugangsdaten bleiben erhalten.

## 0.11.6 – Etsy-Abgleich gegen HTTP 429 abgesichert

- Bezahlte offene Bestellungen und Versandänderungen werden alle 15 Minuten mit wenigen API-Aufrufen aktualisiert.
- Der vollständige Etsy-Produktkatalog inklusive Bildern und Varianten wird nur noch einmal täglich geladen, statt alle 15 Minuten.
- Bei HTTP 429 respektiert der Druckplaner `Retry-After` und verwendet eine automatisch ansteigende, lokal gespeicherte Wartezeit. Diese bleibt auch nach einem App-Neustart bestehen.
- Während einer Etsy-Pause ist die manuelle Aktualisierung deaktiviert; der nächste zulässige Versuch wird angezeigt. Bestehende Lagerbestände bleiben nutzbar.
- Getrennte Zeitstempel für den letzten Bestellabgleich und den letzten Katalogabgleich; manuelle Schaltfläche heißt jetzt „Bestellungen aktualisieren“.
- Fehler beim Katalogabruf verwerfen keine erfolgreich geladenen Bestellungen und verändern weder reale Lagerbestände noch laufende Druckmengen.
- Neue Sicherheitstests für HTTP 429, Abklingzeit, Datenbestand und Teilabgleich. Etsy-Zugriff bleibt schreibgeschützt.

## 0.11.5 – Aktuelle Bestellungen und Tablet-Ansicht

- Originales Print-&-Pulse-Logo mit Handschriftzug und Puls-/Herzmotiv als optimierte lokale Grafik im Header integriert.
- Salbeigrün, Mint, Gold, Creme und Anthrazit als durchgängige Farbpalette für Header, Karten, Filter und Aktionen; Dringlichkeitsfarben bleiben klar unterscheidbar.
- Kompaktes Etsy-Bestellkarussell oberhalb der unveränderten Produkt- und Lagerkarten.
- Nur offene, bezahlte Bestellungen; stornierte, erstattete, noch ungeklärte und versendete Bestellungen werden nicht angezeigt.
- Sortierung „Versand zuerst“ (Standard, unbekannte Fristen hinten) oder „Neueste zuerst“; Auswahl wird im Browser gespeichert.
- Wischen nach links/rechts auf Tablet und Handy, Pfeilnavigation am PC, Details je Bestellung mit Artikeln und Varianten.
- Versandfrist farbig gekennzeichnet; ist sie bei Etsy nicht vorhanden, wird ausdrücklich „Versandfrist unbekannt“ angezeigt.
- 11-Zoll-Querformat optimiert: auf breiten Ansichten drei Produktionskarten pro Zeile, kurze Bestellkarten und große Touchflächen.
- Kompatible Ergänzung der lokalen SQLite-Datenbank; Lagerbestände, laufende Drucke und Etsy-Zugang bleiben erhalten.
- Ergänzte Tests für stornierte Bestellungen, Datenübernahme, Migration, Sortierung und Tablet-Layout.
- Etsy-Daten bleiben schreibgeschützt. Automatische Aktualisierung erfolgt wie bisher alle 15 Minuten.


## 0.11.4 – Nachdruckvarianten auf einen Blick

- Nachdruckmengen je Variante direkt auf der Produktkarte oberhalb der Variantenauswahl, auch im eingeklappten Zustand.
- Klick auf einen Bedarf öffnet die zugehörige Variante für Bestands- und Druckaktionen.
- Bei mehreren Merkmalen bleibt die komplette Kombination sichtbar. Ungezählte Varianten werden ausdrücklich als offen gekennzeichnet.
- Lange Bedarfslisten bleiben innerhalb der Karte scrollbar. Bestandsdaten unverändert.

## 0.11.3 – Ruhige Hintergrundaktualisierung

- Bestehende Karten, Bilder und Bedienelemente bei Hintergrundaktualisierungen erhalten; nur geänderte Inhalte anpassen.
- Bestandsänderungen bleiben auch ohne Neuladen sichtbar. Variantenwahl und geöffnete Hinweise bleiben erhalten.
- Gespeicherte Bestände bleiben beim normalen HA-App-Update erhalten; keine Datenbankänderung.
- Browserprüfung kontrolliert unveränderte DOM-Elemente sowohl bei unveränderten Daten als auch bei externen Bestandsänderungen.

## 0.11.2 – Kompakte Variantenauswahl

- Mehrere Varianten über Auswahlfelder statt einer langen Liste bedienen: beispielsweise Katzenfarbe und Laternenfarbe.
- Nur die gewählte Kombination mit Bestand und Druckaktionen anzeigen. Auswahl bleibt beim automatischen Aktualisieren erhalten.
- Abhängige Auswahlfelder bieten nur vorhandene Kombinationen an; einteilige oder ungewöhnliche Variantenbezeichnungen erhalten eine direkte Variantenauswahl.
- Browserprüfung mit 784 Kombinationen, eindeutiger Bestandszuordnung und erhaltener Auswahl.

## 0.11.1 – Übersicht aufgeräumt

- Nur aktive Etsy-Listings in Produktübersicht, Suche, Filtern und Kennzahlen. Inaktive Angebote bleiben intern für vorhandene Bestellzuordnungen erhalten.
- Gleich hohe Karten pro Reihe; zweizeilige Titel und unten ausgerichtete Badges.
- Hinweise klein und standardmäßig eingeklappt. Aufgeklappte Hinweise bleiben beim automatischen Aktualisieren geöffnet.
- Globale Hinweise werden einmal oberhalb der Übersicht angezeigt.

## 0.11.0 – Lager-Neustart v0.1

Technische Update-Version 0.11.0, neue Produktversion **Lager v0.1**. Die höhere technische Version ermöglicht das normale Home-Assistant-Update von 0.10.0.

### Neu

- Kompletter Neustart mit einer übersichtlichen Lagerseite.
- Etsy-Produkte mit Bild und Titel; Etsy-Angebotsmenge strikt getrennt vom tatsächlichen Bestand.
- Varianten aufklappbar, echte Bestände per Minus/Plus oder Direkteingabe.
- Ungezählte Bestände ausdrücklich „Zählen“ statt erfundener Nullbestände.
- Laufende Druckmengen erfassen, fertige Mengen einlagern und Fehldruckmengen zurücknehmen.
- Reservierungen aus offenen bezahlten Bestellungen; idempotente Lagerabbuchung bei bestätigtem Versand.
- Verkaufszahlen der letzten 7/30 Tage, geschätzte Reichweite und automatische Nachdruckmengen.
- Einstellbares Vorratsziel und Mindestbestand je Variante.
- Badge „Nur auf Bestellung“ und automatischer „Bestseller“ untereinander unten rechts.
- Farbiger Kartenrand, Suche und Filter für Nachdrucken, Im Druck und Noch zählen.
- Letzte Bestandsänderung rückgängig machen, sofern keine neuere Buchung/Versandabbuchung vorliegt.
- Automatische Priorisierung nach Bedarf; Umsortieren nach fünf Sekunden Bedienpause.
- Automatischer Etsy-Abgleich alle 15 Minuten und sichtbarer letzter erfolgreicher Abgleich.
- Hinweise bei fehlenden Berechtigungen, unzugeordneten Varianten und Bestandsabweichungen.

### Entfernt

Alte Dashboard-, Bestell-, Drucker-, Produktionslinien- und 3MF-Oberflächen. Kein Druckerstart, keine Sensorzuordnung und kein alter JSON-Export in v0.1.

### Updatehinweise

Etsy-Zugangsdaten und alte Daten bleiben bei einem normalen App-Update erhalten. Neue Lagerbestände einmal selbst zählen. Für Varianten kann eine einmalige erneute Etsy-Freigabe für `listings_r` nötig sein; die App führt ausschließlich Lesezugriffe auf Etsy aus. Historische Produktionsstände werden nicht als Lagerbestand interpretiert. Vollständige Sicherung über Home Assistant verwenden.

### Prüfung

Synthetische Tests für Bestandskorrekturen, Reservierungen, Versand-Deduplizierung, Stornierungen, Rückgängig, Empfehlungen, Varianten, Migration und Zugriffsschutz. Kein Live-Abgleich mit privaten Etsy-/HA-Daten während der Entwicklung.
