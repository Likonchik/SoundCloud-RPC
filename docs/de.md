# SoundCloud RPC · Deutsch

[Windows und Linux](https://github.com/Likonchik/SoundCloud-RPC/releases/tag/v1.2.0) · [English](../README.md)

Zeige in deinem Discord-Profil, was du auf SoundCloud hörst. Freunde sehen Titel, Interpret, Cover und Fortschritt und können den Track direkt öffnen.

## Einrichtung

### Windows 10/11 x64

Entpacke **SoundCloud-RPC-1.2.0-windows-x64.zip** in einen festen, beschreibbaren Ordner. Doppelklicke auf **SoundCloud-RPC.exe** und bestätige die Registrierung. Python und Administratorrechte sind nicht erforderlich. Fahre mit den Schritten 3 und 4 fort. Zum Entfernen den Browser schließen und im Ordner in PowerShell `.\SoundCloud-RPC.exe --unregister` ausführen.

Die EXE ist unsigniert und wurde unter Wine mit einem simulierten Discord-Server getestet.

### Linux

Du brauchst Linux, Firefox 109+ oder Zen, Bash, Python 3 und die Discord-Desktop-App.

1. Lade **SoundCloud-RPC-1.2.0-linux.zip** herunter und entpacke das Archiv an einem festen Ort. Der XPI-Datei allein fehlt die lokale Brücke.
2. Führe im entpackten Ordner `bash install.sh` ohne sudo aus. Wiederhole diesen Schritt, wenn du den Ordner verschiebst.
3. Starte Discord. Öffne im Browser `about:debugging#/runtime/this-firefox`, klicke auf „Temporäres Add-on laden“ und wähle `extension/manifest.json`.
4. Lade SoundCloud neu und starte einen Track. Klicke auf die orange Wolke und dann auf „Verbindung testen“.

Diese Version ist unsigniert. Wiederhole Schritt 3 nach jedem Browserneustart.

## Einstellungen

Wähle „Hört“ oder „Spielt“, ändere die Sprache und entscheide, ob Links und pausierte Titel sichtbar bleiben. Die Client-ID ist voreingestellt. Unter „Erweitert“ kannst du sie ändern oder zurücksetzen.

Discord kann unter anderem Titel, Cover, Wiedergabeposition, Playlist, Likes und Links anzeigen. Schalte den Status oben aus, bevor du privat Musik hörst.
