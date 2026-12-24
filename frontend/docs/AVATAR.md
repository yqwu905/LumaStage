# 人物、骨骼与体型

## 使用

选中模特，先选「微侧人像」或「自然站立」。在动作页选择关节后拖动 X、Y、Z 角度，视图和取景器同步变化。左右都按人物自身方向标注，画面右侧是正对相机时人物的左侧。三根轴指向绑定姿态的本地坐标轴。调整较大时先转上臂和前臂，再调整手腕和手指。小角度多次调整通常更自然。

- 「绑定姿势 · A」可查看零旋转状态。其余模板均为可继续编辑的姿态，保存场景会写入手动调整后的关节角度。
- 「坐姿」只改变姿势。若画面需要椅子，请加拍摄凳并从侧面检查坐面位置。脚、人、手、道具之间没有自动碰撞检测。
- 使用单张照片估计的是姿势。不会复制脸、身材、衣服、发型或道具。姿态识别和遮挡说明见 [POSE.md](POSE.md)。

## 网格渲染测试

![微侧、站立、侧身、坐姿正面与侧面](avatar-poses.png)

![五官与头发的正面和侧面](avatar-face.png)

以上是 Chromium 中加载随附人物资源的测试画面，使用三盏方向光和半球环境光。应用中的灯具、曝光与焦距会影响最终显示。

## 身高和三围

- 场景以米为单位，人物身高用厘米设置。基础模型设置为直立、赤足时脚底至头顶约 168 厘米，鞋底和头发会略微增加外轮廓高度。换动作后，应用在蒙皮网格中计算最低点，再叠加人物的 Y 轴位置。弯膝或坐下时头顶会降低。
- 对绑定网格做水平切片，取躯干截面凸包周长近似软尺围度。基准高度为 122.5、107.5 和 82.5 厘米，胸、腰、臀参考围度约为 89.5、66.6 和 97.2 厘米。初始人像设置为 88、65 和 93 厘米。
- 运行时按身高缩放，在各截面用目标围度与基准值之比做平滑的横向与纵深形变。半径比例限制为基准的 72% 至 132%，以减少极端组合导致的网格折叠。皮肤和运动服都接收形变。肩宽、骨长比例、布料厚度和人体组织的受力没有独立建模。数值用于构图和布光估算，不能作为人体测量或服装制版依据。
- 这是一个成年女性角色。面部有独立眼球、眉毛和睫毛，表情固定。没有物理布料和头发动力学。极端三围、扭转、交叉四肢或屈髋时可能出现局部穿插。可从侧面观察并手调相关关节。

## 几何和动画

项目包含 7 个 Three.js SkinnedMesh，共 115,848 个三角面。每点保留权重最大的四个骨骼并归一化。绑定为 MPFB 的 Mixamo 兼容骨架，合并相邻腰椎后共 51 个可调关节。其中双手各五根手指，每指三节独立骨骼。骨骼相对于父级以 XYZ 欧拉角保存，单位为度。人物朝 +Z，Y 轴向上。

离线资源在 `public/avatar/`。应用直接读取 `rest.json`、`figure.json`、`figure.bin` 和 WebP 纹理。网格二进制按清单顺序存放每件网格的位置、法线、UV、四个无符号字节骨骼索引、四个浮点权重和无符号 32 位三角形索引，均使用小端序。关节索引顺序与 `rest.json` 对象键顺序一致。

## 许可和来源

- [MPFB2 的资产许可](https://github.com/makehumancommunity/mpfb2/blob/30c159e4632ce72a6c0c6ec9650987cf432608cc/LICENSE.md)将基础网格、形态、骨骼、权重等授权为 CC0。许可全文见 [MPFB-ASSETS.md](../licenses/MPFB-ASSETS.md)。本项目使用这些数据，未打包 MPFB 插件程序。
- [MakeHuman 系统资源包](https://static.makehumancommunity.org/assets/assetpacks/)中使用 CC0 的 young_asian_female、female_sportsuit01、shoes05、high-poly、brown_eye、eyebrow004、eyelashes01、ponytail01。来源署名包括 Data Collection AB、Joel Palmius、Jonas Hauquier 及 MakeHuman 社区。
- 人物由脚本混合成年女性目标形态，添加五官和体态调整，按 MHCLO 的三顶点重心绑定及比例偏移贴合配件。细分网格、服装间隙、蒙皮权重与材料为本项目重新处理。

## 开发者复现

常规运行和打包无需下载以下文件。若要从原始数据重新生成网格，在工程根目录使用 Python 3.12 及 NumPy、SciPy、Pillow。

```sh
python3 -m venv .avatar-venv
. .avatar-venv/bin/activate
python -m pip install numpy==2.3.5 scipy==1.17.0 pillow==13.0.0
curl -fL -o /tmp/mpfb.zip https://codeload.github.com/makehumancommunity/mpfb2/zip/30c159e4632ce72a6c0c6ec9650987cf432608cc
curl -fL -o /tmp/system.zip https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip
python scripts/build-avatar.py /tmp/mpfb.zip /tmp/system.zip
node tests/avatar.mjs
```

构建所用系统资源 ZIP 的 SHA-256 为 `b542127a8e25547c7c29c19f2d1d2adb9a664c80396ecd694095dbc8028a0107`。MPFB2 快照的提交为 `30c159e4632ce72a6c0c6ec9650987cf432608cc`。测试程序在 CPU 上检查关节、蒙皮权重、七个姿态的落地、手指运动、身高与三围变化。该程序跳过纹理解码，材质效果需在应用中观察。
