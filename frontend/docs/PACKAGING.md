# macOS 安装、验证与复现

## 选哪个包

在苹果菜单打开「关于本机」。搭载 Apple M 系列芯片的 Mac 选 `LumaStage-mac-arm64.zip`，Intel 处理器选 `LumaStage-mac-x64.zip`。两个包各自独立。内置 Electron 运行时的 Info.plist 指定最低系统为 **macOS 13.0**。工作台使用 WebGL 2。

用访达解压 ZIP，将其中的 **LumaStage.app** 拖到「应用程序」。保留同目录的说明、示例和许可文件供查阅。应用内已包括人物网格和纹理、镜头参数、姿态和手部模型、推理运行时及界面资源。启动时无需安装 Node、Python 或配置 API Key。

**签名状态**　本版采用本地临时签名（ad hoc）。没有 Apple Developer ID 签名或 Apple 公证。发布包来自 Linux 交叉打包，尚未在真实 Mac 上完成启动验收。临时签名的页哈希可用于检查文件完整性，无法确认发布者身份。macOS 可能阻止打开从网络取得的应用。请仅在信任来源并核对文件后参照 [Apple 的未知开发者应用说明](https://support.apple.com/zh-cn/guide/mac-help/mh40616/mac)。若系统报告文件损坏或签名无效，请重新验证下载和解压过程，或从源码在本机重建。无需关闭系统安全功能。

## 在 Mac 上验证

以下命令假设已将应用复制到「应用程序」。在下载目录使用 `shasum -a 256 LumaStage-mac-arm64.zip` 计算摘要，与交付清单相比。Intel 机型替换文件名中的 `arm64` 为 `x64`。

```sh
file /Applications/LumaStage.app/Contents/MacOS/Electron
codesign --display --verbose=4 /Applications/LumaStage.app
codesign --verify --deep --strict --verbose=2 /Applications/LumaStage.app
```

第一条应显示目标 CPU 架构。后两条显示签名及检查结果，临时签名没有开发者证书链。通过本地完整性检查后，仍需单独确认系统的打开权限。建议断网启动，试拍、导入一张人物照片、另存场景、关闭后重新打开该场景并输出 PNG。此流程用于实际验证 Mac 图形驱动、文件选择和保存权限。

## 从源码构建

使用 macOS 或 x86_64 Linux。推荐 Node.js 22.12+ 或 24、npm、Python 3.9+ 和系统的 curl、unzip、tar。Mac 上需要可用的 `/usr/bin/codesign`。首次安装依赖和获取 Electron 运行时需要网络。只运行现成 App 无此要求。

从源码根目录执行以下命令。

```sh
npm ci
node tests/optics.mjs
npm run mac
```

`npm run mac` 先执行 Vite 构建，再调用 `node scripts/package.mjs` 生成两个 ZIP 到 `release/`。仅需一个架构时可执行 `LUMASTAGE_ARCH=arm64 npm run mac` 或 `LUMASTAGE_ARCH=x64 npm run mac`。也可指定 `LUMASTAGE_CACHE` 和 `LUMASTAGE_OUTPUT` 更换缓存和输出目录，默认分别为 `.cache`、`release`。如需指定 Python 解释器，设置环境变量 `PYTHON`。构建输入含根目录 README、docs、licenses、scripts/AppIcon.icns、electron/main.cjs、package.json 及新生成的 dist。不要打包混有其他应用文件的 dist。

可用源码附带的标准库脚本再次检查发布件。

```sh
python3 scripts/verify-mac.py release/LumaStage-mac-arm64.zip --arch arm64
python3 scripts/verify-mac.py release/LumaStage-mac-x64.zip --arch x64
```

## 打包过程

1. 使用 [Electron 45.8.2 原始发行包](https://github.com/electron/electron/releases/tag/v45.8.2) 并核对以下 SHA-256。运行时按 [Electron 预编译打包规范](https://www.electronjs.org/docs/latest/tutorial/application-distribution) 布置，应用入口为 `LumaStage.app/Contents/Resources/app/electron/main.cjs`。保留 `Contents/MacOS/Electron` 二进制名称和 Frameworks 的相对链接。替换名称、图标、Bundle ID 和版本，移除演示程序及对应的旧完整性字段。
2. 在 macOS 上，系统 codesign 从内部二进制、框架和辅助程序向外签名，并运行严格递归检查。在 x86_64 Linux 上，使用 [apple-codesign 0.29.0](https://github.com/indygreg/apple-platform-rs/releases/tag/apple-codesign%2F0.29.0) 递归临时签名，禁用时间戳服务器，不使用任何开发者证书。该工具的 verify 子命令在无 CMS 证书的临时签名上报告解析错误，构建脚本改为直接核对 [Apple CodeDirectory](https://github.com/apple-oss-distributions/xnu/blob/main/osfmk/kern/cs_blobs.h) 的每一页摘要、主程序信息表和资源目录摘要。
3. 保留 Unix 模式和软链接写入 ZIP，读取成品核对 CRC、入口、运行时版本、CPU 类型、执行位、签名结构、资源目录、图标、离线模型及 WASM 哈希。验证成功后才替换输出目录的同名 ZIP。终端打印该次构建的 SHA-256。不同工具版本、文件时间和本地签名可能使重建 ZIP 摘要不同。
4. 需要正式分发时还需开发者身份、针对 Electron 的签名与权限配置、真实 Mac 验收及 [Apple 公证流程](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution)。这些需要另行完成。

| 缓存文件名 | SHA-256 |
|---|---|
| electron-v45.8.2-darwin-arm64.zip | `4b70082b29acbb746d1a0d4f20290ca7f988f2c07a29a2082b2b3b88bac79b1e` |
| electron-v45.8.2-darwin-x64.zip | `5f24b6b10fdc4c40ca1ff4927cc4f7f29a3743f63230a4970d10c282f5b8ab2f` |
| apple-codesign-0.29.0-x86_64-unknown-linux-musl.tar.gz（仅 Linux） | `dbe85cedd8ee4217b64e9a0e4c2aef92ab8bcaaa41f20bde99781ff02e600002` |

如需提前准备运行时，可把原始发行文件按表中名称放入缓存目录。未通过哈希校验的文件会触发构建错误。请对照发行网站核对后再替换。
