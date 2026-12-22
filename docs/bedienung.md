# Bedienung von createIt

Die Bedienung ist von klassischen Desktop-CAD-Programmen wie Autodesk Inventor 2013 inspiriert;
Vergleiche mit Inventor unten dienen nur der Orientierung. createIt ist ein unabhängiges Projekt
ohne Verbindung zu Autodesk, Inc.; Autodesk und Inventor sind eingetragene Marken von Autodesk, Inc.
Diese Datei ist die Referenz für Maus, Tastenkürzel und Ribbon-Belegung und wird mit jedem Modul
ergänzt. Englische Fassung: [usage.md](usage.md).

## Maus im Grafikbereich

| Aktion | Belegung |
| --- | --- |
| Pan (verschieben) | mittlere Maustaste ziehen |
| Orbit (drehen) | Shift + mittlere Maustaste ziehen |
| Zoom | Mausrad, zur Cursorposition hin; Rad nach vorn verkleinert (Inventor-Standard, in den Optionen umkehrbar) |
| Pan/Zoom/Orbit mit linker Taste | nach F2 / F3 / F4; Esc oder jeder andere Befehl beendet, ein Klick ohne Ziehen wählt weiterhin aus |
| Markierungsmenü | rechte Maustaste (Klick oder Geste, siehe unten) |

Der Mausrad-Standard „nach vorn = verkleinern“ ist aus dem Gedächtnis übernommen. Wer es anders
gewohnt ist, stellt es unter *Extras → Anwendungsoptionen → Bedienung* um.

## ViewCube

- Klick auf Fläche, Kante oder Ecke: Ansicht aus dieser Richtung
- Ziehen am Würfel: Orbit
- Haus-Symbol: Ausgangsansicht (isometrisch, vorne-rechts-oben)
- Draufsicht: Vorderkante unten, wie in Inventor

## Tastenkürzel (Profil „Standard“)

Das Standard-Profil übernimmt die Belegung von Inventor 2013.

| Taste | Befehl | Modul | Stand |
| --- | --- | --- | --- |
| F2 | Pan | view-navigation | vorhanden |
| F3 | Zoom | view-navigation | vorhanden |
| F4 | Orbit | view-navigation | vorhanden |
| F5 | Vorherige Ansicht · Darstellung: Halbschnittansicht | view-navigation | vorhanden |
| F6 | Ausgangsansicht | view-navigation | vorhanden |
| Pos1 | Alles zoomen | view-navigation | vorhanden |
| Esc | Befehl beenden | Rahmen | vorhanden |
| S | 2D-Skizze erstellen | sketch-core | vorhanden |
| L | Linie | sketch-core | vorhanden |
| C | Kreis (Mittelpunkt) | sketch-core | vorhanden |
| D | Allgemeine Bemaßung | sketch-core | vorhanden |
| Entf | Auswahl in der Skizze löschen | sketch-core | vorhanden |
| F8 / F9 | Abhängigkeiten ein-/ausblenden | sketch-core | vorhanden |
| E | Extrusion (beendet eine aktive Skizze) | feature-extrude | vorhanden |
| R | Drehung | feature-revolve | vorhanden |
| Umschalt+S | Sweeping | feature-sweep | vorhanden |
| Umschalt+L | Erhebung | feature-loft | vorhanden |
| H | Bohrung | feature-hole | vorhanden |
| ] | Arbeitsebene | feature-workplane | vorhanden |
| Strg+Z / Strg+Y | Rückgängig / Wiederherstellen (in der Skizze für Skizzenänderungen) | app-history | vorhanden |
| Strg+S / Strg+O | Speichern / Öffnen | app-file | vorhanden |
| Strg+N | Neu (Chrome reserviert die Taste für ein neues Fenster; Schnellzugriff nutzen) | app-file | vorhanden |
| X | Stutzen (in der Skizze) | sketch-core | vorhanden |
| P | Geometrie projizieren (in der Skizze) | sketch-core | vorhanden |
| F7 | Grafiken aufschneiden | – | später |

Die Belegung entspricht dem Inventor-Standard, soweit bekannt. Abweichungen werden hier korrigiert.

## Ribbon (Bauteilumgebung)

| Register | Gruppen |
| --- | --- |
| 3D-Modell | Skizze: 2D-Skizze erstellen · Erstellen: Extrusion, Drehung, Sweeping, Spirale, Erhebung, Prägen · Ändern: Bohrung, Rundung, Fase, Wandung, Gewinde · Muster: Rechteckig, Polar, Spiegeln · Arbeitselemente: Ebene · Grundkörper: Quader, Zylinder · 3D-Druck: Für 3D-Druck exportieren |
| Skizze (nur in einer Skizze) | Erstellen: Linie, Kreis, Bogen, Rechteck, Geometrie projizieren, Mittelpunktbogen, Tangentialer Bogen, Mittelpunkt-Rechteck, Langloch, Polygon, Punkt, Rundung, Fase · Ändern: Verschieben, Kopieren, Drehen, Stutzen, Dehnen, Versatz · Muster: Rechteckig, Polar, Spiegeln · Abhängig machen: Bemaßung, Koinzident, Horizontal, Vertikal, Parallel, Lotrecht, Gleich, Fest, Tangential, Kollinear, Konzentrisch, Symmetrisch (nur Symbole, Name im Tooltip) · Format: Konstruktion · Beenden: Skizze fertig stellen |
| Zusammenfügen | Komponente: Platzieren · Position: Abhängig machen |
| Prüfen | Messen · Analyse: Druckanalyse · Überlagerung: Überlagerung analysieren |
| Extras | Optionen: Anwendungsoptionen |
| Verwalten | Parameter: Parameter (fx) · Einfügen: Importieren, KI-Import · Zeichnung |
| Ansicht | Navigieren: Alles zoomen, Ausgangsansicht, Pan, Zoom, Orbit, Vorherige Ansicht · Darstellung: Halbschnittansicht |

## Skizzieren

1. Ursprungsebene wählen: im Modellbrowser unter *Ursprung* anklicken oder im Grafikbereich, wenn sie
   sichtbar ist. Dann *2D-Skizze erstellen* (S). Ohne Auswahl blendet der Befehl die drei Ebenen ein
   und wartet auf einen Klick (vorgehobene Ebene rot); Esc bricht ab.
2. Die Ansicht dreht sich senkrecht auf die Skizze, das Register *Skizze* erscheint. Der Ursprung ist
   als fester Punkt in jeder Skizze enthalten.
3. Werkzeuge bleiben aktiv, bis Esc oder Rechtsklick › OK. Linien bilden eine Kette; ein Klick auf den
   Startpunkt schließt sie, Doppelklick beendet sie. Endpunkte fangen auf vorhandene Punkte, fast
   waagerechte/senkrechte Linien bekommen „H“ bzw. „V“. *Bogen* = drei Punkte (Start, Ende, Punkt auf dem Bogen).
4. *Bemaßung* (D): Linie → Länge (je nach Mausposition waagerecht, senkrecht oder ausgerichtet),
   Kreis → Durchmesser, Bogen → Radius, zwei Punkte → Abstand. Nach dem Platzieren Wert eingeben,
   Enter. Doppelklick auf eine Bemaßung ändert sie. Würde ein Maß die Skizze überbestimmen, wird es
   zur Referenzbemaßung in Klammern.
5. Die Statusleiste zeigt „N Maße erforderlich“ bzw. „Vollständig bestimmt“; vollständig bestimmte
   Geometrie wird dunkel statt blau. Unbestimmte Punkte lassen sich mit der Maus ziehen.
6. *Skizze fertig stellen* (Schaltfläche oder Rechtsklick), oder direkt E für die Extrusion.

## Weitere Skizzenwerkzeuge

Werte wie Radius, Abstand, Seitenzahl oder Anzahl stehen im Optionsfeld oben links im
Grafikbereich; createIt merkt sich die zuletzt benutzten Werte. Ein aktives Werkzeug ist im Ribbon
dunkler hinterlegt.

| Werkzeug | Bedienung |
| --- | --- |
| Mittelpunktbogen | Mittelpunkt, Startpunkt, Endpunkt; die Mausbewegung bestimmt die Richtung |
| Tangentialer Bogen | Endpunkt einer Linie oder eines Bogens, dann Endpunkt – der Bogen schließt tangential an |
| Mittelpunkt-Rechteck | Mittelpunkt, dann Ecke (Konstruktionsdiagonalen halten den Mittelpunkt) |
| Langloch | Mittelpunkt, zweiter Mittelpunkt, Breite (Bögen und Linien tangential, Mittellinie als Konstruktion) |
| Polygon | Mittelpunkt, Ecke; Seitenzahl im Optionsfeld (regelmäßig über Konstruktionskreis und „Gleich“) |
| Rundung / Fase | Ecke anklicken, an der sich zwei Linien treffen (oder beide Linien nacheinander); Rundung legt ein Radiusmaß an |
| Geometrie projizieren (P) | Modellkante anklicken: Gerade, Kreis oder Bogen wird als feste Geometrie in die Skizzenebene projiziert |
| Stutzen (X) | Abschnitt anklicken: wird bis zu den nächsten Schnittpunkten entfernt; ein Kreis wird zum Bogen, ein Mittelstück teilt die Linie (kollinear) |
| Dehnen | Linie nahe dem freien Ende anklicken: verlängert bis zur nächsten Kurve |
| Versatz | Kette oder Kreis wählen, Weiter, dann klicken, wo die Kopie liegen soll (Linien parallel, Bögen konzentrisch) |
| Verschieben / Kopieren | Geometrie wählen, Basispunkt, Zielpunkt |
| Drehen | Geometrie wählen, Winkel im Optionsfeld, Drehpunkt anklicken |
| Spiegeln | Geometrie wählen, Spiegellinie anklicken – die Kopie bleibt über „Symmetrisch“ verbunden |
| Rechteckig / Polar | Geometrie wählen; Anzahl und Abstand entlang Skizzen-X/-Y (OK) bzw. Anzahl und Winkel, dann Mittelpunkt anklicken |
| Tangential, Kollinear, Konzentrisch, Symmetrisch | zwei Kurven, zwei Linien, zwei Kreise/Bögen bzw. zwei Punkte und eine Symmetrielinie |

Werkzeuge, die mit einer Auswahl arbeiten, nehmen die vorher gewählte Geometrie; ohne Auswahl wählt
man zuerst (Klick schaltet um) und bestätigt mit *Weiter* im Optionsfeld oder per Rechtsklick.
Kopien und Muster übernehmen die inneren Abhängigkeiten, sind aber nicht mit dem Original verknüpft
(anders als in Inventor); gespiegelte Geometrie dagegen schon.

## Extrusion

E öffnet die Extrusion für die aktive, die im Browser gewählte oder die letzte noch unbenutzte Skizze.
Hat die Skizze genau ein geschlossenes Profil, ist es vorgewählt; sonst Profile im Grafikbereich
anklicken (Klick wählt ab). Grenzen (*Abstand*, *Durch alle* oder *Bis Nächste* – bis zur ersten Fläche des Körpers, auch einer runden), Richtung (1, 2, symmetrisch) und
Operation einstellen – das
Modell aktualisiert sich sofort; Abbrechen stellt den vorigen Zustand wieder her. Die Skizze wandert
im Browser unter die Extrusion. Kreise in einem Rechteck werden automatisch zu Löchern.

## Sweeping (Umschalt+S)

Ein Profil entlang eines Pfads ziehen – Rohrbögen, Kabelkanäle, Griffe. Zwei Skizzen anlegen:
das **Profil** (geschlossen, z. B. Kreis auf XY) und den **Pfad** (Linien und Bögen als eine
zusammenhängende Kette, offen oder geschlossen, z. B. auf XZ; Konstruktionslinien zählen nicht).
Umschalt+S beendet eine aktive Pfadskizze, nimmt die letzte unbenutzte Skizze mit geschlossenem
Profil und bietet die übrigen Skizzen als *Pfad* an. Der Pfad beginnt an dem Ende, das der
Profilebene näher liegt; das Profil sollte dort sitzen. Ecken im Pfad werden scharf ausgeführt –
für Rohrbögen Bögen statt Ecken zeichnen; der Bogenradius muss größer sein als das Profil.

## Erhebung (Umschalt+L)

Ein Körper durch mehrere Querschnitte – Übergänge, Trichter, Adapter (rund auf eckig). Jeder
Querschnitt ist eine eigene Skizze mit einem geschlossenen Profil ohne Löcher, meist auf
parallelen Arbeitsebenen. Der Dialog bietet alle Skizzen mit geschlossenem Profil an (in der
Reihenfolge des Modellbrowsers, vorausgewählt die unbenutzten oder die im Browser markierten).
*Gerade Übergänge* erzeugt ebene bzw. gerade Flächen zwischen den Schnitten (Kegelstumpf statt
geschwungener Form). Hohle Übergänge: Erhebung als Vollkörper, danach *Wandung*.

## Spirale (3D-Modell › Erstellen)

Federn, Wendeln und modellierte Gewinde. Wie bei der Drehung liegen Profil und Achse in einer
Skizze (Achse = Linie, meist Konstruktionslinie; bei genau einer wird sie automatisch gewählt).
Das Profil dreht sich um die Achse und wandert dabei pro Umdrehung um die *Steigung* weiter.
*Typ* legt fest, welche zwei Werte gelten: Steigung und Umdrehung, Umdrehung und Höhe oder
Steigung und Höhe (der dritte wird darunter angezeigt; Umdrehungen dürfen Bruchteile sein).
*Richtung umkehren* lässt die Spirale in die andere Richtung der Achse laufen, *Rechts-/Linksgängig*
bestimmt den Drehsinn. Das Profil darf die Achse nicht schneiden und muss in Achsrichtung kleiner
als die Steigung sein, sonst überlappen sich die Windungen. Für ein Außengewinde ein Dreieck an den
Zylinder legen und *Vereinigen*, für ein Innengewinde in die Bohrung legen und *Differenz*.

## Prägen (3D-Modell › Erstellen › Prägen)

Text erhaben auf eine Fläche bringen oder hineingravieren, z. B. Beschriftungen und Versionsnummern
auf Druckteilen, auch auf Wellen und in Bohrungen. Anders als in Inventor wird der Text nicht in der Skizze geschrieben, sondern im
Dialog: Die Skizze gibt nur Ebene und Position vor.

1. Skizze auf der Fläche erstellen (Rechtsklick › *Neue Skizze*). Wer den Text nicht auf dem
   Skizzenursprung (bei Flächen: Flächenmitte) will, setzt Punkte – an jedem freien Punkt
   entsteht eine Kopie des Textes.
2. *Prägen* nimmt die aktive, die gewählte oder die letzte Skizze.
3. *Text* (mehrzeilig möglich), *Schriftart* Sans oder Sans fett (Liberation Sans, freie Lizenz),
   *Texthöhe* = Höhe der Großbuchstaben, *Ausrichtung* links/zentriert/rechts vom Punkt (senkrecht
   immer mittig), *Drehung* in Grad.
4. *Von Fläche prägen* (erhaben, Vereinigung) oder *Von Fläche gravieren* (vertieft, Differenz),
   *Tiefe*. Liegt die Skizze nicht auf einer Außenfläche (z. B. auf einer Ursprungsebene), dreht
   *Richtung umkehren* die Seite.

*Auf Zylinderfläche wickeln*: Haken setzen und die runde Fläche (Welle oder Bohrung) anklicken.
Die Skizze muss parallel zur Zylinderachse liegen, am einfachsten auf einer tangentialen
Arbeitsebene (*Ebene* › runde Fläche). Jeder Buchstabe wird um seine Bogenlänge um die Achse
gedreht, der Text behält also seine Länge entlang des Umfangs; *Drehung* 90° lässt ihn um den
Zylinder laufen statt entlang der Achse. Gewickelter Text rechnet spürbar länger (etwa eine
Viertelsekunde je Buchstabe).

Für FDM-Druck mit 0,4-mm-Düse: Texthöhe ab etwa 5 mm, fett, Tiefe 0,6–1 mm (2–4 Schichten).

## Skizze auf einer Körperfläche

Ebene Fläche eines Körpers im Grafikbereich anklicken (sie wird beim Überfahren vorgehoben), dann S.
Die Skizze liegt auf der Fläche, die Ansicht dreht sich senkrecht darauf. Danach z. B. mit E einen
Zapfen aufsetzen oder mit *Differenz* + *Durch alle* + Richtung 2 ein Loch durch den Körper schneiden.
Einschränkung: Die Skizze merkt sich die Lage der Fläche beim Erstellen; ändert sich der Körper
darunter später, wandert sie nicht mit (in Inventor ist sie an die Fläche gebunden).

## Drehung

Profil und Achse in einer Skizze: Die Achse ist eine Linie der Skizze, üblicherweise eine
Konstruktionslinie (*Format › Konstruktion*: wirkt auf gewählte Geometrie oder, ohne Auswahl, auf
alles neu Gezeichnete; Konstruktionsgeometrie bildet keine Profile). Gibt es genau eine
Konstruktionslinie, wählt R sie automatisch als Achse. Im Dialog wechselt man mit *Profil*/*Achse*
die Auswahl, *Voll* oder *Winkel* mit Richtung 1, 2 oder symmetrisch.

## Auswählen im Grafikbereich

Ohne aktiven Befehl hebt createIt Kanten, Flächen, Ursprungs- und Arbeitsebenen unter dem Mauszeiger
rot vor; ein Klick wählt (Strg/Shift: mehrere). Kanten haben Vorrang, wenn der Zeiger direkt auf
einer sichtbaren Kante steht. Gewählte Elemente erscheinen blau.

Rechtsklick im Grafikbereich wählt das Element unter dem Mauszeiger und öffnet das
**Markierungsmenü** mit den passenden Befehlen: ebene Fläche › Neue Skizze, Wandung, Arbeitsebene;
Kante › Rundung, Fase; Ursprungs- oder Arbeitsebene › Neue Skizze, Arbeitsebene; dazu immer
Ausgangsansicht, Alles zoomen und Vorherige Ansicht. Module melden ihre Einträge mit `contextMenu`
am Befehl an.

Wie in Inventor liegen bis zu acht Einträge im Kreis um den Mauszeiger (oben, rechts, unten,
links, dann die Diagonalen), weitere in einer Liste darunter. Oben steht immer
*Wiederholen: <letzter Befehl>*. Zwei Bedienweisen:

- Klicken: rechte Taste kurz drücken, dann den Eintrag anklicken; Esc oder Klick daneben schließt.
- Geste: rechte Taste gedrückt halten, in Richtung des Eintrags ziehen (er wird hervorgehoben) und
  loslassen. Mit etwas Übung geht z. B. „rechts drücken, nach oben ziehen“ blind = Wiederholen.

In der Skizze enthält das Menü *Wiederholen*, *OK* (Werkzeug beenden), *Skizze fertig stellen* sowie
Linie, Kreis, Rechteck und Bemaßung. Unter Linux öffnet Chrome das Menü beim Drücken der rechten
Taste, unter Windows erst beim Loslassen; dort funktioniert nur das Klicken.

## Skizzenumgebung

In einer Skizze wird der Grafikbereich dunkel, die Skizzengeometrie hell dargestellt (freie
Geometrie blau, vollständig bestimmte weiß). Ein Raster (Abstand passt sich dem Zoom an:
1, 2 oder 5 × 10ⁿ mm) und die Skizzenachsen X (rot) und Y (grün) zeigen die Skizzenebene.

## Rundung, Fase, Wandung

Befehl starten (oder Kanten/Flächen vorher wählen), Kanten bzw. Flächen anklicken – ein zweiter
Klick wählt ab – und Radius, Abstand bzw. Dicke eingeben. Die Wandung höhlt nach innen aus; die
gewählten Flächen bleiben offen. Beim Bearbeiten ist das Feature vorübergehend unterdrückt, damit
die ursprünglichen Kanten wieder wählbar sind; ohne neue Auswahl bleiben die alten Kanten.
Kanten und Flächen merkt sich createIt über ihre Lage (Kantenmitte, Flächenschwerpunkt). Ändert ein
früheres Feature die Geometrie so, dass sie dort nicht mehr liegen, meldet das Feature einen Fehler.

## Gewinde (3D-Modell › Ändern › Gewinde)

Schneidet ein echtes, druckbares ISO-Gewinde (60°-Profil) in eine runde Fläche – anders als in
Inventor, wo das Gewinde nur dargestellt wird. Gewinde anklicken (oder Rechtsklick auf eine runde
Fläche), dann den Bolzen bzw. die Bohrung wählen. Die Größe wird vorgeschlagen: bei einem
**Bolzen** ist sein Durchmesser der Nenndurchmesser (Ø 8 → M8), bei einer **Bohrung** der
Kerndurchmesser (für M8 Ø 6,8 mm bohren bzw. modellieren). Größe und Steigung (Regelgewinde)
lassen sich ändern, z. B. für Feingewinde nur die Steigung. *Volle Länge* oder *Länge*/*Versatz*,
*Am anderen Ende beginnen* wählt die Seite, an der das Gewinde ausläuft (dort sollte das freie
Ende sein). *Spiel (Druck)* weitet die Rille je Flanke, Standard 0,15 mm – für Schraube und
Mutter aus dem Drucker beide mit Spiel versehen. Ändert sich der Durchmesser später, folgt das
Gewinde der Fläche.

## Bohrung (H)

Bohrungsmittelpunkte sind Punkte einer Skizze (*Skizze › Punkt*), z. B. auf einer Körperfläche.
H nimmt die aktive, die gewählte oder die letzte Skizze mit freien Punkten. Arten: einfach,
Senkbohrung (Flachsenkung), Kegelsenkung; Tiefe oder *Durch alle*; Vorschau sofort.
*Mit Spiel (Passung)* vergrößert alle Durchmesser um zweimal das Druck-Spiel (`clearance`), damit
ein Stift oder eine Schraube des Nennmaßes hineinpasst; der Dialog zeigt den wirksamen Durchmesser.

## Muster und Spiegeln

Features im Modellbrowser anklicken (Strg für mehrere) oder *Volumenkörper* wählen.
*Rechteckig*: bis zu zwei Richtungen entlang X/Y/Z mit Anzahl und Abstand. *Polar*: um die X-, Y-
oder Z-Achse, Anzahl und Gesamtwinkel (360° = gleichmäßig im Kreis). *Spiegeln*: Spiegelebene im
Grafikbereich anklicken (Ursprungsebene, Arbeitsebene oder ebene Fläche).

## Arbeitsebene (])

Ausgangsebene anklicken (Ursprungsebene, Arbeitsebene oder ebene Fläche) und Versatz eingeben.

**Tangential an eine Rundung:** Statt einer Ebene eine runde Fläche anklicken (Zylinder außen oder
Bohrung innen). Die Ebene berührt die Fläche; einstellbar sind
- *Winkel um die Achse*: 0° zeigt nach oben (+Z, weg vom Druckbett), bei senkrechter Achse nach +X;
  positive Winkel drehen rechtsherum um die Achse (90° bei einem Rohr entlang X: Richtung −Y),
- *Verschiebung entlang der Achse* (von der Mitte der Fläche aus),
- *Abstand zur Fläche* (0 = berührt die Fläche).
Die Skizzen-x-Achse läuft entlang der Zylinderachse, der Skizzenursprung liegt auf der Fläche.
Ändert sich später der Durchmesser (z. B. über einen Parameter), wandert die Ebene mit.

Skizzen auf einer Arbeitsebene bleiben mit ihr verbunden: Ändert man Winkel, Versatz oder
Durchmesser, wandert die Skizze samt der Features darauf mit.

Beispiel **Abzweig an einem Rohr**: volles Rundteil (Zylinder Ø 20), Arbeitsebene an seiner
Außenfläche, *Abstand* = Länge des Abzweigs (z. B. 15); darauf eine Skizze mit Kreis Ø 10 im
Ursprung, Extrusion *Bis Nächste*, Richtung *Umgekehrt*, mit *Vereinigen* – der Abzweig endet
genau an der Rohrwand. Danach die Bohrungen von Rohr und Abzweig ausschneiden (für den Abzweig
ebenfalls *Bis Nächste*: schneidet bis in den Rohr-Innenraum).

Arbeitsebenen erscheinen orange im Grafikbereich, lassen sich anklicken und als Skizzenebene
(S) oder Spiegelebene nutzen.

## Parameter (Verwalten › Parameter, fx)

Tabelle mit Name, Einheit (mm, Grad, oE), Gleichung, berechnetem Wert und Kommentar. Gleichungen
dürfen andere Parameter nutzen (`breite / 30`), Funktionen wie `sqrt`, `min`, `max`, `sin` (Grad)
und Einheiten (`2 cm`). Kreisbezüge und unbekannte Namen werden in der Zeile gemeldet.
Formeln funktionieren in jedem Längenfeld (Anzeige „fx“) und in Skizzenbemaßungen (Anzeige
„fx: 25“). Bei Extrusion, Grundkörpern und Skizzenmaßen merkt sich createIt die Formel: Ändert sich
ein Parameter, ändert sich das Modell mit (ein Rückgängig-Schritt). In den übrigen Dialogen wird die
Formel beim Eingeben ausgerechnet, aber noch nicht gespeichert.

### Druck-Spiel „clearance“

Unter *Extras › Optionen › Druck* steht das *Spiel für Passungen* (Standard 0,2 mm). Es hängt vom
Drucker und Material ab, nicht vom Bauteil, und steht in allen Formeln als Parameter `clearance`
bereit, z. B. Bohrung für einen 8-mm-Stift: `8 + 2 * clearance`. Die Parametertabelle zeigt ihn
oben als Vorgabe (nur lesbar, der Name ist reserviert). Neue Gewinde verwenden ihn automatisch.
Ändert man die Einstellung, rechnen alle Formeln neu, auch Skizzenbemaßungen (ein
Rückgängig-Schritt); ein geöffnetes Bauteil übernimmt das Spiel des eigenen Rechners.

## Unterdrücken

Rechtsklick auf ein Feature im Modellbrowser › *Features unterdrücken*: Das Feature bleibt in der
Liste (durchgestrichen), wird aber beim Aufbau übersprungen. Erneut wählen hebt das auf.

## Dateien, Rückgängig, Wiederherstellung

- Schnellzugriff (Titelzeile) und Anwendungsmenü: Neu, Öffnen…, Speichern. Gespeichert wird als
  `<Name>.cit.json` (Download); beim Öffnen wird der Dateiname zum Bauteilnamen.
- Das Bauteil wird zusätzlich laufend im Browser zwischengespeichert und nach einem Neuladen
  wiederhergestellt.
- Rückgängig/Wiederherstellen: jede Änderung ist ein Schritt; ein Feature-Dialog mit Vorschau zählt
  als ein Schritt, Abbrechen verwirft ihn ganz.

## Anwendungsmenü

Das orange „cI“-Symbol links oben öffnet das Anwendungsmenü (wie das „I“ in Inventor):
Neu, Öffnen…, Speichern, *Für 3D-Druck exportieren*.

## Grundkörper (vereinfacht gegenüber Inventor)

Quader und Zylinder werden numerisch eingegeben: Maße, Mittelpunkt der Grundfläche (X, Y, Z) und
die Operation Vereinigung / Differenz / Schnittmenge / Neuer Volumenkörper. Die Grundfläche liegt
parallel zur XY-Ebene, die Höhe zeigt in +Z – im Slicer liegt das Teil damit flach auf dem Druckbett.
Längen akzeptieren Einheiten („1 in“, „2 cm“); ohne Einheit gilt die eingestellte.

## Export für den 3D-Druck

Dateityp STL (binär oder ASCII), 3MF oder STEP (exakte Geometrie im Format AP214, für andere
CAD-Programme; Auflösung spielt dafür keine Rolle), Auflösung Hoch / Mittel / Niedrig / Benutzerdefiniert
(Oberflächen- und Normalenabweichung wie in Inventors STL-Optionen), Einheit in der Datei.
Vor dem Speichern prüft createIt genau das Netz, das gespeichert wird: geschlossen, Volumen und
Abweichung zum exakten Volumen, Abmessungen, Bauraum des eingestellten Druckers.

*Aufs Druckbett legen*: Bei offenem Export-Dialog eine ebene Fläche im Grafikbereich anklicken
(oder vorher auswählen). Die Datei wird dann so gedreht, dass diese Fläche unten auf Z = 0 liegt,
mittig in X/Y; Abmessungen und Bauraum-Prüfung zeigen die gedrehte Lage. Das Modell selbst bleibt
unverändert. *Zurücksetzen* exportiert wieder wie modelliert.

*Volumenkörper* (nur bei mehreren Körpern): Häkchen für jeden Körper, der in die Datei soll.
Vorgewählt sind die sichtbaren Körper – einen Körper einzeln exportieren heißt also: die anderen im
Modellbrowser ausblenden oder hier abwählen. Ist genau einer gewählt, bekommt der Dateiname seine
Nummer (`Bauteil1_2.stl`).

## Baugruppen (Zusammenfügen)

Vereinfacht gegenüber Inventor: Es gibt keine eigene Baugruppendatei. Andere Bauteile werden in
das aktuelle Bauteil *platziert* und dort als eigene Volumenkörper geführt; Export, Zeichnung,
Messen und Schnittansicht funktionieren deshalb unverändert.

- *Platzieren*: eine `.cit.json`-Datei wählen. Das Bauteil wird als **Kopie** übernommen (die Datei
  bleibt eigenständig; spätere Änderungen am Original kommen nicht automatisch an). Im Dialog
  Position und Drehung (um X, dann Y, dann Z) eingeben. *Fixiert* hält die Komponente fest; in
  einem leeren Bauteil ist die erste Komponente fixiert, sonst sind die eigenen Körper die feste
  Bezugsgröße. Doppelklick auf die Komponente im Modellbrowser ändert sie.
- *Abhängig machen*: Typ wählen, dann zwei Flächen anklicken (Auswahl 1 und 2):
  - *Passend*: zwei ebene Flächen liegen gegeneinander (mit *Versatz* als Spalt), oder zwei
    Zylinderflächen werden achsgleich (Bolzen in Bohrung),
  - *Fluchtend*: zwei ebene Flächen zeigen in dieselbe Richtung, mit *Versatz* dazwischen,
  - *Winkel*: Winkel zwischen den Normalen zweier ebener Flächen.

  Ursprungs- und Arbeitsebenen sind ebenfalls wählbar. Die Komponenten bewegen sich sofort; alle
  Abhängigkeiten werden gemeinsam gelöst, und eine Meldung erscheint, wenn sie sich
  widersprechen. Abhängigkeiten stehen im Modellbrowser und lassen sich ändern, unterdrücken und
  löschen. Für die Baugruppenbefehle gibt es keine Tastenkürzel (P und C gehören in der
  Bauteilumgebung zu Projizieren und Kreis).
- *Prüfen › Überlagerung analysieren*: listet sichtbare Körper, die sich durchdringen, mit dem
  gemeinsamen Volumen und färbt sie rot. Flächen, die sich nur berühren, zählen nicht.

## Zeichnung (Verwalten › Zeichnung)

Technische Zeichnung des Bauteils auf einem Blatt DIN A4 oder A3 quer, mit Rahmen und Schriftfeld
(Benennung = Bauteilname, Maßstab, Werkstoff aus *Optionen › Druck*, Datum, Format).

- Ansichten nach Projektionsmethode 1 (europäisch): Vorderansicht oben links, Draufsicht darunter,
  Seitenansicht von links rechts daneben; dazu wahlweise eine isometrische Ansicht. Die Kanten
  berechnet OpenCascade exakt mit Verdeckungsrechnung; verdeckte Kanten gestrichelt (abschaltbar,
  in der isometrischen Ansicht nie).
- *Maßstab* automatisch (größter Normmaßstab, der aufs Blatt passt) oder fest 10:1 … 1:100.
- *Gesamtmaße*: Breite und Höhe an der Vorderansicht, Tiefe an der Draufsicht.
- *Durchmesser*: Bohrungen und Wellen, die in einer Ansicht als Kreis erscheinen, bekommen ein
  Durchmessermaß mit Hinweislinie; gleiche Durchmesser werden zusammengefasst („4× Ø5“).
  Rundungen (Viertelkreise) werden nicht bemaßt.
- *Mittellinien*: Mittelkreuze an Kreisen, Mittellinien an Bohrungen und Wellen in der Seitenansicht.
- *Seitenansicht als Schnitt A–A*: Die Seitenansicht wird zum Schnitt durch die Mitte des
  Bauteils, Schnittflächen schraffiert (45°); in der Vorderansicht erscheint der Schnittverlauf mit
  Pfeilen und Buchstaben. *Lage X* verschiebt die Schnittebene von der Mitte aus.
- *Bemaßung* (Taste **D**, solange das Zeichnungsfenster offen ist), wie Inventors allgemeine
  Bemaßung:
  - zwei Punkte (Ecken, Kreismitten rasten ein) → Abstand; über oder unter den Punkten platziert
    waagerecht, daneben senkrecht, sonst parallel zur Verbindung,
  - eine Kante, dann ins Leere klicken → ihre Länge,
  - zwei nicht parallele Kanten → Winkel; der Sektor folgt der Mausposition,
  - einen Kreisrand → Durchmesser, bei Rundungen (Bögen) Radius.

  Eine blaue Vorschau zeigt das Maß vor dem Platzieren. **Esc** bricht ab. Ein Klick auf eine
  Maßzahl wählt das Maß, **Entf** oder *Maß löschen* entfernt es; **Strg+Z**/**Strg+Y** gelten
  auch im Zeichnungsfenster. Maße hängen an den Modellpunkten und folgen Maßstab und Anordnung;
  passt ein Maß nach einer Modelländerung nicht mehr, wird es ausgeblendet und gemeldet.
- Einstellungen und Maße der Zeichnung werden mit dem Bauteil gespeichert (auch in der
  `.cit.json`-Datei); jede Änderung ist ein Rückgängig-Schritt.
- Speichern als PDF (Vektor, zum Drucken in Originalgröße), SVG oder DXF (R12, Layer SICHTBAR,
  VERDECKT, MASSE, MITTELLINIE, RAHMEN, TEXT – für CAD und Laserschneider).
- Gezeichnet werden die sichtbaren Volumenkörper; die Ansichten werden jedes Mal aus dem aktuellen
  Modell berechnet. Einzelheiten (Detailansichten) gibt es noch nicht.

## Messen (Prüfen › Messen)

Eine oder zwei Flächen bzw. Kanten im Grafikbereich anklicken (auch per Rechtsklick › Messen).
Angezeigt werden exakt aus dem Volumenmodell: Fläche, Kantenlänge, Durchmesser runder Flächen und
Kreiskanten, bei zwei Elementen der kleinste Abstand, der Winkel (Ebenen/gerade Kanten) und bei
parallelen runden Elementen der Achsabstand. Darunter Volumen, Oberfläche, Abmessungen und die
Masse des Körpers als Vollkörper im eingestellten Material (Optionen › Druck) – die echte Masse
hängt von Füllung und Wandstärke im Slicer ab. Ein dritter Klick beginnt eine neue Messung.

## Schnittansicht (Ansicht › Halbschnittansicht)

Zeigt das Bauteil aufgeschnitten, z. B. um Wandstärken, Bohrungen oder Gewinde innen zu prüfen.
Ebene (Ursprungsebene, Arbeitsebene oder ebene Fläche) wählen – vorher markiert oder im Dialog
anklicken –, *Versatz* verschiebt den Schnitt, *Andere Seite zeigen* dreht ihn um. Schnittflächen
erscheinen rot; Teile vor dem Schnitt lassen sich nicht anklicken. Nur die Darstellung wird
geschnitten, Export und Modell bleiben vollständig. *Schnittansicht beenden* zeigt wieder alles.

## Druckanalyse (Prüfen › Druckanalyse)

Färbt das Bauteil für den 3D-Druck ein und bleibt offen, während man weiterarbeitet (die Färbung
folgt jeder Änderung, auch Rückgängig). Druckrichtung ist +Z wie im Slicer.

- **Überhang:** nach unten zeigende Flächen, die stärker geneigt sind als der Überhangwinkel
  (*Optionen › Druck*, Standard 45° gegen die Senkrechte), rot – dort braucht der Slicer Stützen.
  Die Auflagefläche auf dem Druckbett ist blau. Dazu Abmessungen und ob das Teil in den Bauraum des
  eingestellten Druckers passt.
- **Wandstärke:** von jeder Fläche aus senkrecht durch das Material gemessen. Orange ist dünner als
  die Mindestwandstärke (*Optionen › Druck*, Standard 0,8 mm), rot dünner als die Düse. Die dünnste
  Stelle steht in der Liste.

Die Legende nennt die Fläche je Farbe. Berechnet wird auf dem Anzeigenetz; bei sehr feinen Netzen
(viele Tausend Dreiecke) dauert die Wandstärke etwas.

## Importieren (Verwalten › Einfügen › Importieren)

STEP- (*.step, *.stp) oder STL-Dateien (*.stl) als Körper laden, z. B. ein gekauftes Gehäuse als
Grundlage oder ein Bauteil von Printables zum Anpassen. Ist schon ein Körper da, wird vereinigt,
sonst entsteht ein neuer Körper; Operation und (bei STL) die Einheit der Datei lassen sich über
*Bearbeiten* am Eintrag „Importiert1“ ändern. Importiert werden können Dateien bis 100 MB; die
Datei wird komprimiert im Bauteil gespeichert.
- **STEP** ist exakt: Bohrungen, Rundungen, Fasen und Skizzen auf den Flächen funktionieren wie bei
  eigenen Körpern.
- **STL** ist ein Dreiecksnetz ohne Einheit; das Netz muss geschlossen sein.
  - Bis 60.000 Dreiecke wird es ein Volumenkörper: Jedes Dreieck wird eine Fläche. Vereinigen,
    Differenz und Bohrungen gehen; Rundungen und Fasen an Netzkanten sind kaum sinnvoll. Ein Netz
    mit 50.000 Dreiecken braucht etwa eine halbe Minute.
  - Dichtere Netze (typisch für Modelle von Printables, bis 100 MB und Millionen Dreiecke) bleiben
    ein **Netzkörper** (im Modell-Browser „Netzkörper1“). Vereinigen, Differenz, Schnittmenge,
    Bohrungen, Muster, Spiegeln, Messen, Druckanalyse, Schnittansicht und STL-/3MF-Export gehen.
    Ebene Bereiche lassen sich als Skizzenebene wählen. Nicht möglich sind Rundung, Fase,
    Wandung und Gewinde (ausgegraut, wenn das Teil nur Netzkörper hat).
  - Wird ein eigener Körper mit einem Netzkörper verrechnet, wird das Ergebnis ebenfalls ein
    Netzkörper; runde Flächen sind dann fein facettiert (0,01 mm).
  - STEP-Export eines Netzkörpers schreibt Dreiecksflächen (höchstens 250.000 Dreiecke),
    Zeichnungsansichten zeigen Kanten und Umrisse ohne Mittellinien und Durchmesser, Messungen von
    Abständen sind angenähert (zwischen Netzpunkten).

## KI-Import (Verwalten › Einfügen › KI-Import)

Erstellt aus technischen Zeichnungen, Skizzen, PDFs oder Fotos ein parametrisches Bauteil. Claude
(Anthropic) oder ein lokales Modell liest die Unterlagen und liefert einen Bauplan; createIt setzt ihn als normale Skizzen mit
Bemaßungen, Extrusionen, Drehungen und Benutzerparametern um – alles bleibt bearbeitbar.

Einrichten unter *Extras → Anwendungsoptionen → KI-Import*:

- *KI-Import aktivieren* (standardmäßig aus) und den *Anbieter* wählen: **Anthropic Claude (Cloud)**,
  **Lokales Modell (OpenAI-kompatibel)** oder **Claude-Abo (Pro/Max) über claude.ai – von Hand**.
- Für Anthropic den **Anthropic-API-Schlüssel** eintragen
  (Konto unter console.anthropic.com; die Kosten laufen über diesen Schlüssel). Der Schlüssel bleibt
  nur in diesem Browser: Er steht nicht in Bauteildateien, nicht im Einstellungs-Export und nicht im
  Repository.
- *Modell*: Claude Opus 5.5 (Standard), Fable 5.2 (am stärksten, teurer), Sonnet 5.5 (schneller,
  günstiger), Haiku 5.5 (am günstigsten) sowie die älteren Opus 5, Sonnet 5 und Opus 4.8.
  *Andere Modell-ID*: überschreibt die Auswahl, z. B. für ein neueres Modell.
  *Gründlichkeit*: wie viel Claude nachdenkt (Standard Hoch).
- **Claude-Abo (Pro/Max):** Ein claude.ai-Abo gilt nicht für die API (API-Nutzung wird immer über
  ein eigenes Konto unter console.anthropic.com abgerechnet; Max-, Ultra- und Team-Abos enthalten
  monatliche API-Guthaben, die man dort einlösen kann, Pro nicht). Mit diesem Anbieter geht es
  ohne Schlüssel von Hand: Im Import-Dialog Hinweise eintragen, *Prompt kopieren*, in claude.ai
  einfügen, die Zeichnungen dort anhängen und senden; die ganze Antwort von Claude in das Feld
  *Antwort von Claude* einfügen und *Antwort auswerten*. createIt sucht den JSON-Block heraus.
- *Eigener Endpunkt*: leer lassen; nur für einen späteren eigenen Proxy.
- Für ein lokales Modell die **Server-Adresse mit /v1** eintragen, z. B. `http://localhost:8080/v1`
  (llama.cpp `llama-server`), `http://localhost:11434/v1` (Ollama) oder `http://localhost:1234/v1`
  (LM Studio); ein Server im Heimnetz geht genauso mit seiner IP. *Lokales Modell* leer lassen nimmt
  das erste Modell des Servers; im Import-Dialog lässt es sich aus der Liste des Servers wählen.
  Einen Schlüssel brauchen lokale Server meist nicht.
  Voraussetzungen: Das Modell muss Bilder verstehen (Vision-Modell, bei llama-server mit `--mmproj`),
  und der Server muss Anfragen aus dem Browser erlauben (CORS: llama-server und LM Studio-Option
  „CORS“; Ollama mit `OLLAMA_ORIGINS=*`). PDFs wandelt createIt vorher im Browser in Bilder um
  (bis 4 Seiten). Strukturierte Ausgabe per `response_format`; kann der Server das nicht, fragt
  createIt ein zweites Mal mit dem Schema im Prompt. Kleine lokale Modelle liefern deutlich
  ungenauere Baupläne als Claude – die Annahmen im Ergebnis genau lesen.
- *Vor dem Hochladen nachfragen* (Standard an): Analysieren geht erst nach dem Häkchen
  „Dateien und Hinweise an Anthropic senden“.

Ablauf: Dateien wählen (PDF bis 30 MB, PNG/JPEG/WebP/GIF; große Fotos werden verkleinert),
Hinweise eintragen („Halter für 25-mm-Rohr, Wand 3 mm“), bei Fotos ein **bekanntes Maß** angeben
(„die Platte ist 80 mm breit“) → *Analysieren*. Nach ein bis zwei Minuten zeigt der Dialog den
Bauplan: Parameter, Schritte und die **Annahmen** (geschätzte Maße, weggelassene Details).
*Übernehmen* fügt alles in das offene Bauteil ein – ein einziger Schritt für Rückgängig.

Grenzen: Der Bauplan kennt nur Extrusion und Drehung von Rechteck, Kreis und Polygon, je ein Profil
pro Skizze. Rundungen, Fasen, Gewinde und Freiformflächen lässt Claude weg und nennt sie unter
Annahmen; sie lassen sich danach von Hand ergänzen. Maße aus Fotos sind Schätzungen.

## Installieren und offline arbeiten

Der Produktions-Build (`./start.sh prod` bzw. ein veröffentlichter Build) ist eine installierbare
Web-App: In Chrome/Edge über das Installieren-Symbol in der Adressleiste. Beim ersten Besuch lädt
der Browser alles einmal (rund 25 MB, vor allem OpenCascade) in seinen Zwischenspeicher; danach
startet createIt auch ohne Netz. Eine neue Version wird beim nächsten Online-Start übernommen.
Der Entwicklungsserver (`./start.sh`) arbeitet bewusst ohne Offline-Speicher.

## Modellbrowser

- *Ursprung* aufklappen: YZ-, XZ-, XY-Ebene, X-, Y-, Z-Achse, Mittelpunkt
- Rechtsklick → *Sichtbarkeit* blendet ein Element ein oder aus (neue Bauteile: alles ausgeblendet)
- Features: Doppelklick oder Rechtsklick → *Feature bearbeiten* bzw. *Skizze bearbeiten*; Rechtsklick → *Löschen*.
  Ein Feature, das nicht berechnet werden kann, erscheint rot; der Tooltip nennt den Grund.
- *Volumenkörper(n)* listet die Körper; jeder wird im 3MF ein eigenes Objekt. Rechtsklick auf
  einen Körper: *Sichtbarkeit*, *Nur diesen anzeigen*, *Alle anzeigen*. Ausgeblendete Körper
  lassen sich nicht anklicken und werden standardmäßig nicht exportiert; die Sichtbarkeit wird
  nicht in der Projektdatei gespeichert.
- Esc bricht jeden Dialog ab.
