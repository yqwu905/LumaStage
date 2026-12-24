# Notebook 1.2.0 发布验收

2026-12-24，Dot 云电脑 Linux x86_64 直接开发；无独立 Work/Codex 任务、无子代理、无真实计费 API 调用。主代理实际模型、推理强度、速度/Ultra 设置无法直接读取。基于原 1.1.1 完整源码 ZIP（原 SHA-256 aa84c7c94d904fb793078e3fe6587cce888c1227e7bb867edecefdb533db1a36）。

## 范围
新增 IndexedDB 项目库、场景独立状态、图片 Blob 和缩略图、备注、混合卡片排序、筛选、备份和恢复、编辑自动保存与关闭前保存等待、渲染写入项目附带场景快照、已有图片作为 AI 参考。Notebook 首页不加载 3D 引擎，打开场景时按需加载。保留原布光、姿态估计、镜头、AI 工具和旧 JSON 场景导入/导出。项目数量/每项目条目数量不设固定上限，实际受本机存储额度限制。

## 验收证据
- npm build 通过；fake-indexeddb 单测创建 41 个场景、152 张图片，193 个互异顺序号；项目隔离、场景副本独立、备份原字节、关联 ID 重映射、损坏文件拒绝、重开持久、级联删除与删除场景保留图片通过。
- 原有灯光采样、51 个关节、姿势模板、50 个镜头（37 有标定）、686800 次光学数值检查、AI 白名单及 mock 网络测试均通过。
- 真实 Electron 45.8.2 / Linux SwiftShader 打开应用，创建两套场景和两张真实图片，编辑备注、关联场景、导出完整 .lumanb 并导入为第二独立项目成功（实际截图 validation/notebook/electron/01-notebook.png）。
- 真实 3D 工作台修改第一场景为 85mm、第二场景保留 50mm，然后使用柔和窗光预设生成 512px 实际 PNG 并保存至项目（197337 B），保存时关联第一场景并保存快照。第一轮测试脚本等待关闭后的 dialog 为 visible 而无法结束，主动中断测试工具后重开同一 Electron profile，验证两个场景、三张图和参数/快照均持久保存；实际渲染见 validation/notebook/electron/actual-project-render.png，图册见 02-project-with-render.png。
- 继续实际 Electron 测试：打开第二场景并重命名后返回项目，从已有图片选用「动作参考」作为第一场景的 AI 参考，AI 对话框显示正确图片，0 JS 错误；正常关闭并重启后第一场景仍为 85mm、第二场景名称更新已保存。validation/notebook/electron/summary.json 最终 PASS。项目取景 PNG 512×341，RGB std 45.42，已检查为可见人物与布光，不是空白。
- Windows 便携 ZIP：官方 Electron v45.8.2 win32-x64 运行时哈希通过；全部 ZIP CRC、72 个运行时文件、7 个 x64 PE、36 个应用文件、模型/WASM 哈希通过。最终包 186338376 B，SHA-256 8a2e2b5217c7cbaf179fadc8dcdd09e40ecbf8fedac45fb5d85a089090d797a5。

## 局限
Linux Electron/软件渲染不是 Windows 真机验收，Windows 的显卡、系统对话框和发布者签名仍需真机试用。软件冷启动白帧是 1.1.1 已知限制；本轮测试先切换布光预设再保存得到了非空真实 PNG。真实第三方视觉模型/API 语义效果未试验；所有图片都保存在本机，只有显式执行 AI 操作才发送当次场景和参考图。
