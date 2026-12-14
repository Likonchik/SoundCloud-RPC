package main

import (
	"encoding/binary"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"testing"

	"golang.org/x/sys/windows"
)

// Exercise the packaged executable through both binary interfaces.
func TestBridge(t *testing.T) {
	exe := os.Getenv("BRIDGE_EXE")
	if exe == "" {
		t.Skip("set BRIDGE_EXE to the packaged host")
	}
	name, _ := windows.UTF16PtrFromString(`\\.\pipe\discord-ipc-0`)
	h, err := windows.CreateNamedPipe(name, windows.PIPE_ACCESS_DUPLEX|windows.FILE_FLAG_FIRST_PIPE_INSTANCE, windows.PIPE_TYPE_BYTE, 1, 4096, 4096, 0, nil)
	if err != nil {
		t.Fatal(err)
	}
	pipe := os.NewFile(uintptr(h), "mock")
	defer pipe.Close()
	cmd := exec.Command(exe, host+".json", extID)
	cmd.Stderr = os.Stderr
	stdin, _ := cmd.StdinPipe()
	stdout, _ := cmd.StdoutPipe()
	if err = cmd.Start(); err != nil {
		t.Fatal(err)
	}
	defer cmd.Process.Kill()
	send := func(action string) {
		data, _ := json.Marshal(object{"action": action, "client_id": "1579880361859612772", "activity": object{"details": "Трек"}})
		if _, err := stdin.Write(append(binary.LittleEndian.AppendUint32(nil, uint32(len(data))), data...)); err != nil {
			t.Fatal(err)
		}
	}
	verify := func() {
		data, err := readBody(stdout)
		var resp object
		if err != nil || json.Unmarshal(data, &resp) != nil || resp["ok"] != true || resp["connected"] != true {
			t.Fatalf("%s %v", data, err)
		}
	}
	receive := func(op uint32) object {
		var code uint32
		if err := binary.Read(pipe, binary.LittleEndian, &code); err != nil || op != code {
			t.Fatal(err, code)
		}
		data, err := readBody(pipe)
		var msg object
		if err != nil || json.Unmarshal(data, &msg) != nil {
			t.Fatal(err)
		}
		return msg
	}
	send("ping")
	if err = windows.ConnectNamedPipe(h, nil); err != nil && err != windows.ERROR_PIPE_CONNECTED {
		t.Fatal(err)
	}
	if receive(0)["client_id"] != "1579880361859612772" {
		t.Fatal("bad ID")
	}
	pipe.Write(frame(1, []byte(`{"evt":"READY"}`)))
	verify()
	for _, action := range []string{"set_activity", "clear_activity"} {
		send(action)
		msg := receive(1)
		activity := msg["args"].(object)["activity"]
		if msg["cmd"] != "SET_ACTIVITY" || (action == "set_activity" && activity.(object)["details"] != "Трек") || (action == "clear_activity" && activity != nil) {
			t.Fatal(msg)
		}
		pipe.Write(frame(1, []byte(fmt.Sprintf(`{"nonce":"%s"}`, msg["nonce"]))))
		verify()
	}
	stdin.Close()
	if err = cmd.Wait(); err != nil {
		t.Fatal(err)
	}
}
