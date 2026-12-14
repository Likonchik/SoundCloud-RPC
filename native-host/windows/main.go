// Windows Native Messaging bridge for Firefox and Zen.
package main

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

const host = "soundcloud_discord_rpc"
const extID = "soundcloud-discord-rpc@zen.local"
const keyPath = `Software\Mozilla\NativeMessagingHosts\` + host
const dialogYes = 6 // Win32 IDYES
var peekNamedPipe = windows.NewLazySystemDLL("kernel32.dll").NewProc("PeekNamedPipe")

const maxSize = 1 << 20

type object = map[string]any

func register(remove bool) error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	path := filepath.Join(filepath.Dir(exe), host+".json")
	if remove {
		key, err := registry.OpenKey(registry.CURRENT_USER, keyPath, registry.QUERY_VALUE)
		if err != nil {
			return err
		}
		value, _, err := key.GetStringValue("")
		key.Close()
		if err != nil {
			return err
		}
		if !strings.EqualFold(value, path) {
			return errors.New("another folder is registered")
		}
		if err := registry.DeleteKey(registry.CURRENT_USER, keyPath); err != nil {
			return err
		}
		return os.Remove(path)
	}
	manifest, err := json.MarshalIndent(object{"name": host, "description": "SoundCloud Discord RPC", "path": exe, "type": "stdio", "allowed_extensions": []string{extID}}, "", "  ")
	if err != nil {
		return err
	}
	if err = os.WriteFile(path, manifest, 0600); err != nil {
		return err
	}
	key, _, err := registry.CreateKey(registry.CURRENT_USER, keyPath, registry.SET_VALUE)
	if err != nil {
		return err
	}
	defer key.Close()
	return key.SetStringValue("", path)
}

func dialog(message string, flags uint32) int32 {
	title, _ := windows.UTF16PtrFromString("SoundCloud RPC")
	body, _ := windows.UTF16PtrFromString(message)
	answer, _ := windows.MessageBox(0, body, title, flags)
	return answer
}

func main() {
	if len(os.Args) == 1 {
		if dialog("Register this folder for Firefox and Zen? Keep it here after registration.", windows.MB_YESNO) != dialogYes {
			return
		}
		if err := register(false); err != nil {
			dialog(err.Error(), windows.MB_ICONERROR)
			return
		}
		dialog("Registered for this user. Load the extension in Firefox or Zen and start Discord Desktop.", windows.MB_OK)
		return
	}
	switch os.Args[1] {
	case "--register", "--unregister":
		if err := register(os.Args[1] == "--unregister"); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
	default:
		// Firefox supplies the manifest path and the calling extension ID.
		if len(os.Args) >= 3 && os.Args[2] == extID {
			serve(os.Stdin, os.Stdout)
		}
	}
}

type request struct {
	Action   string          `json:"action"`
	Client   string          `json:"client_id"`
	Activity json.RawMessage `json:"activity"`
}

type discord struct {
	pipe     *os.File
	client   string
	sequence uint64
}

func (d *discord) close() {
	if d.pipe != nil {
		d.pipe.Close()
		d.pipe = nil
	}
}

func readBody(r io.Reader) ([]byte, error) {
	var size uint32
	if err := binary.Read(r, binary.LittleEndian, &size); err != nil {
		return nil, err
	}
	if size > maxSize {
		return nil, errors.New("oversized message")
	}
	data := make([]byte, size)
	_, err := io.ReadFull(r, data)
	return data, err
}

func frame(op uint32, data []byte) []byte {
	packet := binary.LittleEndian.AppendUint32(nil, op)
	packet = binary.LittleEndian.AppendUint32(packet, uint32(len(data)))
	return append(packet, data...)
}

func (d *discord) exchange(op uint32, payload object, nonce string) error {
	body, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	if _, err = d.pipe.Write(frame(op, body)); err != nil {
		return err
	}
	for {
		var code uint32
		if err = binary.Read(d.pipe, binary.LittleEndian, &code); err != nil {
			return err
		}
		data, err := readBody(d.pipe)
		if err != nil {
			return err
		}
		if code == 3 {
			if _, err = d.pipe.Write(frame(4, data)); err != nil {
				return err
			}
			continue
		}
		if code != 1 {
			return errors.New("Discord closed the pipe")
		}
		var response struct {
			Evt, Nonce string
			Data       struct{ Message string }
		}
		if err = json.Unmarshal(data, &response); err != nil {
			return err
		}
		if response.Evt == "ERROR" {
			return fmt.Errorf("Discord: %s", response.Data.Message)
		}
		if (op == 0 && response.Evt == "READY") || (op == 1 && response.Nonce == nonce) {
			return nil
		}
	}
}

func (d *discord) connect(id string) error {
	if _, err := strconv.ParseUint(id, 10, 64); err != nil {
		return errors.New("invalid Discord ID")
	}
	if d.pipe != nil && d.client == id {
		if ok, _, _ := peekNamedPipe.Call(d.pipe.Fd(), 0, 0, 0, 0, 0); ok != 0 {
			return nil
		}
	}
	d.close()
	last := errors.New("start Discord Desktop")
	for i := 0; i < 10; i++ {
		path := fmt.Sprintf(`\\.\pipe\discord-ipc-%d`, i)
		name, _ := windows.UTF16PtrFromString(path)
		handle, err := windows.CreateFile(name, windows.GENERIC_READ|windows.GENERIC_WRITE, 0, nil,
			windows.OPEN_EXISTING, windows.SECURITY_SQOS_PRESENT|windows.SECURITY_IDENTIFICATION, 0)
		if err != nil {
			continue
		}
		d.pipe = os.NewFile(uintptr(handle), path)
		if err = d.exchange(0, object{"v": 1, "client_id": id}, ""); err == nil {
			d.client = id
			return nil
		}
		last = err
		d.close()
	}
	return last
}

func (d *discord) handle(req request) error {
	switch req.Action {
	case "ping":
		return d.connect(req.Client)
	case "set_activity":
		if len(req.Activity) == 0 || req.Activity[0] != '{' {
			return errors.New("invalid activity")
		}
	case "clear_activity":
		if d.pipe == nil {
			return nil
		}
		req.Activity = nil
	default:
		return errors.New("unsupported action")
	}
	if err := d.connect(req.Client); err != nil {
		return err
	}
	d.sequence++
	nonce := strconv.FormatUint(d.sequence, 10)
	return d.exchange(1, object{"cmd": "SET_ACTIVITY", "nonce": nonce, "args": object{"pid": os.Getpid(), "activity": req.Activity}}, nonce)
}

func serve(in io.Reader, out io.Writer) {
	var d discord
	defer d.close()
	for {
		data, err := readBody(in)
		if err != nil {
			return
		}
		var req request
		if json.Unmarshal(data, &req) != nil {
			return
		}
		// A stalled pipe must not hang the browser connection indefinitely.
		timer := time.AfterFunc(8*time.Second, func() { os.Exit(1) })
		err = d.handle(req)
		timer.Stop()
		response := object{"ok": err == nil, "connected": d.pipe != nil, "cleared": req.Action == "clear_activity" && err == nil}
		if err != nil {
			d.close()
			response["connected"] = false
			response["error"] = err.Error()
		}
		body, _ := json.Marshal(response)
		if _, err = out.Write(binary.LittleEndian.AppendUint32(nil, uint32(len(body)))); err != nil {
			return
		}
		if _, err = out.Write(body); err != nil {
			return
		}
	}
}
