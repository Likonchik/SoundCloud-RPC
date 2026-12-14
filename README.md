<div align="center">

<img src="extension/icons/icon.svg" width="82" alt="">

# SoundCloud RPC

**One less “what’s that track?” in your Discord chat.**

[Download for Linux](https://github.com/Likonchik/SoundCloud-RPC/releases/latest) · [Русский](docs/ru.md) · [Українська](docs/uk.md) · [Deutsch](docs/de.md) · [Español](docs/es.md)

</div>

<img align="right" src="docs/popup.png" width="290" alt="SoundCloud RPC settings with a sample track">

Play a track on SoundCloud in **Firefox or Zen**. Your Discord profile shows the cover, artist, title and playback progress. Friends can jump straight to the track or explore the artist.

### Your music, your call

- **Take a break.** Keep the paused track visible or hide it automatically.
- **Choose a label.** Switch between *Listening to* and *Playing*.
- **Share a link.** Turn track and artist buttons on or off together.
- **Go quiet.** The top switch clears your Discord activity.
- **Pick a language.** Follow your browser or choose English, Russian, Ukrainian, German or Spanish.

<br clear="right">

## Get a track on your profile

You need Linux, Firefox 109+ or Zen, Python 3, Bash and Discord Desktop running under the same user. The web version of Discord has no local IPC socket for the bridge.

1. Download **SoundCloud-RPC-1.1.0-linux.zip** from [Releases](https://github.com/Likonchik/SoundCloud-RPC/releases/tag/v1.1.0). Extract it somewhere you plan to keep it. The standalone XPI only contains the browser extension.
2. Open a terminal in the extracted folder and run `bash install.sh`. This registers the Python bridge with Firefox and Zen for your user. Moving the folder? Run the script again from its new home.
3. Start Discord Desktop. In the browser, open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and select `extension/manifest.json`.
4. Reload any open SoundCloud tabs and [play a track](https://soundcloud.com/). Click the orange cloud and select **Test connection**.

> **This build is unsigned.** Temporary loading lasts until the browser restarts. Repeat step 3 after a restart. The bridge registration stays in place.

## What leaves your computer?

The extension reads SoundCloud playback information. A local Python process sends activity to Discord through its IPC socket. This can include the track, artist, artwork URL, timing, playlist, genre, likes and links. **Turn presence off before listening privately.** Settings stay in browser storage.

The public Discord application ID `1579880361859612772` is built in. You can enter your own in **Advanced** and restore the default at any time. No Discord password, user token or developer account is required.

## If the cloud goes quiet

| Symptom | What to check |
| --- | --- |
| Check the native host | Run `bash install.sh` again from the extracted folder. Check that the browser can run the Python file there. |
| Discord unavailable | Start Discord Desktop and test the connection. Sandboxed installs may block access to the IPC socket. Hover over the status for error details. |
| Connected but no track | Reload SoundCloud, resume playback and check Discord’s activity privacy settings. |
| Removing the extension | Remove the add-on and delete `soundcloud_discord_rpc.json` from `~/.mozilla/native-messaging-hosts/` and `~/.config/zen/native-messaging-hosts/`. |

## Build locally

Run `node --test tests/*.test.js` to check the background logic and translations. Run `bash build.sh` to generate the unsigned XPI, Linux bundle and checksums in `dist/`. Building does not register the native host.

Independent community project. SoundCloud and Discord are trademarks of their respective owners.
