# 镜头、画幅与畸变

截至 2026-12-23，已核对[尼康全球 Z 卡口目录](https://imaging.nikon.com/imaging/lineup/lens/z-mount/)中 50 款原厂 NIKKOR Z 镜头的产品页。43 款覆盖 FX，7 款为 DX。3 款自带 1.4× 增距镜的产品另列开启档，共可选 53 项。下表逐项链接到官方规格。

其中 **37 款（74%）** 在 [Lensfun 的 Nikon 数据文件](https://github.com/lensfun/lensfun/blob/cc099fe1ccb7a7280eaae70315dd7f11e3cee00b/data/db/mil-nikon.xml)中能按完整型号匹配到 PTLens 径向畸变曲线，共有 131 个标定焦距。数据来自社区公开标定，未在本工程重新拍摄标定板。余下 13 款和附加的 3 个内置增距档均采用理想投影。特别版、初代与二代分别匹配。

[外置 TC-1.4x](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_tc_14x/) 和 [外置 TC-2.0x](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_tc_2x/) 属于配件，需搭配兼容主镜头，未列为独立镜头。第三方镜头、开发公告中的未上市镜头和带外置增距镜的组合可按自定义镜头导入。

## 试拍

1. 选择「拍摄相机」，选 **NIKKOR Z 14-30mm f/4 S**，切到横构图，先设 14 mm。在画面边缘放置有直边的道具，或让背景直线靠近边缘。
2. 保持相机不动，在「镜头畸变」切换「标定」和「关闭」。14 mm 时边缘向内收，30 mm 时边缘向外扩。畸变仅叠加在实际拍摄取景和输出画面上。
3. 保持同一焦距切换 FX 与 DX，观察构图裁切。换成定焦 85 mm 并点击「半身」让相机后移，再和近处的广角半身照对比。透视关系由机位决定，原位变焦主要改变视角。
4. 缩小 f 值来减小景深。自动对焦按模特上身位置估计，脸部特写可切换手动对焦。光圈改变采样的入瞳直径，亮度会补偿。

![实际 WebGL 2 畸变着色器的单项测试，左起为理想网格、14 mm 和 30 mm](optics-grid.png)

上图固定理想网格，仅比较径向畸变。百分比是半径为标定画幅短边一半的 1.70 倍时的径向偏移，不能直接当作镜头厂的电视畸变率或全幅最大偏移。

## 导入与手调

「镜头畸变 → 导入自定义镜头 JSON」读取本地文件。可直接选择同目录的 [50 mm 标定样例](lens-example.json)。样例使用 Lensfun 对应型号的原始单点数据，按 CC BY-SA 3.0 提供。在应用界面选择「标定」启用。另一个例子是用户自行定义的无标定变焦镜头。

```json
{
  "name": "我的 30–60 mm",
  "min": 30,
  "max": 60,
  "a0": 2.8,
  "a1": 4,
  "stop0": 16,
  "stop1": 22,
  "dx": false
}
```

- `name`、`min`、`a0` 为必填字段，焦距和 f 值用数字。定焦只填 `min` 即可。`max` 为最长焦距。`a0/a1` 对应两端最大光圈的 f 值，`stop0/stop1` 对应最小光圈。没给出最小光圈时默认采用 f/22 或更高的已知下限。
- `dx` 表示仅覆盖 DX。`model` 若提供必须是 `"ptlens"`。`cal` 为一至多组 `[焦距毫米,a,b,c]`，最多 256 组。缺少参数、采样范围外、曲线折叠或超出 1.25 倍预留取景区域时，程序会提示并使用理想投影。单组参数只应用于该采样焦距。
- 从 Lensfun 转录时可填 `crop`，对应原标定的 cropfactor，限 3:2 标定画幅。默认按当前镜头原生 FX 或 DX 画幅归一。在「手动」模式中，a、b、c 始终相对当前取景画幅的短边半长，适合直接按目视调节。
- `cal` 采用 PTLens 约定。OpenCV 的 k1、k2、p1、p2 和 Adobe 的参数采用不同坐标约定，不能直接抄入。新导入的镜头会替换当前自定义槽位。另存场景可以保留该镜头。

## 计算方法及适用范围

- 理想直线投影按 `垂直视角 = 2 atan(画幅高 / (2 × 标称焦距))` 计算。FX 采用 36 × 24 mm 标称尺寸。DX 采用 [Z50II 规格](https://imaging.nikon.com/imaging/lineup/mirrorless/z50_2/)的 23.5 × 15.7 mm。竖构图交换宽高。DX 模式直接缩小画幅，焦距读数保持实际标称毫米。不同机身有效区域可能略有差异。
- 厂商公布的最大、最小光圈使用焦段端点值。变光圈镜头两端之间线性估算，未复刻各型号的离散跳档位置。微距镜头取无穷远数据，未模拟近摄工作光圈变化、合焦呼吸、最近对焦、焦外形状、像散、暗角和色散。
- 输入是理想针孔投影，输出近似**未经机内数字修正**的径向几何。实际 JPEG 或 RAW 解码结果还取决于[尼康自动失真控制](https://onlinemanual.nikonimglib.com/z5II/zh-cn-prc/psm_auto_distortion_control_140.html)、软件裁切和校正配置。部分型号会强制启用自动控制。关闭畸变得到理想投影，也未复刻特定机身的修正及裁边。
- [PTLens 公式](https://lensfun.github.io/calibration-tutorial/lens-distortion.html)为 `rd = ru × (a·ru³ + b·ru² + c·ru + d)`，其中 `d = 1 − a − b − c`。ru 是理想成像半径，rd 是畸变后半径。以标定画幅的短边半长为单位，此批次默认 3:2，对应 `12 mm / cropfactor`。FX 镜头装在 DX 上取中心区域，保留原标定的半径尺度。程序逐个输出像素反解 ru，再从预留 1.25 倍视场的理想图取样，避免把校正方向误用为模拟方向。
- 此批 [XML version 2](https://lensfun.github.io/manual/latest/elem_calibration.html) 中 37 款均无单独测得的 real-focal。Lensfun 在这种情况下估计近轴实焦距为 `f × d`。应用直接使用 XML 原系数及标称焦距，中心放大率已包含 d。未再把焦距额外乘 d。焦距位于标定点之间时，对各项 `f × 系数` 做局部三次 Hermite 插值后除以目标焦距，端点用割线斜率，显示为「插值」。此处只模拟径向畸变，不调用 liblensfun 的自动缩放和其他修正。[数据库处理](https://github.com/lensfun/lensfun/blob/master/libs/lensfun/database.cpp) · [坐标归一化](https://github.com/lensfun/lensfun/blob/master/libs/lensfun/mod-coord.cpp) · [插值](https://github.com/lensfun/lensfun/blob/master/libs/lensfun/lens.cpp)
- 规格与标定已全部内置。需要复核数据时，源码目录下用 `python3 scripts/extract-nikon.py --fetch` 重新读取官网，`python3 scripts/extract-lensfun.py --fetch` 按固定提交下载并核对 SHA-256。官网产品变化时脚本会提示人工检查。标定资料由 Lensfun contributors 提供，抽取改编后的 JSON 和 JS 数据继续采用 [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)。完整条款、归属、原数据链接与改动说明在源码的 `public/licenses/Lensfun-*`，应用内位于 `Contents/Resources/app/dist/licenses/`。
- 运行 `node tests/optics.mjs` 检查型号匹配、画幅、光圈、曲线、导入和数值反解。可选检测使用 Playwright 和 Chromium。安装测试依赖后运行 `node tests/optics-webgl.mjs`，或通过环境变量 `CHROMIUM_PATH` 指向 Chromium。此项测试针对全部 131 个标定点在横竖构图下读回 75,718 个像素，以独立的二分法逆解比较，并重新生成上方检验图。

## 仅理想投影的 13 款原厂镜头


- [NIKKOR Z 35mm f/1.2 S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_35mmf12s/)
- [NIKKOR Z 58mm f/0.95 S Noct](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_58mmf095s/)
- [NIKKOR Z 400mm f/2.8 TC VR S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_400mmf28_tc_vr_s/)
- [NIKKOR Z 600mm f/4 TC VR S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_600mmf4_tc_vr_s/)
- [NIKKOR Z 800mm f/6.3 VR S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_800mmf63_vr_s/)
- [NIKKOR Z 70-200mm f/2.8 VR S II](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_70-200mmf28_vr_s2/)
- [NIKKOR Z 120-300mm f/2.8 TC VR S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_120-300mmf28_tc_vr_s/)
- [NIKKOR Z 28mm f/2.8 (SE)](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_28mmf28_se/)
- [NIKKOR Z 40mm f/2 (SE)](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_40mmf2_se/)
- [NIKKOR Z 17-28mm f/2.8](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_17-28mmf28/)
- [NIKKOR Z 24-50mm f/4-6.3](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_24-50mmf4-63/)
- [NIKKOR Z 28-135mm f/4 PZ](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_28-135mmf4/)
- [NIKKOR Z DX MC 35mm f/1.7](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_dx_mc35mmf17/)

## 官方规格及可用标定点

| 型号与产品页 | 画幅 | mm | 最大光圈 f/ | 最小光圈 f/ | 标定焦距 mm |
|---|---|---:|---:|---:|---|
| [NIKKOR Z 20mm f/1.8 S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_20mmf18s/) | FX | 20 | 1.8 | 16 | 20 |
| [NIKKOR Z 24mm f/1.8 S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_24mmf18s/) | FX | 24 | 1.8 | 16 | 24 |
| [NIKKOR Z 35mm f/1.2 S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_35mmf12s/) | FX | 35 | 1.2 | 16 | 无 |
| [NIKKOR Z 35mm f/1.8 S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_35mmf18s/) | FX | 35 | 1.8 | 16 | 35 |
| [NIKKOR Z 50mm f/1.2 S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_50mmf12s/) | FX | 50 | 1.2 | 16 | 50 |
| [NIKKOR Z 50mm f/1.8 S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_50mmf18s/) | FX | 50 | 1.8 | 16 | 50 |
| [NIKKOR Z 58mm f/0.95 S Noct](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_58mmf095s/) | FX | 58 | 0.95 | 16 | 无 |
| [NIKKOR Z 85mm f/1.2 S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_85mmf12s/) | FX | 85 | 1.2 | 16 | 85 |
| [NIKKOR Z 85mm f/1.8 S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_85mmf18s/) | FX | 85 | 1.8 | 16 | 85 |
| [NIKKOR Z 135mm f/1.8 S Plena](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_135mmf18s/) | FX | 135 | 1.8 | 16 | 135 |
| [NIKKOR Z 400mm f/2.8 TC VR S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_400mmf28_tc_vr_s/) | FX | 400 | 2.8 | 22 | 无 |
| [NIKKOR Z 400mm f/2.8 TC VR S · 内置 1.4× 开启 · 560mm f/4](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_400mmf28_tc_vr_s/) | FX | 560 | 4 | 32 | 无 |
| [NIKKOR Z 400mm f/4.5 VR S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_400mmf45_vr_s/) | FX | 400 | 4.5 | 32 | 400 |
| [NIKKOR Z 600mm f/4 TC VR S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_600mmf4_tc_vr_s/) | FX | 600 | 4 | 32 | 无 |
| [NIKKOR Z 600mm f/4 TC VR S · 内置 1.4× 开启 · 840mm f/5.6](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_600mmf4_tc_vr_s/) | FX | 840 | 5.6 | 45 | 无 |
| [NIKKOR Z 600mm f/6.3 VR S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_600mmf63_vr_s/) | FX | 600 | 6.3 | 32 | 600 |
| [NIKKOR Z 800mm f/6.3 VR S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_800mmf63_vr_s/) | FX | 800 | 6.3 | 32 | 无 |
| [NIKKOR Z 14-24mm f/2.8 S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_14-24mmf28s/) | FX | 14–24 | 2.8 | 22 | 14、16.5、19、21.5、24 |
| [NIKKOR Z 14-30mm f/4 S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_14-30mmf4s/) | FX | 14–30 | 4 | 22 | 14、15、16、17、20、24、30 |
| [NIKKOR Z 24-70mm f/2.8 S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_24-70mmf28s/) | FX | 24–70 | 2.8 | 22 | 24、34.5、44、58、70 |
| [NIKKOR Z 24-70mm f/2.8 S II](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_24-70mmf28s2/) | FX | 24–70 | 2.8 | 22 | 24、28、35、50、70 |
| [NIKKOR Z 24-70mm f/4 S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_24-70mmf4s/) | FX | 24–70 | 4 | 22 | 24、28、35、50、70 |
| [NIKKOR Z 24-120mm f/4 S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_24-120mmf4s/) | FX | 24–120 | 4 | 22 | 24、28、35、50、70、85、120 |
| [NIKKOR Z 70-200mm f/2.8 VR S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_70-200mmf28_vr_s/) | FX | 70–200 | 2.8 | 22 | 70、84、104、135、200 |
| [NIKKOR Z 70-200mm f/2.8 VR S II](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_70-200mmf28_vr_s2/) | FX | 70–200 | 2.8 | 22 | 无 |
| [NIKKOR Z 100-400mm f/4.5-5.6 VR S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_100-400mmf45-56_vr_s/) | FX | 100–400 | 4.5–5.6 | 32–40 | 100、135、200、300、400 |
| [NIKKOR Z 120-300mm f/2.8 TC VR S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_120-300mmf28_tc_vr_s/) | FX | 120–300 | 2.8 | 22 | 无 |
| [NIKKOR Z 120-300mm f/2.8 TC VR S · 内置 1.4× 开启 · 168-420mm f/4](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_120-300mmf28_tc_vr_s/) | FX | 168–420 | 4 | 32 | 无 |
| [NIKKOR Z MC 105mm f/2.8 VR S](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_mc105mmf28_vr_s/) | FX | 105 | 2.8 | 32 | 105 |
| [NIKKOR Z 26mm f/2.8](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_26mmf28/) | FX | 26 | 2.8 | 16 | 26 |
| [NIKKOR Z 28mm f/2.8](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_28mmf28/) | FX | 28 | 2.8 | 16 | 28 |
| [NIKKOR Z 28mm f/2.8 (SE)](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_28mmf28_se/) | FX | 28 | 2.8 | 16 | 无 |
| [NIKKOR Z 35mm f/1.4](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_35mmf14/) | FX | 35 | 1.4 | 16 | 35 |
| [NIKKOR Z 40mm f/2](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_40mmf2/) | FX | 40 | 2 | 16 | 40 |
| [NIKKOR Z 40mm f/2 (SE)](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_40mmf2_se/) | FX | 40 | 2 | 16 | 无 |
| [NIKKOR Z 50mm f/1.4](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_50mmf14/) | FX | 50 | 1.4 | 16 | 50 |
| [NIKKOR Z DX 24mm f/1.7](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_dx_24mmf17/) | DX | 24 | 1.7 | 11 | 24 |
| [NIKKOR Z 17-28mm f/2.8](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_17-28mmf28/) | FX | 17–28 | 2.8 | 22 | 无 |
| [NIKKOR Z 24-50mm f/4-6.3](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_24-50mmf4-63/) | FX | 24–50 | 4–6.3 | 22–36 | 无 |
| [NIKKOR Z 24-105mm f/4-7.1](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_24-105mmf4-71/) | FX | 24–105 | 4–7.1 | 22–40 | 24、35、50、70、86、105 |
| [NIKKOR Z 24-200mm f/4-6.3 VR](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_24-200mmf4-63_vr/) | FX | 24–200 | 4–6.3 | 22–36 | 24、38、52、94、140、200 |
| [NIKKOR Z 28-75mm f/2.8](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_28-75mmf28/) | FX | 28–75 | 2.8 | 22 | 28、34、40、49、57、75 |
| [NIKKOR Z 28-135mm f/4 PZ](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_28-135mmf4/) | FX | 28–135 | 4 | 22 | 无 |
| [NIKKOR Z 28-400mm f/4-8 VR](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_28-400mmf4-8_vr/) | FX | 28–400 | 4–8 | 22–45 | 28、33.5、50、66、105、200、310、400 |
| [NIKKOR Z 70-180mm f/2.8](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_70-180mmf28/) | FX | 70–180 | 2.8 | 22 | 70、77、85、105、145、180 |
| [NIKKOR Z 180-600mm f/5.6-6.3 VR](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_180-600mmf56-63_vr/) | FX | 180–600 | 5.6–6.3 | 32–36 | 180、200、300、400、500、600 |
| [NIKKOR Z DX 12-28mm f/3.5-5.6 PZ VR](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_dx_12-28mmf35-56_pz_vr/) | DX | 12–28 | 3.5–5.6 | 16–25 | 12、16、20.5、24、28 |
| [NIKKOR Z DX 16-50mm f/2.8 VR](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_dx16-50mmf28_vr/) | DX | 16–50 | 2.8 | 22 | 16、18、19.5、24、35、42、50 |
| [NIKKOR Z DX 16-50mm f/3.5-6.3 VR](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_dx_16-50mmf35-63_vr/) | DX | 16–50 | 3.5–6.3 | 22–40 | 16、21、24.5、29、35、43、50 |
| [NIKKOR Z DX 18-140mm f/3.5-6.3 VR](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_dx_18-140mmf35-63_vr/) | DX | 18–140 | 3.5–6.3 | 22–40 | 18、24.5、35、50、72、103、140 |
| [NIKKOR Z DX 50-250mm f/4.5-6.3 VR](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_dx_50-250mmf45-63_vr/) | DX | 50–250 | 4.5–6.3 | 22–32 | 50、70、100、135、250 |
| [NIKKOR Z DX MC 35mm f/1.7](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_dx_mc35mmf17/) | DX | 35 | 1.7 | 16 | 无 |
| [NIKKOR Z MC 50mm f/2.8](https://imaging.nikon.com/imaging/lineup/lens/z-mount/z_mc50mmf28/) | FX | 50 | 2.8 | 22 | 50 |
