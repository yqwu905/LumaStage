# LumaStage UE5 验收表：未经 Windows UE 编译，暂不允许正式宣称全功能复刻

## 本地已验证
| 功能 | 证据 | 状态 |
|---|---|---|
| 原始版本 1.3.0 源快照 | 哈希验证，独立项目，不覆盖旧版本 | PASS |
| Vite 构建 | frontend/validation/ue5/build.log | PASS |
| Notebook 任意项目、场景、图册，搜索/排序/复制/删除/备份 | tests/notebook-store.mjs 41 场景 152 图片、双项目隔离 | PASS 数据层 |
| GLB 导入与持久化、旧数据库迁移、快照、原始字节、场景包 | tests/background-store.mjs | PASS 数据层 |
| 旧 JSON/项目场景选择/原参数 | tests/scene-import.mjs | PASS 数据层 |
| 人物、骨骼、姿态与体型 | 实际 Electron 加载原 7 网格、115848 三角面，GLB 带 8 贴图，姿态和体型改变真实导出字节 | PASS 导出，UE 显示待验 |
| 背景模型变换和材质 | 实际导出 74 meshes / 888 tris / 1 texture | PASS 导出，UE 显示待验 |
| 焦段、FX/DX、纵横幅、径向畸变 | tests/ue-contract.mjs 848 组映射数值、overscan | PASS 合约 |
| 文件桥 | tests/ue-bridge.mjs 本地 mock 进程；模式、取消、拒绝不存在后端、拒绝 mock 冒充 UE | PASS mock，非 UE 运行 |
| AI Agent 既有函数 | 保留原实现，通过 renderPhoto 走所选引擎；没有付费调用 | 代码迁移，UE 反馈待验 |

## 必须在 Windows UE5 + GPU 完成的验收（全未证实）
1. Development 编译成功，所有模块真实载入；空地图能启动 GameMode，打包时 glTFRuntime 材质全被 cook，启动后 DX12/SM6/DXR 检测正确。真实 UE 进程回执报告版本、模式、实际 PNG 尺寸；错误时不得使用模拟或旧图片。
2. 在 UE 验证原有示例 GLB 的颜色木纹、遮挡、阴影、材质；额外使用复杂 PBR/透明材质、不同轴和室外场景。移动背景三轴、旋转三轴、尺度、隐藏、仅取景/仅布光视图、保留默认影棚、阴影接收和投射均测试。检查资产缓存、重复导入、切换、取消和显存回收。
3. 同一模特每个 pose preset、51 关节尤其手指、三围身高、估姿，比较 Three.js 与 UE 对应顶点投影/姿势和材质，不以轮廓接近代替骨架一致性。
4. 同机位不同镜头投影（50 款 + 3 TC，37 标定），手动 JSON/理想投影；固定相机 24/50/85 焦段匹配裁剪、竖横幅、FX/DX、滚转。比较网格、焦点、f/2.8→f/11；畸变关闭/开启不能二次应用。
5. 0–5 灯、全部 8 控光附件、亮度、色温、尺寸、蜂巢/遮光、反光板、方向、位置；真实画面验证光比、软阴影宽度与衰减；尤其不同形状区别、环境光和物理换算。目前 Rect/Spot 映射仅近似。
6. Lumen 和 Path Tracing 同场景独立出图、实际尺寸、采样收敛；白墙反光、彩墙色溢出、镜面反射、离屏遮挡、动态背景和姿态。验证 Path Tracer 确实被调用且未回退，不能仅凭配置或旗标判定准确。1200/1920/3000 长边 PNG 必须满足尺寸，viewport 不可偷偷拉伸。
7. AI 提示词/参考图，完整 Function Calling 回路、实际 UE 预览、失败回滚、取消、一次撤销；用 mock LLM 无费用验证，用户授权的真实 API 测试可选。
8. 原版 Notebook 全操作及 1.3.0 .lumanb 互导：原图与背景原文件、数据隔离、正常关闭、单场景备份、独立恢复；不覆盖原始数据。Unicode 路径、高 DPI、小窗口。
9. 性能：GPU+驱动、启动时间、UE 镜头交互响应、Lumen 首帧/FPS、Path 时间到指定视觉收敛、CPU/GPU RAM、尺寸、GPU 利用率和完整安装包体积；记录 Three.js 对照，不承诺理论加速。
10. 体验：UE 原生渲染进程 + Electron 当前双界面；计划改进自动实时取景、形状/阴影标定、全功能和性能验收，通过后决定是否迁移原生 Slate/UMG 单进程。Shipping/Development 均验收后才能叫完成。

尚未完成的关键点：UE C++/plugin 编译 Cook、硬件渲染、GI 与真实 Path Tracing 收敛、全部功能在 UE 输出内的等价性、纯 UE 单进程界面、高分辨率离屏渲染、Windows 包与真实量化测试。当前是阶段性交付，不是完整 EXE。

## 本轮额外实际回归
frontend/validation/ue5/frontend-regression.log：Linux Electron 45.8.2 + SwiftShader 实际测试，明确使用 Three.js（UE 后端未安装），导入真实 GLB、4 张实际 PNG、背景位移、主光关闭、撤销、含模型场景包、重启解码全部 PASS，0 JS 错误。它仅证明旧交互和取景路径在迁移分支未回退，不证明 Unreal 渲染。regression-unit.log 包含旧 AI mock、HTTP 错误/密钥隔离/取消、镜头 686800 数值测试等通过项。geometry.json 是真实几何导出；bridge.json 是 mock。
