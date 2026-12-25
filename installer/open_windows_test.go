package main

import (
	"strings"
	"testing"
	"time"
)

func TestWindowsBindings(t *testing.T) {
	if err := shell.Find(); err != nil {
		t.Fatal(err)
	}
	if err := box.Find(); err != nil {
		t.Fatal(err)
	}
}

func TestBrowserRetry(t *testing.T) {
	for _, code := range []uintptr{0, 2, 32, 33} {
		opened := make(chan struct{})
		attempts, dialogs := 0, 0
		url := "http://127.0.0.1:4321/test/"
		launchWith(url, opened, time.Millisecond, func(u string) uintptr {
			if u != url {
				t.Fatal("wrong address")
			}
			attempts++
			if attempts == 1 {
				return code
			}
			close(opened)
			return 42
		}, func(message string, flags uintptr) uintptr {
			dialogs++
			if !strings.Contains(message, url) || flags != 0x35 {
				t.Fatal("missing URL or retry action")
			}
			if (code > 32) != strings.Contains(message, "尚未检测到") {
				t.Fatal("wrong failure reason")
			}
			return 4
		})
		if attempts != 2 || dialogs != 1 {
			t.Fatal("unexpected retry count")
		}
	}
}

func TestCancel(t *testing.T) {
	calls := 0
	launchWith("test", make(chan struct{}), time.Millisecond, func(string) uintptr { calls++; return 2 }, func(string, uintptr) uintptr { return 2 })
	if calls != 1 {
		t.Fatal("cancel started another attempt")
	}
}
