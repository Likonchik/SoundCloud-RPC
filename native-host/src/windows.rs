use serde_json::json;
use std::env;
use std::ffi::OsStr;
use std::fs::{self, File, OpenOptions};
use std::io;
use std::os::windows::{ffi::OsStrExt, fs::OpenOptionsExt, io::AsRawHandle};
use std::path::{Path, PathBuf};
use std::ptr::{null, null_mut};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::time::Duration;
use windows_sys::Win32::{
    Storage::FileSystem::SECURITY_IDENTIFICATION,
    System::{Pipes::PeekNamedPipe, Registry::*},
    UI::WindowsAndMessaging::{MessageBoxW, IDYES, MB_ICONERROR, MB_OK, MB_YESNO},
};

const EXTENSION: &str = "soundcloud-discord-rpc@zen.local";
const KEY: &str = r"Software\Mozilla\NativeMessagingHosts\soundcloud_discord_rpc";
pub type Stream = File;

pub fn candidates() -> Vec<PathBuf> {
    (0..10)
        .map(|i| PathBuf::from(format!(r"\\.\pipe\discord-ipc-{i}")))
        .collect()
}

pub fn open(path: &Path) -> io::Result<Stream> {
    OpenOptions::new()
        .read(true)
        .write(true)
        .share_mode(0)
        .security_qos_flags(SECURITY_IDENTIFICATION)
        .open(path)
}

pub fn alive(pipe: &Stream, _: &Path) -> bool {
    // The File owns the handle for the duration of this non-consuming probe.
    unsafe {
        PeekNamedPipe(
            pipe.as_raw_handle(),
            null_mut(),
            0,
            null_mut(),
            null_mut(),
            null_mut(),
        ) != 0
    }
}

// Synchronous pipe I/O can block indefinitely if the server stops responding.
// Only time out a pending request, never the idle browser connection.
pub fn watchdog() -> mpsc::Sender<bool> {
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        while let Ok(true) = rx.recv() {
            if let Err(RecvTimeoutError::Timeout) = rx.recv_timeout(Duration::from_secs(8)) {
                std::process::exit(1);
            }
        }
    });
    tx
}

fn wide(text: &OsStr) -> Vec<u16> {
    text.encode_wide().chain([0]).collect()
}

fn check(code: u32) -> io::Result<()> {
    if code == 0 {
        Ok(())
    } else {
        Err(io::Error::from_raw_os_error(code as i32))
    }
}

fn register(remove: bool) -> io::Result<()> {
    let exe = env::current_exe()?;
    let manifest = exe.with_file_name("soundcloud_discord_rpc.json");
    let path = wide(manifest.as_os_str());
    let key = wide(OsStr::new(KEY));
    let bytes = (path.len() * 2) as u32;

    if remove {
        let mut current = vec![0u16; path.len()];
        let mut size = bytes;
        // The default registry value must still point at this copy of the bridge.
        unsafe {
            check(RegGetValueW(
                HKEY_CURRENT_USER,
                key.as_ptr(),
                null(),
                RRF_RT_REG_SZ,
                null_mut(),
                current.as_mut_ptr().cast(),
                &mut size,
            ))?;
            if current != path {
                return Err(super::invalid("Another copy is registered"));
            }
            check(RegDeleteKeyW(HKEY_CURRENT_USER, key.as_ptr()))?;
        }
        return fs::remove_file(manifest);
    }
    let data = json!({
        "name":"soundcloud_discord_rpc", "description":"SoundCloud Discord RPC",
        "path":exe, "type":"stdio", "allowed_extensions":[EXTENSION]
    });
    fs::write(manifest, serde_json::to_vec_pretty(&data)?)?;
    // REG_SZ size includes the terminating UTF-16 NUL.
    unsafe {
        check(RegSetKeyValueW(
            HKEY_CURRENT_USER,
            key.as_ptr(),
            null(),
            REG_SZ,
            path.as_ptr().cast(),
            bytes,
        ))
    }
}

fn dialog(message: &str, flags: u32) -> i32 {
    let body = wide(OsStr::new(message));
    let title = wide(OsStr::new("SoundCloud RPC"));
    unsafe { MessageBoxW(null_mut(), body.as_ptr(), title.as_ptr(), flags) }
}

pub fn start() -> io::Result<bool> {
    let mut args = env::args_os().skip(1);
    match args.next() {
        None => {
            if dialog(
                "Register this folder for Firefox and Zen? Keep it here after registration.",
                MB_YESNO,
            ) == IDYES
            {
                match register(false) {
                    Ok(()) => {
                        dialog("Registered for this user. Load the extension and start Discord Desktop.", MB_OK);
                    }
                    Err(err) => {
                        dialog(&err.to_string(), MB_ICONERROR);
                    }
                }
            }
        }
        Some(arg) if arg == "--register" => register(false)?,
        Some(arg) if arg == "--unregister" => register(true)?,
        // Firefox passes the manifest path followed by the extension ID.
        Some(_) if args.next().as_deref() == Some(OsStr::new(EXTENSION)) => return Ok(true),
        _ => return Err(super::invalid("Unexpected host arguments")),
    }
    Ok(false)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{number, read_message, send};
    use std::{
        os::windows::io::FromRawHandle,
        process::{Command, Stdio},
    };
    use windows_sys::Win32::{
        Foundation::{ERROR_PIPE_CONNECTED, INVALID_HANDLE_VALUE},
        Storage::FileSystem::{FILE_FLAG_FIRST_PIPE_INSTANCE, PIPE_ACCESS_DUPLEX},
        System::Pipes::{ConnectNamedPipe, CreateNamedPipeW, PIPE_TYPE_BYTE},
    };

    #[test]
    #[ignore = "requires an isolated Windows session with no Discord instance and BRIDGE_EXE set"]
    fn packaged_host() -> io::Result<()> {
        let exe = env::var_os("BRIDGE_EXE").expect("BRIDGE_EXE");
        let name = wide(candidates()[0].as_os_str());
        // Reserve the first pipe exclusively so the test cannot impersonate an existing server.
        let handle = unsafe {
            CreateNamedPipeW(
                name.as_ptr(),
                PIPE_ACCESS_DUPLEX | FILE_FLAG_FIRST_PIPE_INSTANCE,
                PIPE_TYPE_BYTE,
                1,
                4096,
                4096,
                0,
                null(),
            )
        };
        if handle == INVALID_HANDLE_VALUE {
            return Err(io::Error::last_os_error());
        }
        let mut pipe = unsafe { File::from_raw_handle(handle) };
        let mut child = Command::new(exe)
            .args(["soundcloud_discord_rpc.json", EXTENSION])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()?;
        let mut input = child.stdin.take().unwrap();
        let mut output = child.stdout.take().unwrap();
        let id = "1579880361859612772";
        send(&mut input, None, &json!({"action":"ping","client_id":id}))?;
        if unsafe { ConnectNamedPipe(handle, null_mut()) } == 0 {
            let err = io::Error::last_os_error();
            if err.raw_os_error() != Some(ERROR_PIPE_CONNECTED as i32) {
                return Err(err);
            }
        }
        assert_eq!(number(&mut pipe)?, 0);
        assert_eq!(read_message(&mut pipe)?["client_id"], id);
        send(&mut pipe, Some(1), &json!({"evt":"READY"}))?;
        assert_eq!(read_message(&mut output)?["connected"], true);
        for action in ["set_activity", "clear_activity"] {
            send(
                &mut input,
                None,
                &json!({"action":action,"client_id":id,"activity":{"details":"Трек ♥"}}),
            )?;
            assert_eq!(number(&mut pipe)?, 1);
            let request = read_message(&mut pipe)?;
            assert_eq!(request["cmd"], "SET_ACTIVITY");
            if action == "clear_activity" {
                assert!(request["args"]["activity"].is_null());
            } else {
                assert_eq!(request["args"]["activity"]["details"], "Трек ♥");
            }
            send(&mut pipe, Some(3), &json!({"ping":1}))?;
            assert_eq!(number(&mut pipe)?, 4);
            assert_eq!(read_message(&mut pipe)?["ping"], 1);
            send(&mut pipe, Some(1), &json!({"nonce":request["nonce"]}))?;
            assert_eq!(read_message(&mut output)?["ok"], true);
        }
        drop(input);
        assert!(child.wait()?.success());
        Ok(())
    }
}
