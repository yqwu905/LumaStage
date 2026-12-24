# UE5 自动构建：GitHub Actions 零付费准备版

## 现状
两个 workflow 都已准备为手动触发，未创建或推送远端仓库，未调用 GitHub Actions、未购买任何云计算或存储。已验证本地前端构建、测试、workflow 语法、PowerShell AST 和合包结构测试，不代表 UE5 C++ 已完成编译。原 LumaStage 1.3.0 与既有 UE5 alpha 源码不覆盖。

GitHub 标准 Windows 托管 runner 官方规格为 4 vCPU / 16 GB RAM / 14 GB SSD，且公开镜像的软件列表没有 UE5。UE 程序编译/Cook 本身不一定需要 DXR GPU，但需要安装好的受授权 Windows UE5.8+、MSVC C++ 和 Windows SDK，GPU 仅用于实机验收。不能靠普通 Windows runner 安装引擎并稳定完成编译，也不能假设 Epic 私有仓库/离线安装器已经有访问权。当前验证中 GitHub connector 查询 EpicGames/UnrealEngine 得到 404，其授权未确认；没有现成 LumaStage Repo，Dot 的 gh CLI 未登录。不会抓取非授权镜像，不会上传引擎私有代码。

官方依据：
- https://docs.github.com/en/actions/reference/runners/github-hosted-runners
- https://github.com/actions/runner-images/blob/main/images/windows/Windows2025-Readme.md
- https://dev.epicgames.com/documentation/en-us/unreal-engine/downloading-source-code-in-unreal-engine
- https://dev.epicgames.com/documentation/en-us/unreal-engine/known-limitations-of-containers-in-unreal-engine
- https://dev.epicgames.com/documentation/unreal-engine/wineenabled-containers-quick-start-for-unreal-engine （官方 Wine 快速方案不能 Cook C++ 工程）
- https://docs.github.com/en/actions/concepts/billing-and-usage

## 两个工作流
1. frontend-ci.yml — Ubuntu 托管 runner，仅前端构建与合约/数据层/AI mock/结构测试。不运行 UE。私有仓库托管 runner 消耗账号的包含额度，因此也只手动运行，请先看剩余额度；不自动消费。
2. ue-win64.yml — self-hosted / Windows / X64 / ue5-windows 专用 runner。检查真实引擎、磁盘、MSVC，然后 UBT + Cook + Stage + Archive Win64，Node 构建，下载 SHA256 固定的 Electron45.8.2 Win64，合并与验证 x64 EXE、Cooked Pak/IoStore、前端、模型文件，输出 ZIP 和 JSON 收据。开发/Shipping 可选，默认 Development。任何 UAT 失败/不完整引擎输出都不发布伪造的 Windows 包。CI 成功不代表 GPU 验收完成。

两者的 upload_to_github 输入默认 false，避免超出 Artifact 存储额度；UE ZIP 和日志默认留在 runner 的 %LOCALAPPDATA%/LumaStageCI/artifacts/<run>-<attempt>/（可通过 UE_ARTIFACT_ROOT 环境或 repo variable 自定义），只有明确选择 true 才上传 GitHub，保留 3 天。自托管 Runner 不收 GitHub 运行分钟费，但实际机器自身成本及 GitHub 存储可能仍收费；不启用付费 runner。不建议为了免费额度公开私人代码。

## 发布就绪的 Git 仓库
可以从提供的 Git bundle 直接 clone 并关联自己的私有仓库（不需要再逐个导入文件）。比如在 Windows 或 Linux：
    git clone -b main LumaStage-UE5-CI.bundle LumaStage-UE5
    cd LumaStage-UE5
    gh auth login
    gh repo create LumaStage-UE5 --private --source=. --remote=origin --push

也可以从源码 ZIP 解压至本地，使用 git init/add/commit/push。必须选择私有仓库、用户自己授权 GitHub。若已经有同名仓库，先确认目标与分支，不直接覆盖。上传仅项目源码、MIT glTFRuntime 以及原有模型及许可文件，不含已授权引擎安装文件、API Key、任何私有测试 profile。建议账号设置用量预算阻止额外费用。

## 未来真正 Win64 编译（无需当前购买资源）
在已有的 Windows 电脑/云机上安装 UE 5.8+、Visual Studio 2022 C++ 工作负载（具体验证版本按 UE 版本）、Windows SDK、最新 Actions runner。预留至少 35 GiB 工作空间以及模型/引擎/Shader cache 所需空间。
- 私有仓库 Settings → Actions → Runners → New self-hosted runner → Windows x64，按 GitHub 页面生成的一次性注册指令执行，给 runner 添加 ue5-windows 标签。
- Settings → Secrets and variables → Actions → Variables：UE_ROOT 例如 C:/Program Files/Epic Games/UE_5.8；UE_ARTIFACT_ROOT 可选，指固定输出路径。可以用运行账号的环境变量代替。不放密码、Epic PAT 或许可证源码进仓库。
- Actions → UE5 Win64 native build → Run workflow → Development；upload_to_github 默认关。选择后任务等待 ue5-windows runner；没有机器时不要提交排队并假装构建成功。
- 若以后已有合规的 UE 托管服务，先单独编译 Unreal/（该目录内 .uproject 是工程根，可从源码原样取用）；另用合包脚本整合真实 cooked Win64 zip 与前端。第三方服务订阅及仓库授权当前明确不进行。

## 手工合并真实外部 Win64 后端（无 UE 或 Windows 也能合并）
将合法的编译产物 ZIP 下载至本地；其中包含 LumaStageUE.exe、LumaStageUE/Binaries/Win64/、LumaStageUE/Content/Paks/、Engine/。用官方 Electron Runtime：
    https://github.com/electron/electron/releases/download/v45.8.2/electron-v45.8.2-win32-x64.zip
    SHA256: 995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3

    cd frontend
    npm ci
    npm run build
    cd ..
    python scripts/assemble-windows.py --backend path/to/real-ue.zip --electron path/to/electron.zip --out artifacts/LumaStage-UE5-Windows.zip --origin "authorized CI build URL or ID" --revision "actual commit SHA" --engine-version 5.8.0 --configuration Development

本地 UAT 自动生成的 backend-build.json 可用 --receipt 代替四项外部来源参数。合包不从 URL 获取私有产物，不读取外部令牌，只用已授权提供的文件。包内 BUILD-PROVENANCE.json 和同名 JSON 区分本地 UAT 收据与外部仅提供元数据。不能据 PE/ZIP 结构断言真实 DXR 渲染正确，更不能用测试 PE 当真 EXE。Windows DXR 真机验收以 ACCEPTANCE.md 为准。 

## 公开仓库版本
所有者已确认公开 LumaStage 源码和资源，因此本版本默认在公开仓库 main/master 的 push 后跑标准 GitHub 托管 Linux 的免费前端测试。私有仓库 push 会跳过，手动触发仍需查看额度。UE5 Win64 本身仍手动触发且不使用大型收费 Runner。公开 repo 上不要注册带有敏感数据、私钥或其它服务的持久自托管机器；除非专门准备隔离一次性 Windows Runner 并手动选择 allow_public_isolated_runner，native job 会跳过。原始 .bundle 的历史版本仍是完全手动的零付费准备版。
