# Windows 1.1.1 发布验收记录

2026-12-24；Dot 自有 Linux x86_64 云电脑直接开发、构建及测试，未发起独立 Work/Codex 任务。主代理实际模型、推理档位、服务速度设置无法直接读取；没有并行子代理。API 仅使用本机模拟服务，无真实计费 API 请求。

## 实现范围
- 复用 1.1 全部场景、人物、镜头、离线 MediaPipe、AI Agent 逻辑。
- Windows AppUserModelID、窗口 ICO、Ctrl 系列快捷键提示、可选软件渲染启动器、完整便携式资源、Windows 使用/打包脚本。
- 发现冷启动在首帧未完成时调用 AI 的第一次 JPEG 可能全白；1.1.1 等待首张取景渲染后开放 AI 和导出，首采样不读取未初始化历史，使用同步 framebuffer readPixels 读取最终色调映射画面，并在纯色时按原场景重试一次。Linux 软件环境冷启动回归仍返回全白 JPEG；不能宣布完全修复。

## 验收结果
- 静态 Windows 包：官方 Electron 45.8.2 win32-x64 原始 ZIP SHA-256 匹配；成品 ZIP 所有 CRC、72 个运行时文件的 SHA-256、7 个 PE 文件的 x64 machine type、36 个应用文件、全部姿态/WASM 文件 SHA-256 核对通过。Chrome/Electron 许可证完整保留。
- 单元测试：状态序列化和错误输入、8 个柔光灯采样、51 个骨骼关节、7 个姿态、50 个镜头（37 有标定），686800 畸变采样；AI 9 类无效输入拒绝、5 次工具调用、3 次渲染回调；模拟网络的 token 参数、Key 隔离、重定向拒绝、HTTP 错误、取消均通过。
- Windows 交叉包初版的应用资源被解压到带中文和空格的路径，使用同版 Linux Electron、SwiftShader 实际启动，WebGL、AI IPC bridge、Windows 风格快捷键、中文 JSON 路径保存/重开通过，0 JS 错误。实际 Windows .exe 未运行。
- 1.1 原始应用的真实 Electron/模拟 API 文本工作流：3 次 API 请求、5 次工具、3 张预览；实际第二和第三张预览像素 MAD=5.16/255（进一步调整布光后图像改变）。第一张纯白；第二、三张内容正常。参考图工作流实际本地姿势推理，2 次模拟请求，3 次工具，双手 2/2、超过 10 个局部关节；最终参考图预览有内容。见 validation/windows/agent-e2e.log 和 JPG。该回归暴露首帧问题，随后按上述方式尝试修复；两次冷启动回归均仍返回纯白。实际测试的取消阶段因模拟服务在测试等待时间内尚未收到请求而失败，窗口关闭时又出现一个 null DOM 异常；之前 1.1 验收曾通过，当前不把本轮完整 E2E 记为通过。HTTP 503 错误回滚在本轮通过。
- Mac 旧版 1.1 与 Windows 1.1.1 的差异仅为新增平台适配、首帧修复和发行文档；新的源码包可重建两平台，尚未另外发布 Mac 1.1.1 二进制。

## 限制
- Linux 的同版 Electron/软件渲染实测，不等价于 Windows 10/11 的真实显卡驱动、系统 SmartScreen、文件选择和保存对话框的验收。需要实际 Windows 真机试用。
- 无另行购买的发布者证书。运行时来自官方发布；LumaStage 应用包无独立发布者签名。
- AI 模拟接口测试验证工具执行与真实反馈，不证明实际用户配置的 API 模型能准确理解任何参考图。

## 最终 1.1.1 渲染补充
以最终发布包完全一致的 dist、electron 和 package.json 在含中文路径下重新测试：
- 冷启动：实际 loopback JPEG 1,814 B、纯白，仍失败。此限制未隐瞒。
- 重启，同样的软件环境先点击「柔和窗光」布光预设，再启动 AI：实际 loopback JPEG 14,126 B，检查图片能清楚看到人物和布光，真实 IPC 与 mock API 回应成功，0 JS 错误。这个替代操作已验证可行，真实 Windows GPU 情况待上机。
- 最终 ZIP SHA-256：624112f3a2345109c59ebd66cf2d3a35182b5e0f2eceb5445b024ac9ab507676；186,319,567 bytes。见 validation/windows/WINDOWS-1.1.1-VERIFICATION.json。
