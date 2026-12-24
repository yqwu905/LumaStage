# LumaStage UE5 · Windows 独立迁移工程 alpha.1

**这是 UE5 后端迁移工程源码，不是已经完成 UE5 编译和 DXR 真机验收的 EXE。原版 LumaStage 1.3.0 保持不变。** 当前开发机器是 Linux x64，20 GB 工作区、约 9.7 GiB RAM，无 UE Editor、Windows/MSVC/SDK 或 DXR GPU。因此无法运行 UBT、Cook、UE5 或 Windows GPU，不能称为完全复刻完成。

## 架构与取舍

为避免从头重写使已有功能回退，独立 alpha 保留成熟 Electron/Three.js 界面、Notebook IndexedDB 数据模型、MediaPipe 本地估姿、AI Agent、镜头标定、7 个人物部件及 51 个关节。新增原生 UE5 Win64 渲染进程，采用同用户临时目录文件桥（没有监听端口），前端按当前实际姿态导出静态 GLB 网格、真实道具和背景，再由 CineCamera、Rect/Spot lights、Lumen 或 Path Tracing 渲染照片。前端在 overscan 照片应用原有 Lensfun/PTLens 标定，最终 PNG 走旧项目和 AI 反馈路径。
- 交互布光视图保持 Three.js 即时操控；选择 UE5 模式后点击「UE 预览」请求 UE Lumen 渲染，最后出图/AI 反馈用选中的 UE 模式。尚不是原生 UMG/Slate 单进程，也未完成连续 UE 视口交互/实时流送。
- UE5 后端未安装时，UE 选项禁用，取景明确标注 Three.js。选中 UE 渲染而后端失效则报错，不偷偷替换成 Three 图像。模拟测试进程标识 mock，实际桥不接受 mock 回执。
- UE5 版使用独立 Electron userData 目录；旧版项目可用 .lumanb 导出/导入，两边不共享自动保存数据库。不迁移/删除旧数据，API Key 仍不落盘。

## 文件
- frontend/ 从精确交付的 1.3.0 源码快照复制的独立项目。原档案 SHA256 56ae5e1a9d951b3e7bd66c8e5a7dd3ebd79c81204b9a4ca6c1453dce68b8924d。新模块 src/ue-spec.js、ue-geometry.js、ue-image.js、electron/ue-bridge.cjs。
- Unreal/ UE5.8+ C++ 项目、引擎渲染设置、Runtime GLB 导入、GameMode、CineCamera、灯光、文件作业桥及输出 PNG。Runtime GLB 用 MIT glTFRuntime，固定提交 622006c68134c3aab1d022fa1a00483350d9f52c；完整源码和 LICENSE 已包含。没有打包 Epic 私有引擎。
- scripts/Build-Windows.ps1 Windows 编译、Cook、Stage、Electron 前端构建和组合发布。默认 Development 便于排查，实机通过后再用 Shipping。
- ACCEPTANCE.md 按原功能的完整验收矩阵，未完成的项目明确标注。
- frontend/validation/ue5/ 新测试结果。原版验证记录仍保留，并非 UE5 测试。

## Windows 构建
安装 Epic Games Launcher 的 UE 5.8 或后续兼容版本、Visual Studio 2022 C++ 工具链和 Windows SDK、Node.js 与 npm。建议支持 DXR 的独立显卡和足够磁盘空间。首次编译可能耗时很久。连接这些环境后再由 Dot 迭代修复。

在 Windows PowerShell 中传入实际 UE 安装路径：
    .\scripts\Build-Windows.ps1 -UnrealRoot 'C:\Program Files\Epic Games\UE_5.8' -Configuration Development

验收通过后：
    .\scripts\Build-Windows.ps1 -UnrealRoot 'C:\Program Files\Epic Games\UE_5.8' -Configuration Shipping

脚本输出完整便携目录。LumaStage-UE5.exe 由 Electron 主进程启动 resources/UEBackend/LumaStageUE.exe。用 Development 版检查 UE 日志及 C++ 编译错误。可用 LUMASTAGE_UE_EXE 指向单独编译的完整 UE 游戏目录中的 launcher exe；不自行输入任意命令。可实验 LUMASTAGE_UE_OFFSCREEN=1；默认不启用未验证的 offscreen 模式。仅 UE DXR 实机验证后确定 1920/3000 输出是否需要改用独立渲染目标/Movie Render Queue。

## 已知边界
8 类控光附件映射到面积矩形光或裸灯 Spot，强度从相对值初步映射流明，光色与尺寸可传递，但圆形/八角、蜂巢投影、反光板、环境补光、材质/肤色和光强尚未物理校准。背景“不接收阴影”的 UE 等价功能未实现（投射阴影标记已传递）；51 关节由前端驱动，后端接收烘焙姿态，不是 UE 原生 SkeletalMesh/Control Rig。路径追踪调用官方运行时 API，稳定帧等待并检查模式；实际 SPP 收敛、Lumen runtime mesh 遮挡与反射、精确 viewport 尺寸、资源释放、响应延迟和最终包体必须真机测试。当前不能承诺效果、性能、体积或全功能复刻。

## 官方参考
- https://dev.epicgames.com/documentation/en-us/unreal-engine/path-tracer-in-unreal-engine
- https://dev.epicgames.com/documentation/en-us/unreal-engine/lumen-technical-details-in-unreal-engine
- https://dev.epicgames.com/documentation/en-us/unreal-engine/packaging-your-project
- https://dev.epicgames.com/documentation/en-us/unreal-engine/linux-development-requirements-for-unreal-engine
- https://github.com/rdeioris/glTFRuntime/tree/622006c68134c3aab1d022fa1a00483350d9f52c
