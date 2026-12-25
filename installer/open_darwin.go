package main

import "os/exec"

func report() {
	exec.Command("/usr/bin/osascript", "-e", `display alert "X Media" message "安装页未能打开，请从油猴管理面板的实用工具中导入压缩包根目录里的 X-Media.user.js。"`).Run()
}
func launch(url string, opened <-chan struct{}) {
	if exec.Command("/usr/bin/open", url).Run() != nil {
		report()
	}
}
