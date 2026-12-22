# Die 12 Rauhnächte · KindSein

Begleit-App für die 12 Rauhnächte im Design der KindSein Akademie.
Live: https://rauhnaechte.kindsein.online (Netlify-Seite `kindsein-rauhnaechte`; Netlify-Schutz „Visitor access“ muss aus bleiben)

## Was die App kann

- 13 Kacheln: Einstimmung und Nacht 1 bis 12, mit „Heute“-Markierung und Häkchen für erledigte Nächte
- Hinweis-Box mit eigener Überschrift, Symbol und Farbe
- Text-Baustein mit wählbarem Hintergrund
- Text-Baustein und Hinweis-Box mit Editor: Fett, Kursiv, Schriftgröße in Pixeln, Textmarker, Schriftarten, Schriftfarbe, Bildgröße, Links, Aufzählungen mit Punkt oder Strich, Bilder im Text
- Baukasten pro Nacht (auch die Überschrift: Datum, Titel, zweite Zeile, Text): Banner, Überschrift, Text, Bild, Video (Datei oder YouTube/Vimeo-Link), Audio, PDF/Download, Button, Hinweis-Box, Trennlinie, Abstand (Dateien bis 50 MB)
- Änderungen werden als Entwurf gespeichert und erst mit „Online speichern“ für Käuferinnen sichtbar
- Zugang nur nach Bezahlung über Stripe Checkout (Preis und Texte der Verkaufsseite in der App einstellbar), danach Anmelde-Link per E-Mail; Zugang ohne Ablaufdatum
- Push-Erinnerung um 8:00 und 20:00 Uhr (23.12. bis 5.1.), auf dem iPhone nach „Zum Home-Bildschirm“
- Persönliches Vision Board für jede Käuferin (eigene Bilder und Wünsche, nur für sie sichtbar, als Handy-Hintergrund speicherbar)
- Push-Erinnerungen nur vom 25.12. bis 06.01. (jedes Jahr), Uhrzeiten wählt jede Person selbst im Profil (oben rechts)
- Kontaktbereich mit Foto, in der App bearbeitbar
- Persönliches Journal unter jeder Nacht (zum Aufklappen, automatisch gespeichert, nur für die Käuferin sichtbar), Übersicht als PDF speicher- und druckbar
- Gutscheincodes (Prozent oder Euro, Anzahl, Ablaufdatum) in der App verwalten; bei 100 % Freischaltung ohne Zahlung
- Begrüßung und Text der Startseite von Admins änderbar; jede Kachel mit eigenem magischen Symbol
- Persönliche Begrüßung mit Vornamen (wird beim Kauf abgefragt, unter Hilfe änderbar)
- Bearbeiten nur für Admins der Akademie (Passwort und Bestätigungscode)

## Aufbau

| Teil | Wo |
| --- | --- |
| Web-App (`index.html`, `sw.js`, `manifest.webmanifest`) | Netlify-Seite `kindsein-rauhnaechte` |
| Datenbank, Speicher, Login | Supabase-Projekt der Akademie, eigene Tabellen `rauhnacht_*` und Bucket `rauhnaechte` |
| Server-Funktion (`supabase/functions/rauhnacht`) | Supabase Edge Function `rauhnacht` |
| Zeitsteuerung | `pg_cron`-Jobs `rauhnacht-push-morgens` (07:00 UTC) und `rauhnacht-push-abends` (19:00 UTC) |

`supabase/migration.sql` legt Tabellen, Zugriffsregeln und den Speicher an. Danach der Reihe nach `migration-002-verkaufsseite.sql`, `migration-003-preis.sql`, `migration-004-baukasten.sql`, `migration-005-kopf.sql`, `migration-006-visionboard.sql`, `migration-007-gutscheine.sql`, `migration-008-journal.sql` und `migration-009-startseite.sql, supabase/migration-010-zeiten-kontakt.sql` ausführen. Die Datei lässt sich erneut ausführen, ohne Daten zu verlieren.

### Einstellungen der Server-Funktion (Supabase-Secrets)

- `RN_APP_URL`: Adresse der App
- `RN_STRIPE_MODE`: `test` oder `live` (wählt `STRIPE_SECRET_KEY` bzw. `STRIPE_LIVE_SECRET_KEY`)
- `RN_CRON_SECRET`: Passwort der Zeitsteuerung (auch im Supabase-Vault als `rauhnacht_cron_secret`)

Werte gehören nie in dieses Repository.

## Ändern und veröffentlichen

- Web-App: Dateien im Hauptordner ändern und auf Netlify hochladen (z. B. Netlify-Seite mit diesem Repository verbinden).
- Server-Funktion: `supabase functions deploy rauhnacht --no-verify-jwt`
- Neue Adresse, z. B. `rauhnaechte.kindsein.online`: in Netlify als Domain eintragen, beim Domain-Anbieter einen CNAME auf `kindsein-rauhnaechte.netlify.app` setzen und die Adresse in Supabase unter Auth → URL-Konfiguration sowie in `RN_APP_URL` ergänzen.
