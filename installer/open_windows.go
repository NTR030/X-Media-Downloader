package main

import (
	"runtime"
	"syscall"
	"time"
	"unsafe"
)

var shell = syscall.NewLazyDLL("shell32.dll").NewProc("ShellExecuteW")
var box = syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW")

func notice(msg string, flags uintptr) uintptr {
	ret, _, _ := box.Call(0, uintptr(unsafe.Pointer(syscall.StringToUTF16Ptr(msg))), uintptr(unsafe.Pointer(syscall.StringToUTF16Ptr("X Media"))), flags)
	return ret
}
func report() {
	notice("无法启动本机安装服务。请在油猴管理面板的「实用工具」中从文件导入压缩包根目录里的 X-Media.user.js。", 0x10)
}
func launch(url string, opened <-chan struct{}) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	ole := syscall.NewLazyDLL("ole32.dll")
	hr, _, _ := ole.NewProc("CoInitializeEx").Call(0, 6)
	if hr <= 1 {
		defer ole.NewProc("CoUninitialize").Call()
	}
	launchWith(url, opened, 20*time.Second, func(url string) uintptr {
		result, _, _ := shell.Call(0, uintptr(unsafe.Pointer(syscall.StringToUTF16Ptr("open"))), uintptr(unsafe.Pointer(syscall.StringToUTF16Ptr(url))), 0, 0, 1)
		return result
	}, notice)
}
func launchWith(url string, opened <-chan struct{}, timeout time.Duration, open func(string) uintptr, notify func(string, uintptr) uintptr) {
	for {
		result := open(url)
		msg := "无法打开默认浏览器。"
		if result > 32 {
			select {
			case <-opened:
				return
			case <-time.After(timeout):
			}
			msg = "尚未检测到安装页打开。若已经打开，请选择取消。"
		}
		if notify(msg+"\n\n选择重试重新打开，或在浏览器中打开以下本机地址：\n"+url+"\n\n也可在油猴管理面板 → 实用工具 → 从文件导入，选择压缩包根目录的 X-Media.user.js。", 0x35) != 4 {
			return
		}
		select {
		case <-opened:
			return
		default:
		}
	}
}
