package main

import (
	"bytes"
	"crypto/rand"
	_ "embed"
	"encoding/hex"
	"net"
	"net/http"
	"os"
	"regexp"
	"sync"

	"time"
)

//go:embed script.js
var script []byte

//go:embed page.html
var page []byte

func main() {
	smoke := len(os.Args) == 2 && os.Args[1] == "--smoke-test"
	version := regexp.MustCompile(`(?m)^// @version[ ]+([0-9.]+)`).FindSubmatch(script)
	if len(version) != 2 {
		os.Exit(2)
	}
	page = bytes.ReplaceAll(page, []byte("{{VERSION}}"), version[1])
	l, e := net.Listen("tcp4", "127.0.0.1:0")
	if e != nil {
		if !smoke {
			report()
		}
		return
	}
	defer l.Close()
	b := make([]byte, 16)
	if _, e = rand.Read(b); e != nil {
		if !smoke {
			report()
		}
		return
	}
	root := "/" + hex.EncodeToString(b) + "/"
	addr := l.Addr().String()
	url := "http://" + addr + root
	opened := make(chan struct{})
	var once sync.Once
	srv := &http.Server{ReadHeaderTimeout: 4 * time.Second, IdleTimeout: 5 * time.Second, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != addr || (r.Method != "GET" && r.Method != "HEAD") {
			http.Error(w, "Denied", 403)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("X-Frame-Options", "DENY")
		switch r.URL.Path {
		case root:
			if r.Method == "GET" {
				once.Do(func() { close(opened) })
			}
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			w.Write(page)
		case root + "X-Media.user.js":
			w.Header().Set("Content-Type", "application/javascript; charset=utf-8")
			w.Write(script)
		default:
			http.NotFound(w, r)
		}
	})}
	time.AfterFunc(10*time.Minute, func() { srv.Close() })
	if smoke {
		// The test harness starts the executable in an empty temporary directory.
		f, err := os.OpenFile("test-url.txt", os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
		if err != nil {
			os.Exit(3)
		}
		_, err = f.WriteString(url)
		if f.Close() != nil || err != nil {
			os.Exit(4)
		}
		time.AfterFunc(60*time.Second, func() { srv.Close() })
	} else {
		go launch(url, opened)
	}
	if err := srv.Serve(l); err != http.ErrServerClosed {
		if !smoke {
			report()
		}
	}
}
