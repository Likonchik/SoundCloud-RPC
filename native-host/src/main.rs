//! Firefox Native Messaging (stdin/stdout) to Discord IPC on Linux and Windows.
#![cfg_attr(windows, windows_subsystem = "windows")]

#[cfg(unix)]
#[path = "unix.rs"]
mod platform;
#[cfg(windows)]
#[path = "windows.rs"]
mod platform;

use serde_json::{json, Value};
use std::io::{self, Error, ErrorKind, Read, Write};
use std::path::PathBuf;

const LIMIT: usize = 1024 * 1024;

fn invalid(message: &str) -> Error {
    Error::new(ErrorKind::InvalidData, message)
}

fn number(reader: &mut impl Read) -> io::Result<u32> {
    let mut bytes = [0; 4];
    reader.read_exact(&mut bytes)?;
    Ok(u32::from_le_bytes(bytes))
}

fn read_message(reader: &mut impl Read) -> io::Result<Value> {
    let size = number(reader)? as usize;
    if size > LIMIT {
        return Err(invalid("Message too large"));
    }
    let mut bytes = vec![0; size];
    reader.read_exact(&mut bytes)?;
    Ok(serde_json::from_slice(&bytes)?)
}

fn send(writer: &mut impl Write, opcode: Option<u32>, message: &Value) -> io::Result<()> {
    let mut frame = Vec::with_capacity(512);
    if let Some(op) = opcode {
        frame.extend(op.to_le_bytes());
    }
    let offset = frame.len();
    frame.extend([0; 4]);
    serde_json::to_writer(&mut frame, message)?;
    let len = (frame.len() - offset - 4) as u32;
    frame[offset..offset + 4].copy_from_slice(&len.to_le_bytes());
    writer.write_all(&frame)?;
    writer.flush()
}

struct Discord {
    stream: platform::Stream,
    id: String,
    path: PathBuf,
    sequence: u64,
}

impl Discord {
    fn connect(id: &str) -> io::Result<Self> {
        let mut last = Error::new(ErrorKind::NotFound, "Start Discord Desktop");
        for path in platform::candidates() {
            let Ok(stream) = platform::open(&path) else {
                continue;
            };
            let mut client = Self {
                stream,
                id: id.into(),
                path,
                sequence: 0,
            };
            send(&mut client.stream, Some(0), &json!({"v":1, "client_id":id}))?;
            match client.wait_for(None) {
                Ok(()) => return Ok(client),
                Err(err) => last = err,
            }
        }
        Err(last)
    }

    fn wait_for(&mut self, nonce: Option<&str>) -> io::Result<()> {
        for _ in 0..32 {
            let opcode = number(&mut self.stream)?;
            let body = read_message(&mut self.stream)?;
            match opcode {
                3 => send(&mut self.stream, Some(4), &body)?,
                2 | 1 if opcode == 2 || body["evt"] == "ERROR" => {
                    return Err(invalid(
                        body["data"]["message"]
                            .as_str()
                            .unwrap_or("Discord rejected request"),
                    ));
                }
                1 if nonce.is_none() && body["evt"] == "READY" => return Ok(()),
                1 if nonce.is_some() && body["nonce"].as_str() == nonce => return Ok(()),
                _ => continue,
            }
        }
        Err(invalid("No matching Discord reply"))
    }

    fn set(&mut self, activity: &Value) -> io::Result<()> {
        self.sequence += 1;
        let nonce = self.sequence.to_string();
        let body = json!({"cmd":"SET_ACTIVITY","nonce":nonce,
            "args":{"pid":std::process::id(),"activity":activity}});
        send(&mut self.stream, Some(1), &body)?;
        self.wait_for(Some(&nonce))
    }
}

fn handle(client: &mut Option<Discord>, msg: &Value) -> io::Result<Value> {
    let action = msg["action"].as_str().unwrap_or("");
    let id = msg["client_id"].as_str().unwrap_or("");
    if id.parse::<u64>().is_err() {
        return Err(invalid("Invalid client ID"));
    }
    match action {
        "clear_activity" => {
            if let Some(conn) = client.as_mut() {
                conn.set(&Value::Null)?;
            }
            return Ok(json!({"ok":true,"cleared":true}));
        }
        "ping" => (),
        "set_activity" if msg["activity"].is_object() => (),
        _ => return Err(invalid("Invalid action or activity")),
    }
    if client
        .as_ref()
        .is_some_and(|c| c.id != id || !platform::alive(&c.stream, &c.path))
    {
        *client = None;
    }
    for attempt in 0..2 {
        if client.is_none() {
            *client = Some(Discord::connect(id)?);
        }
        if let Some(conn) = client.as_mut() {
            if action == "set_activity" {
                if let Err(err) = conn.set(&msg["activity"]) {
                    *client = None;
                    if attempt == 0 && err.kind() != ErrorKind::InvalidData {
                        continue;
                    }
                    return Err(err);
                }
            }
            return Ok(json!({"ok":true,"connected":true,"socket_path":conn.path}));
        }
    }
    Err(invalid("Discord unavailable"))
}

fn main() -> io::Result<()> {
    #[cfg(windows)]
    if !platform::start()? {
        return Ok(());
    }
    #[cfg(windows)]
    let watchdog = platform::watchdog();
    let mut client = None;
    let mut input = io::stdin().lock();
    let mut output = io::stdout().lock();
    while let Ok(msg) = read_message(&mut input) {
        #[cfg(windows)]
        let _ = watchdog.send(true);
        let response = handle(&mut client, &msg)
            .unwrap_or_else(|err| json!({"ok":false,"connected":false,"error":err.to_string()}));
        #[cfg(windows)]
        let _ = watchdog.send(false);
        send(&mut output, None, &response)?;
    }
    // Dropping the socket also removes this process's activity on browser exit.
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_large_or_truncated_frames() {
        assert!(read_message(&mut u32::MAX.to_le_bytes().as_slice()).is_err());
        assert!(read_message(&mut [3, 0, 0, 0, 1].as_slice()).is_err());
    }
    #[test]
    fn unicode_native_message() {
        let mut frame = Vec::new();
        let msg = json!({"details":"Трек ♥"});
        send(&mut frame, None, &msg).unwrap();
        assert_eq!(read_message(&mut frame.as_slice()).unwrap(), msg);
    }
}
