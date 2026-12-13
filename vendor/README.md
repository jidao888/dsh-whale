# vendor/

这里放**可选**的自带可执行文件。插件不认识任何硬编码路径，只按下面的顺序找：

1. 设置页里填的显式路径（`shortvideo.videoFontPath` 之类）
2. 本目录下的 `ffmpeg` / `ffmpeg.exe`
3. 系统 `PATH` 里的 `ffmpeg`

## 为什么要自带

短视频「做视频」功能需要 ffmpeg 渲染。本机没装、服务器上也不想装系统包时，
把二进制丢进这里就能直接用——代码会自动发现它（`src/render.js` 的 `resolveFfmpeg`）。

## 怎么放

**Windows（本仓开发机就是这条）**

```powershell
# 从 npmmirror 的 ffmpeg-static 镜像取，国内能通
Invoke-WebRequest `
  -Uri 'https://registry.npmmirror.com/-/binary/ffmpeg-static/b6.1.1/ffmpeg-win32-x64' `
  -OutFile 'vendor\ffmpeg.exe'
```

**Linux / macOS**

```bash
# 或者直接 apt install ffmpeg / brew install ffmpeg，让它在 PATH 里也行
curl -L 'https://registry.npmmirror.com/-/binary/ffmpeg-static/b6.1.1/ffmpeg-linux-x64' -o vendor/ffmpeg
chmod +x vendor/ffmpeg
```

## 注意

- 这两个文件已写进 `.gitignore`：体积 79 MB，不该进仓库，也和各平台绑定。
- 没有 ffmpeg 时插件**不会假成功**：「做视频」会返回
  `{ok:false, error:'找不到可用的 ffmpeg：…', hint:'…'}`，并告诉你去哪装。
  `whale_sv` 的 `ffmpeg` 动作可以随时查当前探测结果。
