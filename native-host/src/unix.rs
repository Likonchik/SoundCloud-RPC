pub use std::os::unix::net::UnixStream as Stream;
use std::{
    env, io,
    path::{Path, PathBuf},
    time::Duration,
};

pub fn open(path: &Path) -> io::Result<Stream> {
    let stream = Stream::connect(path)?;
    let timeout = Some(Duration::from_millis(2500));
    stream.set_read_timeout(timeout)?;
    stream.set_write_timeout(timeout)?;
    Ok(stream)
}

pub fn alive(_: &Stream, path: &Path) -> bool {
    path.exists()
}

pub fn candidates() -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    for var in ["XDG_RUNTIME_DIR", "TMPDIR", "TMP", "TEMP"] {
        if let Some(path) = env::var_os(var).map(PathBuf::from) {
            if path.is_absolute() && !dirs.contains(&path) {
                dirs.push(path);
            }
        }
    }
    if let Some(runtime) = env::var_os("XDG_RUNTIME_DIR") {
        for sub in [
            "app/com.discordapp.Discord",
            "snap.discord",
            ".flatpak/com.discordapp.Discord/xdg-run",
        ] {
            dirs.push(PathBuf::from(&runtime).join(sub));
        }
    }
    dirs.push("/tmp".into());
    dirs.into_iter()
        .flat_map(|dir| (0..10).map(move |i| dir.join(format!("discord-ipc-{i}"))))
        .collect()
}
