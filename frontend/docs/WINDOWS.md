# Windows x64 版（LumaStage 1.2.0）

## 使用方式

- 支持目标：Windows 10/11 64 位 Intel/AMD，WebGL 2；不支持 32 位系统。此包不是 ARM64 原生版。
- 完整解压 `LumaStage-1.2.0-win-x64.zip`，进入 LumaStage 文件夹并双击 **LumaStage.exe**。不要只复制 EXE，也不要直接在 ZIP 内运行。
- 不需要安装 Node.js、Python、Blender、额外的姿态推理模型或浏览器。启动后进入 [Notebook 项目库](NOTEBOOK.md)，创建项目再创建场景和导入图片。灯光、镜头、姿势、参考图估姿、场景保存与导出可离线使用。
- AI 摄影助手需要用户自行提供兼容视觉输入和工具调用的 API 地址、模型与 API Key。点击执行才向所选 API 发送图片、渲染预览与场景参数。Key 不写入磁盘。
- 应用等待首张取景渲染后再开放 AI 和导出，最终取景图从实际 GPU framebuffer 同步读回，并在首帧纯色时按原场景重试一次。默认使用硬件加速。若取景器无法启动，请先更新显卡驱动；可尝试同目录的 `LumaStage-Software-Rendering.cmd` 诊断软件渲染（较慢，不建议日常使用）。该命令只针对本应用，不修改系统设置。
- 应用包使用官方 Electron 预编译运行时，没有单独的 LumaStage 发布者证书。下载来源需可信，首次运行可能提示未知发布者；不要关闭 Windows 安全功能。

## 自助验证

PowerShell 中执行：
```powershell
Get-FileHash .\LumaStage-1.2.0-win-x64.zip -Algorithm SHA256
```
对照交付摘要，解压后双击应用。建议验证下列操作：断网启动、调节灯光色温、切换 Nikon 85mm 镜头、导入人物图检测姿势、保存 JSON 后重开、导出 PNG。联网时再以自己的 API 试跑 AI 摄影助手。

## 重建

在源码根目录使用 Node.js 22.12+ 或 24、Python 3.9+。
```sh
npm ci
npm run win
```
也可直接用已有 dist 打包，不需要 npm：`python scripts/package-win.py`（Linux/macOS 使用 python3）。

脚本下载并核对 Electron 45.8.2 win32-x64 官方 ZIP 的 SHA-256 （995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3），保留原始运行时资源和 Chromium 许可证；把应用文件放至 resources/app 并移除默认欢迎页；将 electron.exe 重命名为 LumaStage.exe。所有 PE 运行时文件逐字节检查，打包不修改 PE 文件或伪造签名。可配置 --runtime 本地原始 Electron ZIP、--out 输出文件夹；默认输出 release/。

测试范围：Linux 交叉打包、ZIP CRC、PE 架构、原始运行时逐文件哈希、全部应用资源检查、离线模型/WASM 检查；真实 Windows 驱动和原生文件选择器仍需 Windows 真机验收。最终测试记录见随附报告。
