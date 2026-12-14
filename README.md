<div align="center">

<img src="extension/icons/icon.svg" width="82" alt="">

# SoundCloud RPC

**One less “what’s that track?” in your Discord chat.**

[Download for Windows & Linux](https://github.com/Likonchik/SoundCloud-RPC/releases/latest) · [Русский](docs/ru.md) · [Українська](docs/uk.md) · [Deutsch](docs/de.md) · [Español](docs/es.md)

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

Use Firefox 109+ or Zen with Discord Desktop running under the same user. Choose the [release archive](https://github.com/Likonchik/SoundCloud-RPC/releases/tag/v1.3.0) for your system and extract it to a permanent, writable folder. The standalone XPI only contains the browser extension.

Both bridges are written in Rust. They start on demand and disconnect after 30 seconds without an active presence or an open popup.

### Windows 10/11 · x64

1. Download **SoundCloud-RPC-1.3.0-windows-x64.zip** and extract it.
2. Double-click **SoundCloud-RPC.exe** and confirm registration. This portable bridge writes its manifest beside the executable and registers it under `HKCU\Software\Mozilla\NativeMessagingHosts\soundcloud_discord_rpc`. No Python or administrator privileges are required. The browser starts the bridge when needed.
3. Follow the browser steps below. If you move the folder, register it again.

The executable is unsigned. Tested under Wine with a simulated Discord IPC server. A full test on Windows with Discord Desktop is still pending.

### Linux

Download **SoundCloud-RPC-1.3.0-linux.zip**. With Bash and Python 3 installed, run `bash install.sh` in the extracted folder. Repeat if you move it.

### Firefox or Zen

1. Start Discord Desktop. In the browser, open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and select `extension/manifest.json`.
2. Reload any open SoundCloud tabs and [play a track](https://soundcloud.com/). Click the orange cloud and select **Test connection**.

> **This build is unsigned.** Temporary loading lasts until the browser restarts. Repeat browser step 1 after a restart. The bridge registration stays in place.

## What leaves your computer?

The extension reads SoundCloud playback information. The local Windows or Linux bridge sends activity to Discord through its IPC socket. This can include the track, artist, artwork URL, timing, playlist, genre, likes and links. **Turn presence off before listening privately.** Settings stay in browser storage.

The public Discord application ID `1579880361859612772` is built in. You can enter your own in **Advanced** and restore the default at any time. No Discord password, user token or developer account is required.

## If the cloud goes quiet

| Symptom | What to check |
| --- | --- |
| Check the native host | Run the EXE again on Windows or repeat `bash install.sh` on Linux. |
| Discord unavailable | Start Discord Desktop and test the connection. Sandboxed installs may block access to the IPC socket. Hover over the status for error details. |
| Connected but no track | Reload SoundCloud, resume playback and check Discord’s activity privacy settings. |
| Remove on Windows | Remove the add-on, close the browser and run `.\SoundCloud-RPC.exe --unregister` in PowerShell from the extracted folder before deleting it. |
| Remove on Linux | Remove the add-on and delete `soundcloud_discord_rpc.json` from `~/.mozilla/native-messaging-hosts/` and `~/.config/zen/native-messaging-hosts/`. |

## Build locally

On Linux, install stable Rust, Cargo and Python 3. Run `bash build.sh` to generate the unsigned XPI, the Linux bundle and checksums in `dist/`. Python handles packaging and Linux registration. The bridge runs as a standalone executable.

For both release archives, put LLVM-MinGW on your PATH so that `x86_64-w64-mingw32-clang` is available. Then run

```bash
rustup target add x86_64-unknown-linux-musl x86_64-pc-windows-gnullvm
RUST_TARGET=x86_64-unknown-linux-musl bash build.sh --windows
```

### Tests

- `node --test tests/*.test.js` checks extension settings, language selection and idle shutdown.
- `cargo test --locked --manifest-path native-host/Cargo.toml` checks the message format.
- `python3 tests/bridge_memory.py dist/soundcloud-rpc` exercises 10,000 updates with a mock Discord socket and reports Linux RSS and private memory in KiB.
- In an isolated Windows session with Discord closed, set `BRIDGE_EXE` to the absolute path of the extracted EXE. Run `cargo test --locked --manifest-path native-host/Cargo.toml -- --ignored` to test the packaged host against a simulated Discord named pipe.

Independent community project. SoundCloud and Discord are trademarks of their respective owners.
