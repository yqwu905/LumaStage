# Legacy frontend retained for UE5 edition

UE5 migration uses the root Build-Windows.ps1 or the verified two-stage assembler. Do not use the old Three-only release workflow. The historical UI documentation below remains for feature reference.

# LumaStage · 摄影 Notebook 1.3.0

一个本地运行的三维摄影布光和动作设计工作台。支持 macOS（Apple Silicon/Intel，macOS 13+）及 Windows 10/11 x64，普通模式无需帐号、API Key 或云端推理。新增可选 AI 摄影助手，需要用户自行配置视觉与工具调用 API。


**1.3.0：** 支持从 GLB 导入完整三维环境，人物、灯具、相机、道具和背景在同一 3D 场景中渲染。支持嵌入 PNG/JPEG 贴图、材质、真实遮挡和实时阴影，背景模型可平移/旋转/缩放、复用；Notebook 备份与场景包保留模型原始文件。

**1.2.1：** 项目内「导入场景」可批量选择旧版场景 JSON 或直接从 .lumanb 备份挑选场景；支持拖放、逐项确认、卡片导出以及编辑器中新建导入。不会覆盖原场景。

## 安装
**Windows：**完整解压 ZIP 后双击 LumaStage.exe，无需安装依赖。详情见 [Windows 打包与验证](docs/WINDOWS.md)。

**Mac：**先在「关于本机」确认芯片，下载对应的 mac-arm64 或 mac-x64 ZIP，解压后将 LumaStage.app 拖到「应用程序」。本版为临时签名、尚未公证的交叉构建，未经真实 Mac 验收。若 macOS 阻止打开，请遵照 Apple 官方未知开发者 App 指引并核对来源；不要关闭系统安全功能。详细安装与自助复见 [PACKAGING](docs/PACKAGING.md)。

## 第一次使用
启动先创建项目，再创建 3D 场景、导入背景 GLB 或批量导入图片。场景独立自动保存；图片可作为 AI 参考、关联场景、查看原图。取景渲染可直接写入项目并保存场景快照。支持完整项目备份与恢复。详细见 [Notebook 使用指南](docs/NOTEBOOK.md)。

进入场景后：
1. 左侧选布光预设，场景视图查看灯、人物、相机的位置，右侧取景器显示模拟照片。按 W 移动、E 旋转人物/道具、T 改灯具/相机目标点，亦可直接输入米制坐标。
2. 选灯具：强度、色温、柔光附件、尺寸、蜂巢、朝向和位置；选择「影棚」调整环境光、背景和曝光，取景质量可调整采样次数。
3. 选模特：预设动作或从本地 JPEG/PNG/WebP 提取人物与指节，手动调整 51 个关节；身高、胸/腰/臀围、位置与水平旋转可调。姿态估计不等价于重建原图的身份、服装或深度。
4. 选相机：在 50 款原厂 Nikon Z 镜头和 3 个内置增距档中选择，支持焦距、FX/DX、横竖幅、焦点、光圈和机位。37 款具有公开 Lensfun 径向标定，未标定的镜头明确提示理想投影，支持自定义导入。
5. 保存 JSON 计划、重开计划、导出无辅助线的 PNG。本地估姿照片保留在 Notebook 图片库，不上传，不嵌入场景 JSON。AI 模式点击执行后，所选参考和渲染预览会发送到用户配置的 API。

6. 点击「AI 摄影助手」填写 OpenAI 兼容 API，输入拍摄需求或参考图，模型通过真实工具修改灯具、人物、相机、镜头并按实际取景渲染迭代。可停止并回滚或成功后一次撤销。

## 文档
- [导入三维背景模型](docs/BACKGROUND.md)
- [Notebook 项目、场景、图册与备份](docs/NOTEBOOK.md)
- [AI 摄影助手：配置、操作、工具和限制](docs/AI-AGENT.md)
- [人物与骨骼](docs/AVATAR.md)
- [照片姿势估计](docs/POSE.md)
- [布光与渲染](docs/LIGHTING.md)
- [完整镜头目录、数据来源、畸变](docs/LENSES.md)
- [安装、签名限制和打包复现](docs/PACKAGING.md)

这是一套摄影预演工具，光强为相对量，真实摄影器材亮度、机内畸变校正、皮肤与布料光学、真实人体关节极限、遮挡和碰撞并未精确标定。适合比较布光、构图、姿态与焦段的相对差别。

## 开发
Windows 打包执行 `npm run win`（需要 Python 3）；已有 dist 也可直接用 `python scripts/package-win.py`。
源码包附带 production dist，Python 3 可运行 `python3 scripts/local_preview.py` 在本机浏览器离线预览（AI 联网仅桌面 APP 支持）。Windows 和 macOS 原生应用独立运行均不需要 Python。源代码重建需 Node.js 22.12+，首次安装需要网络：
```sh
npm ci
npm run build
npm run check
node tests/agent.mjs
node tests/avatar.mjs
node tests/optics.mjs
npm run mac
```
各资产许可证见 public/licenses、public/avatar/NOTICE.txt、public/vision/NOTICE.txt。本文档中的照片使用 CC BY 4.0，署名和链接见 POSE.md。
