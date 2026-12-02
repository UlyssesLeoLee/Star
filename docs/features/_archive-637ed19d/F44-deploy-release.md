# F44 部署与发布（K3s、Vercel、Canvas 服务、稳定版）

> 状态摘要: Vercel 配置、同源 group BFF、Canvas 三服务的摘要固定镜像与清单渲染、稳定构建证据、发布编排与 Multipass 实例守卫已在代码中实现; 但许可元数据冲突使稳定 Canvas 与 Desktop 的发布门失败, 部署入口会直接应用未渲染模板, Vercel 的 Cron、可观测、预览隔离与 Rust 控制面（Phase 2）无实现, 仓内无托管部署、K3s 滚动与两实例验收的运行证据, 稳定版 v1.0.6 按 WBS 仍为 NO-GO。

> 代码基线: 637ed19d; 核对方法: git reads at the pin (paths and grep); 核对日期 2026-11-19.

## 1. 目标与边界

### 1.1 目标

F44 定义 Star 可发布面从源码到目标环境的交付方式及其发布证据。发布面分三类: Web 前端（部署到 Vercel, 经同源 BFF 访问 Star API）、Desktop 安装包（Linux、Windows、macOS）、Star Canvas 三个后端服务镜像（canvas-engine、domain-canvas、canvas-realtime）。Canvas 服务以清单部署到已存在的 K3s context; 测试用 K3s 经 Multipass 承载, 测试实例上限为 2。稳定发行以 Git tag 为唯一版本源（目标 v1.0.6）, 证据包括摘要、SBOM、构建证明与独立消费者校验。Vercel 上的 Rust HTTP 控制面（Phase 2）是有条件的设计候选, 尚未实现。

仓库引用中存在 v1.0.6 轻量标签, 指向 80830732, 该提交是 637ed19d 的祖先（`git merge-base --is-ancestor` 核对）。标签提交内容与远端发布对象不在本功能核对范围内（❓）。WBS 记录稳定版为 NO-GO（docs/implementation-plans/WBS-STAR-STABLE-RELEASE-20261031.md:4）。

优先级口径: P0 为稳定发行门（WBS W0–W7、W9）; P1 为 Phase 1 与可选部署能力; P2 为 Phase 2 条件式或暂未计划的部署轨（SRS §3.3）。

### 1.2 范围内 / 范围外

| 范围 | 内容 | 证据位置 |
|---|---|---|
| 范围内 | Web 呈现面的 Vercel 配置与构建设置 | frontend/vercel.json:1-6; .vercelignore:1-14; frontend/next.config.js:38, :48-57 |
| 范围内 | 同源 BFF 代理与 /api/v1 改写 | frontend/src/app/api/group/[...path]/route.ts; frontend/next.config.js:52-56 |
| 范围内 | 稳定发布工作流与 CI 门 | .github/workflows/release.yml、star-stable-web.yml、star-stable-desktop.yml、publish-star-canvas-services.yml、ci.yml、license-gate.yml; .github/rulesets/main.json、dev.json |
| 范围内 | 发布脚本 | scripts/release/*.py; scripts/ci/dispatch_release_workflows.sh; scripts/ci/release_preflight.py; scripts/ci/validate_sbom.js |
| 范围内 | Canvas 服务镜像与部署资产 | crates/canvas-engine、domain-canvas、canvas-realtime 的 Dockerfile; deploy/star-canvas-services-k3s.yaml; scripts/start-star-backend.ps1; scripts/verify-star-services.sh |
| 范围内 | 测试 K3s 与 Multipass | scripts/automation/multipass_k3s_gitops.ps1; deploy/multipass/README.md; deploy/k3s-local（遗留）; scripts/automation/star_k3s_context.py |
| 范围内 | GitOps 与 Helm 占位 | deploy/gitops/argocd/argocd-applications.yaml; deploy/gitops/kargo/kargo-dev-staging.yaml; deploy/helm/star |
| 范围内 | Desktop 打包与发布门 | crates/star-desktop/src-tauri/tauri.conf.json; star-stable-desktop.yml |
| 范围内（条件式设计） | Phase 2 Rust HTTP 控制面适配器 | docs/adr/vercel/、docs/basic-design/vercel/、docs/detailed-design/vercel/、docs/test-design/vercel/（只记录状态） |
| 范围外 | 产品功能页面与业务数据语义 | 各功能文档 |
| 范围外 | 许可证逐项审查与 NOTICE 内容 | 仅记录门禁与阻塞（WBS W1） |
| 范围外 | 数据库 RLS 与迁移细节 | 数据面功能文档 |

## 2. 用户与场景

| 角色 | 主要场景 | 状态 |
|---|---|---|
| 发布负责人 | 以 tag 派发稳定构建, 审阅 draft Release, 决定公开 | 🟡 发布编排与 draft 创建已定义（release.yml:31-41, :137-152）; 稳定版 NO-GO（WBS:4） |
| Web 维护者 | 把前端部署到 Vercel 的 Preview 与 Production | 🟡 Vercel 配置存在（frontend/vercel.json:1-6）; 平台项目与部署记录 ❓ |
| 平台工程师 | 在已有 K3s context 部署 Canvas 服务并检查 rollout 与健康 | 🟡 scripts/start-star-backend.ps1:82-102; scripts/verify-star-services.sh:46-48 |
| 测试环境操作者 | 通过受控脚本创建 Multipass guest, 实例上限 2 | 🟡 scripts/automation/multipass_k3s_gitops.ps1:174, :354-365, :401-403 |
| 消费者验证者 | 独立校验 tag、source commit、摘要与 attestation | 🟡 scripts/release/verify_attested_release.py:261, :323-334 |
| Desktop 发布者 | 产出三平台安装包与 SBOM | 🟡 star-stable-desktop.yml:85, :224, :351 |

## 3. 需求

| 编号 | 需求 | 优先级 | 状态 | 证据 |
|---|---|---|---|---|
| FR-44-01 | Web 呈现面可独立构建与部署: Vercel 项目以 frontend 为根, 使用 npm ci 与 npm run build（SRS FR-VC-001） | P1 | 🟡 | frontend/vercel.json:3-5; .vercelignore:1 为根目录注释; 平台项目根设置与部署记录在平台侧, ❓ |
| FR-44-02 | 类型门禁阻塞: CI 的 TypeScript 检查阻塞合并; 平台构建不得以忽略类型错误放行（SRS GAP-07; DD §4） | P0 | 🟡 | CI 阻塞: ci.yml:381-384（tsc --noEmit, 无 continue-on-error）; 平台构建忽略: frontend/next.config.js:38（ignoreBuildErrors: true） |
| FR-44-03 | build-time 环境契约: Build 与 Production 须声明 NEXT_PUBLIC_BFF_URL、NEXT_PUBLIC_API_BASE_URL、NEXT_PUBLIC_USE_REAL_API, 缺失即构建失败（SRS FR-VC-005） | P1 | ⬜ | frontend/next.config.js 未引用这三个变量, 无构建期校验; 缺失时回落: frontend/src/components/agent/AgentRunner.tsx:10（localhost:8080）、frontend/src/mocks/real-mode.ts:39、:49（默认关闭真实模式） |
| FR-44-04 | 后端地址仅服务端注入, 客户端包不含后端主机地址（SRS FR-VC-006） | P1 | 🟡 | 服务端: frontend/src/app/api/group/[...path]/route.ts:126（GROUP_API_BASE_URL）、frontend/next.config.js:50（STAR_API_BACKEND_ORIGIN）; 客户端仍读取: useChatStream.ts:5、ChatPanel.tsx:34、ComposerPanel.tsx:9、real-mode.ts:44 |
| FR-44-05 | 同源 BFF 安全约束（SRS FR-VC-007 的 group 实现）: 方法白名单; 非 GET 同源 Origin; cookie 名与 token 长度; 生产 HTTPS 上游; 路径段校验; 请求体 2,000,000 字节上限; no-store; 拒绝重定向; 剥离 hop-by-hop 与 set-cookie | P1 | 🟡 | route.ts:45、:108、:110-115、:117-124、:126-148、:150-166、:66、:179-195、:196-215、:53-65、:209; 无针对该路由的测试（§7） |
| FR-44-06 | 通用同源 /api/* 代理骨架, 覆盖全部后端路径（SRS FR-VC-007 扩展; BD §2.1） | P1 | ⬜ | 路径白名单仅允许 api/v1/worktrees 与 api/v1/projects/{id}/worktrees: route.ts:68-76; /api/v1/* 由 next.config.js:52-56 原样改写, 不经上述检查, 也不做 Bearer 注入（route.ts:177 仅 group 路由做） |
| FR-44-07 | 凭据只在服务端使用, 不进入浏览器 JS、URL 或日志（SRS FR-VC-008） | P1 | ❓ | 服务端读取 cookie 并附加 Bearer: route.ts:117-121、:177; frontend/src 中无 httpOnly 设置（git grep 无匹配）, Set-Cookie 来源未在本仓前端定位 |
| FR-44-08 | 长连接归属: PTY、noVNC、Canvas WSS、ARG WS 留在执行面, 不经 Vercel 函数代理; chat SSE 的 Next 路由未批准（SRS FR-VC-013; BD §2.3; TD T-049） | P1 | 🟡 | 客户端长连接代码: frontend/src/lib/terminal/wsClient.ts:138、components/remote/FileBrowser.tsx:110、lib/arg/ws.ts:144、components/chat/useChatStream.ts:22（EventSource）; 握手与目标主机在 Vercel 形态下未核实, chat SSE 路由未选定（DD §2.3） |
| FR-44-09 | 本地能力在 Vercel 形态下明示不可用, 不以假成功替代（SRS FR-VC-016; TD T-011） | P1 | 🟡 | 未接入文案: frontend/src/lib/notifications/notificationsApi.ts:79; Automation Debug 代理仍指向 127.0.0.1:8080: frontend/src/app/automation-debug/api/scripts/route.ts:10, 已读取的 :1-20 与 :34 中未见生产禁用分支 |
| FR-44-10 | 定时唤醒仅为 best-effort, 不承载调度事实（SRS FR-VC-014） | P1 | ⬜ | frontend/vercel.json:1-6 无 crons 字段; 全仓代码无 crons 配置（git grep 无匹配） |
| FR-44-11 | 授权不依赖出口 IP; 平台形态下 IP 白名单策略标注失效（SRS FR-VC-017） | P1 | ⬜ | pin 中无 ip-list.json（git cat-file 不存在）; Vercel 形态下的失效说明未写入部署资产 |
| FR-44-12 | secret 不进入 NEXT_PUBLIC_*（SRS FR-VC-018） | P1 | ⬜ | frontend/src/mocks/real-mode.ts:45 读取 NEXT_PUBLIC_API_KEY 并写入客户端 api_key 字段, 不满足 |
| FR-44-13 | Preview 与 Production 隔离: Preview 不持有生产凭据、数据、Owner 写权限或 Schedule 触发权; Production 仅经受保护发布（SRS FR-VC-021; BD §3.4） | P1 | ⬜ | vercel.json 无环境配置字段; GitHub environment star-stable-release 仅用于发布构建（star-stable-web.yml:52）, 与 Vercel Preview 无配置关联; 隔离证据 ❓ |
| FR-44-14 | 可观测与成本: Vercel 侧 OTLP 外送与成本告警（SRS FR-VC-020） | P1 | ⬜ | frontend、deploy、.github、scripts 中 git grep 无 OTLP 导出配置匹配 |
| FR-44-15 | Rust 控制面构建根为带 [[bin]] 的 package manifest, 并按函数声明入口（SRS FR-VC-002; GAP-10） | P2 | ⬜ | 根 Cargo.toml 无 [package] 段（虚拟 manifest）; pin 中无 vercel-rust/ 目录与 crates/star-api-rest/src/vercel/ 适配层 |
| FR-44-16 | Rust 产物与 release 构建配置: 沿用 [profile.release] 并新增 strip（SRS FR-VC-004） | P2 | 🟡 | Cargo.toml:318-320（lto = "thin"、codegen-units = 1）; 无 strip 设置; 包体测量 ❓ |
| FR-44-17 | 控制面无状态、Owner 持久化、托管 PG、RLS 事务上下文、迁移与连接预算（SRS FR-VC-003、009-012、015） | P2 | ⬜ | pin 中无 Vercel 侧数据库或迁移配置; Owner 映射未批准（DD §5.2） |
| FR-44-18 | VCD-0: ADR、BD、DD、TD 与 SRS 一致并获批准（SRS §8; BD §8） | P1 | ⬜ | ADR 草案未批准（docs/adr/vercel/ADR-STAR-VERCEL-DEPLOY-001.md:3）; BD 草案（docs/basic-design/vercel/BD-STAR-VERCEL-DEPLOY-001.md:4）; DD、TD 为 Draft（docs/detailed-design/vercel/DD-STAR-VERCEL-DEPLOY-001.md:5; docs/test-design/vercel/TD-STAR-VERCEL-DEPLOY-001.md:5） |
| FR-44-19 | 稳定版版本源: Git tag（vMAJOR.MINOR.PATCH）为唯一版本源, 各产品版本由其派生（WBS W0; WBS:24） | P0 | 🟡 | 解析器: scripts/release/resolve_star_version.py:47、:55-63、:84-89、:166-168; 产品版本仍为 0.1.0: Cargo.toml:210、crates/star-desktop/src-tauri/tauri.conf.json:4、frontend/package.json:3 |
| FR-44-20 | 许可统一为 MIT: Cargo workspace 元数据与 LICENSE 一致, 并覆盖发布目标（WBS W1; WBS:25） | P0 | ⬜ | Cargo.toml:214（license = "Apache-2.0"）; LICENSE:1（MIT License）; 发布门按 MIT 判定: publish-star-canvas-services.yml:127-136、star-stable-desktop.yml:473-508 |
| FR-44-21 | 发布预检: tag 语法、tag 提交位于 main、CI gate (required) 与 License (cargo-deny) 为 success（WBS W9） | P0 | ✅ | .github/workflows/release.yml:64（tag 语法）、:89-98（main 祖先）、:99-118（check-runs）; scripts/ci/release_preflight.py:50 |
| FR-44-22 | 发布编排: 默认 dry_run; 仅 APPROVED 时派发三条构建并以 draft 创建 GitHub Release, 公开发布仍需人工（WBS W9） | P0 | ✅ | release.yml:31、:37-41（dry_run 默认 true）、:123（条件）、:137-141（派发）、:143-152（gh release create --draft --verify-tag）; scripts/ci/dispatch_release_workflows.sh:46-48、:68、:87 |
| FR-44-23 | 保护环境与人工批准: 稳定构建仅在 refs/tags/v* 且 APPROVED 时运行, 并绑定 environment star-stable-release（WBS W9） | P0 | 🟡 | star-stable-web.yml:52、:67-80; publish-star-canvas-services.yml:66、:97、:104; release.yml:123、:126; star-stable-desktop.yml:475、:514、:586、:650; 环境审批人与分支限制在仓库设置中, ❓ |
| FR-44-24 | 稳定 Web 证据包: npm 测试与构建、SPDX 2.3 SBOM、归档与 attestation, 不部署 Vercel（WBS W3、W6） | P0 | 🟡 | star-stable-web.yml:107-113、:115-136、:138-168、:181-190; :29-30 声明不部署; 托管运行 ❓ |
| FR-44-25 | 稳定 Desktop 构建: Rust 1.99.1、Node 24.22.2、tauri build --locked; 产出 Linux deb 与 AppImage、Windows MSI、macOS DMG（WBS W5） | P0 | 🟡 | star-stable-desktop.yml:81、:109、:160、:165、:282、:287、:412、:417; 产物名含 -unsigned（:342、:464）; 托管运行 ❓ |
| FR-44-26 | Desktop 自动更新与代码签名（WBS W5） | P1 | ⬜ | crates/star-desktop/src-tauri/tauri.conf.json:32（createUpdaterArtifacts: false）, 文件内无 plugins.updater 段; crates/star-desktop/README.md:87 标注未完成 |
| FR-44-27 | SBOM 与许可门禁: Rust 与 npm SPDX 生成校验; cargo-deny 许可与 advisories 阻塞（SRS FR-VC-019; WBS W3、W4） | P0 | 🟡 | Desktop SBOM 校验 star-stable-desktop.yml:200、:328、:450; cargo-sbom 0.10.0 :133; license-gate.yml:84（cargo-deny check）、:162（advisories）; 导出步骤非阻塞 :99、:108 |
| FR-44-28 | 门禁工具二进制按上游 SHA256 校验（WBS W4） | P1 | ✅ | license-gate.yml:63（CARGO_DENY_SHA256）、:81; :126（CARGO_AUDIT_SHA256）、:141 |
| FR-44-29 | 第三方 Actions 引用固定到完整 commit SHA（WBS W4） | P1 | ✅ | .github/workflows 中 uses 引用均为 40 位 SHA（例 star-stable-web.yml:62、star-stable-desktop.yml:96、publish-star-canvas-services.yml:53）; 唯一非 SHA 文本为注释（.github/workflows/codeql.yml:70） |
| FR-44-30 | CI 对缺证据失败关闭: CI gate (required) 聚合阻塞 job; main 规则集要求该检查; dev 规则集无必需检查（WBS W4） | P0 | 🟡 | ci.yml:498-526（聚合 needs :502-514; gate.py :526）; ci.yml:469-490（cargo bench 为 advisory, :490 continue-on-error）; .github/rulesets/main.json:25-31; .github/rulesets/dev.json 全文无 required_status_checks |
| FR-44-31 | 前端锁文件唯一, 并以 frozen 方式安装（WBS W6） | P0 | 🟡 | frontend/package-lock.json 与 frontend/pnpm-lock.yaml 并存; frontend/package.json 无 packageManager 字段（:3 起的声明中无）; CI 与稳定构建使用 npm ci（ci.yml:379; star-stable-web.yml:107）; 工作流内无 pnpm 调用 |
| FR-44-32 | Node 运行时统一（WBS W5、W6） | P0 | 🟡 | 稳定构建 Node 24.22.2（star-stable-web.yml:102; star-stable-desktop.yml:109）; CI 前端作业仍为 Node 22（ci.yml:374）; vercel.json 未声明 Node 版本 |
| FR-44-33 | Rust 1.99.1 基线贯通（SRS NFR-VC-08; WBS W2） | P0 | ✅ | rust-toolchain.toml:4; Cargo.toml:212（rust-version）; ci.yml:94 等多处 toolchain 1.99.1; publish-star-canvas-services.yml:57; deploy/k3s-local/Dockerfile:1 |
| FR-44-34 | 独立消费者验证: 按 release 绑定的 tag、source commit 与摘要校验 GitHub attestation（WBS W3） | P0 | 🟡 | scripts/release/verify_attested_release.py:261、:323-334; 调用: star-stable-web.yml:211-213、:246-252; publish-star-canvas-services.yml:538-616; star-stable-desktop.yml:709-717; Buildx SBOM 未独立验证（publish-star-canvas-services.yml:614-615）; 外部 attestation 核验 ❓ |
| FR-44-35 | Canvas 镜像上下文仅含三服务闭包, 拒绝 game 与 legacy 路径与包（WBS W0、W3、W7） | P0 | 🟡 | publish-star-canvas-services.yml:138-381（逐服务装配上下文）、:320-321（star-game 断言）、:375-381（禁词扫描）; scripts/release/star_canvas_context_policy.py（禁词策略）; 最终镜像层 ❓ |
| FR-44-36 | Canvas 基础镜像与 Envoy 镜像按摘要固定（WBS W7） | P0 | ✅ | crates/canvas-engine/Dockerfile:4、:10; crates/domain-canvas/Dockerfile:4、:10; crates/canvas-realtime/Dockerfile:4、:10; deploy/star-canvas-services-k3s.yaml:345 |
| FR-44-37 | 每镜像生成摘要记录、校验 SLSA provenance, 并渲染摘要固定的 K3s 清单（WBS W3、W7） | P0 | 🟡 | 摘要记录 publish-star-canvas-services.yml:437-483; 校验 :538-616; 渲染 :619-626; 渲染器拒绝未解析占位符 scripts/release/render_star_canvas_manifest.py:147-148; 托管运行 ❓ |
| FR-44-38 | 部署清单在未渲染时不得应用（WBS W7） | P0 | 🟡 | 模板头部声明未渲染前不可部署（deploy/star-canvas-services-k3s.yaml:1-3）; 模板占位符: __STAR_RELEASE_TAG_REQUIRED__ 共 6 处, :48、:117、:186 为摘要占位符; scripts/start-star-backend.ps1:82-90 直接 apply, 未见占位符检查 |
| FR-44-39 | 已有 K3s 的部署入口: 校验 kubeconfig、context、namespace 与 ghcr-pull-secret; 应用清单; 等待 canvas-engine、domain-canvas、canvas-realtime、envoy-edge 的 rollout（部署指南 Deploy 节） | P1 | 🟡 | scripts/start-star-backend.ps1:2-4、:24-37、:55、:62-70、:82-90、:98-102; 集群运行证据 ❓ |
| FR-44-40 | 部署后健康检查: 三个 Canvas 后端 /healthz（部署指南 Verify 节） | P1 | 🟡 | scripts/verify-star-services.sh:46-48（三服务与端口映射）、:99（curl）; 端点: crates/canvas-engine/src/lib.rs:89-90、crates/domain-canvas/src/lib.rs:84-85、crates/canvas-realtime/src/lib.rs:95-96; 脚本未纳入 Envoy |
| FR-44-41 | 测试实例上限 2, 计入 Stopped 与 Deleted; inventory 无效或达上限即失败关闭; 不自动 purge（WBS W8） | P0 | ✅ | scripts/automation/multipass_k3s_gitops.ps1:174（MaxTestPhaseInstances = 2）、:297（空对象拒绝）、:346-351（inventory）、:375（计数含 Stopped、Suspended、Deleted）、:395-396（Deleted 拒绝）、:401-403（上限）、:354-365（跨进程独占锁） |
| FR-44-42 | Multipass 驱动与版本钉死: hcs 驱动, 版本不低于 1.17.0; Stage 0 预检（WBS W8） | P1 | ✅ | scripts/automation/multipass_k3s_gitops.ps1:170-171（ExpectedDriver hcs、ExpectedMinVersion 1.17.0）、:207（版本检查） |
| FR-44-43 | 两实例 K3s 运行验收: 就绪、容量、升级与恢复证据（WBS W8） | P0 | ❓ | 脚本与文档存在（deploy/multipass/README.md:3）; pin 内无 inventory 或 K3s ready 的运行输出; WBS 记录验收未运行 |
| FR-44-44 | 测试基础设施不以 Docker Desktop 为前置（WBS W8） | P1 | ✅ | scripts、deploy、.github 中 git grep "docker desktop" 无匹配; deploy/k3s-local/build-and-deploy.sh:11 要求的是 guest 内 Docker |
| FR-44-45 | 既有 K8s/Helm/GitOps 轨与 Vercel 轨并存, 既有资产不被删除或改写（SRS G-5、R-06） | P2 | 🟡 | 资产存在于 deploy/ 下; dev 自动同步指向遗留路径: deploy/gitops/argocd/argocd-applications.yaml:70、:75-77（path deploy/k3s-local, automated, selfHeal true） |
| FR-44-46 | Helm 发布路径（deploy/helm/star） | P2 | ⬜ | deploy/helm/star/Chart.yaml:3 标注为无 workload 占位; templates 仅 secret.yaml（kind Secret, :3）与 NOTES.txt |

## 4. 设计

### 4.1 概念模型

- 发布身份: 稳定 tag 经 scripts/release/resolve_star_version.py 解析为 STAR_RELEASE_TAG、STAR_RELEASE_VERSION、STAR_RELEASE_SOURCE_SHA（:47, :166-168）。构建工作流在构建前比对检出提交与解析出的 SHA（star-stable-web.yml:93-97; publish-star-canvas-services.yml:117-125）。
- 证据链: 制品 → SBOM（SPDX 2.3）→ attestation（actions/attest）→ 独立消费者校验（verify_attested_release.py 或 gh attestation verify）。
- 部署目标: (a) Vercel 项目, 根目录 frontend, 构建命令 npm run build（frontend/vercel.json:5）; (b) 已存在的 K3s context 中的 star-system 命名空间, 清单为 deploy/star-canvas-services-k3s.yaml（:8）; (c) 测试用 Multipass guest, 测试阶段上限 2; (d) GitOps 目标: argocd star-dev 指向 deploy/k3s-local, star-staging 指向 deploy/helm/star（argocd-applications.yaml:70, :111）。
- 门禁: CI gate (required) 聚合（ci.yml:498-526）、License (cargo-deny)（license-gate.yml:56）、保护环境 star-stable-release、APPROVED 输入、tag 语法与 main 祖先（release.yml:64-98）。

### 4.2 数据模型

本功能不新增数据库表（SRS §10; BD §5.2）。下表为工作流与脚本产出的记录:

| 记录 | 生成位置 | 字段 |
|---|---|---|
| 发布身份（解析输出） | scripts/release/resolve_star_version.py:166-168 | STAR_RELEASE_TAG, STAR_RELEASE_VERSION, STAR_RELEASE_SOURCE_SHA |
| 每镜像摘要记录（JSON） | publish-star-canvas-services.yml:469-478 | service, tag, version, source_sha, version_ref, source_ref, image_ref, digest |
| Web 证据包 | star-stable-web.yml:153-168 | star-web-build-evidence-<tag>-<version>-<sha>.tar.gz 与 .sha256; build-info.txt（node、npm、package_lock_sha256）; sbom.spdx.json |
| Desktop 发布身份 | star-stable-desktop.yml:167（Linux 写入）; :686（macOS 校验读取 star-desktop-release-identity.json） | 与各平台制品同一发布身份 |
| Multipass inventory | scripts/automation/multipass_k3s_gitops.ps1:261-341 | list 数组, 每项 name 与 state; 空对象拒绝（:297） |
| K3s 对象（清单） | deploy/star-canvas-services-k3s.yaml | Namespace star-system（:8）; Deployment canvas-engine、domain-canvas、canvas-realtime、envoy-edge; HPA canvas-realtime-hpa（:236）; NetworkPolicy（:256）; ServiceMonitor（:421） |

### 4.3 接口

HTTP 路径与端口:

| 接口 | 定义 | 说明 |
|---|---|---|
| /api/v1/:path* | frontend/next.config.js:52-56 | 改写到 STAR_API_BACKEND_ORIGIN（默认 http://127.0.0.1:8081, :50）; 不经 BFF 检查 |
| /api/group/[...path]（GET、POST、PUT、PATCH、DELETE） | route.ts:221-237 | 仅允许 api/v1/worktrees/… 与 api/v1/projects/{id}/worktrees（:68-76）; 客户端基址 /api/group（group-context.ts:158） |
| /automation-debug/api/scripts | frontend/src/app/automation-debug/api/scripts/route.ts:10-34 | 代理到 FASTAPI_BASE（默认 http://127.0.0.1:8080） |
| canvas-engine | containerPort 8080（manifest:52）; 环境变量 PORT（crates/canvas-engine/src/main.rs:30）; /healthz、/ready（lib.rs:89-90） | |
| domain-canvas | containerPort 8081（manifest:121）; PORT（crates/domain-canvas/src/main.rs:15）; /healthz、/ready（lib.rs:84-85） | |
| canvas-realtime | HTTP containerPort 8082（manifest:190）、WS 8083（:192）; HTTP_PORT（crates/canvas-realtime/src/main.rs:32）、WS_PORT（:36）; /healthz、/ready（lib.rs:95-96） | |
| envoy-edge | Service 类型 LoadBalancer, port 10080 映射 nodePort 30080（manifest:382-389）; envoy 镜像按摘要固定（:345） | |

CLI 与脚本接口:

| 入口 | 参数 | 证据 |
|---|---|---|
| scripts/release/resolve_star_version.py | --tag、--repo、--output; tag 须匹配 vMAJOR.MINOR.PATCH | :47、:55-63、:166-168 |
| scripts/release/verify_attested_release.py | --kind（限定签名工作流）、--repo、--tag、--source-commit、--subject（本地路径或 oci:// 引用）、--expected-digest、--timeout、--gh | :323-334 |
| scripts/release/render_star_canvas_manifest.py | --release-json、--digest-record（可重复）、--template、--output | :166-173 |
| scripts/start-star-backend.ps1 | -Context（默认取 STAR_K3S_CONTEXT）、-Kubeconfig（默认取 KUBECONFIG）、-Namespace（默认 star-system） | :2-4、:24-37 |
| scripts/automation/multipass_k3s_gitops.ps1 | -Stage（默认 0 为预检, all 为创建）、-InstanceName、-Disk | :16-19、:55-59 |
| scripts/ci/dispatch_release_workflows.sh | 参数 tag 与 components（desktop、web、canvas、all）; 每组件执行 gh workflow run --ref tag -f 输入=APPROVED | :46-48、:51、:68、:87 |
| deploy/k3s-local/build-and-deploy.sh | 参数 <multipass-instance> [image-tag]; 参数个数非法时退出 2 | build-and-deploy.sh:24 |

工作流派发输入:

| 工作流 | 输入 | 证据 |
|---|---|---|
| release.yml | tag、components（all、desktop、web、canvas）、release_confirmation（NO、APPROVED）、dry_run（默认 true） | :19-41 |
| star-stable-web.yml | release_gate_confirmation（NO、APPROVED） | :31-39 |
| star-stable-desktop.yml | release_confirmation（NO、APPROVED）; 另由 dev 上的 pull_request 与 push 触发 | :45-71 |
| publish-star-canvas-services.yml | release_gate_confirmation（NO、APPROVED）; 另由 main、dev 推送与 v* 标签推送触发 | :26-37 |

### 4.4 状态机与关键流程

Canvas 镜像发布（publish-star-canvas-services.yml）:

1. 推送到 main、dev 或 v* 标签时仅运行 test 作业: 三个 Canvas crate 的 cargo check 与 cargo test, 均带 --locked（:26-29, :49-62）。
2. 仅当 workflow_dispatch 且 release_gate_confirmation 为 APPROVED 且 ref 为 refs/tags/v* 时, 运行 resolve_release（:64-93）与 build-and-push 矩阵（:95-113）。
3. 每个服务: 校验检出为解析出的发布提交（:117-125）; 许可门要求 Cargo 为 MIT 且 LICENSE 标题一致（:127-136, 当前不满足）; 装配最小 Cargo 上下文并拒绝 game 与 legacy（:138-381）; 登录 GHCR（:387-392）; Buildx v0.38.1（:394-397）; 构建并推送（:408-410）; 校验 sha256 摘要（:426-435）; 写摘要记录（:437-483）; 生成 attestation（:492-497）。
4. render-release-manifest 作业（:509 起）: 对三个摘要独立校验 SLSA provenance（:538-616）; 以摘要渲染清单（:619-626）; 上传清单制品（:636-640）。该工作流无 kubectl 调用（git grep 计数为 0）; 部署不在此流程内。

稳定 Web 证据（star-stable-web.yml）: 派发 → tag 与 APPROVED 门（:67-80）→ 解析并比对 SHA（:82-97）→ npm ci、npm test、npm run build（:107-113）→ SPDX 2.3 SBOM 校验（:115-136）→ 归档（:138-168）→ 上传（:170-179）→ attestation（:181-190）→ 消费者作业下载并校验归档、摘要与 attestation（:211-）。文件头声明不部署 Vercel（:29-30）。

Desktop（star-stable-desktop.yml）: 三平台构建均带 --locked（Linux :160、:165; Windows :282、:287; macOS :412、:417）→ 各平台 SBOM 校验（:200、:328、:450）→ 上传（:211、:339-342、:461-464）→ 仅 APPROVED 且 tag 时执行 release_metadata_gate（:473-476）→ 各平台 attestation 依赖该门（:512、:584、:648）→ 消费者校验（:709-717）。

发布编排（release.yml）: 输入（:19-41）→ preflight: tag 语法（:64）、tag 须为 main 祖先（:89-98）、CI gate (required) 与 License (cargo-deny) 为 success（:99-118; scripts/ci/release_preflight.py:50）→ release 作业（:120; 条件 :123; 环境 :126）→ 派发三条工作流并等待（:137-141; scripts/ci/dispatch_release_workflows.sh:68、:87）→ 以 draft 创建 GitHub Release（:143-152）。

K3s 部署（手工入口）: 参数与环境（scripts/start-star-backend.ps1:2-4、:24-37）→ kubectl 可达性（:39-55）→ namespace 与 ghcr-pull-secret 存在性（:62-70）→ apply 清单（:82-90）→ 等待 canvas-engine、domain-canvas、canvas-realtime、envoy-edge 的 rollout（:98-102）。验证脚本仅访问三个后端的 /healthz（scripts/verify-star-services.sh:46-48）。

Multipass（测试实例）: Stage 0 预检检查 daemon、版本 ≥ 1.17.0（:207）与驱动 hcs（:170）。Stage all 进入 Invoke-CreateVm（:372）: 取得跨进程锁（:380; 锁文件位于 %LOCALAPPDATA%\Star 下, :363-365）→ 读取 inventory（:387）→ 同名实例为 Deleted 时拒绝（:395-396）→ 登记实例达到 2 时拒绝（:401-403）→ launch。

Vercel 请求路径: 浏览器请求同源 /api/group/api/v1/… 时由 route.ts 读取 cookie、附加 Bearer 并转发到 GROUP_API_BASE_URL; 上游不可达返回 502 group_api_unavailable（route.ts:216-217）。请求 /api/v1/… 时由 next.config.js 改写到 STAR_API_BACKEND_ORIGIN, 不经 BFF 处理; 该改写的注释声明 Vercel 上后端不可达时返回 502（next.config.js:46-47）。

### 4.5 权限与安全

| 控制 | 实现 | 证据 | 状态 |
|---|---|---|---|
| 工作流默认只读 | contents: read | star-stable-web.yml:41-42; star-stable-desktop.yml:73-74; release.yml:43-44 | ✅ |
| 构建与证明作业的附加权限 | attestations: write、id-token: write 仅在构建作业中 | star-stable-web.yml:53-56; publish-star-canvas-services.yml:105-109 | ✅ |
| 消费者作业只读 | contents 与 attestations 均为 read | star-stable-web.yml:217-219 | ✅ |
| 发布环境 | environment star-stable-release | star-stable-web.yml:52; release.yml:126; publish-star-canvas-services.yml:104; star-stable-desktop.yml:514、:586、:650 | 🟡（审批人与分支限制在仓库设置, ❓） |
| 人工确认输入 | APPROVED 与 tag 前缀双重门 | star-stable-web.yml:67-80; publish-star-canvas-services.yml:66、:97; star-stable-desktop.yml:475; release.yml:123 | ✅ |
| GHCR 凭据 | 仓库 secret GHCR_TOKEN; 不作为 dispatch 输入 | publish-star-canvas-services.yml:392; 注释 :4-5 | ✅ |
| 集群 Pod 权限 | automountServiceAccountToken: false; 拉取使用 ghcr-pull-secret | deploy/star-canvas-services-k3s.yaml:43、:112、:181、:342、:45 | ✅ |
| 镜像运行用户 | USER 10001:10001 | crates/canvas-engine/Dockerfile:13（其余两个 Dockerfile 同样）| ✅ |
| 测试集群凭据 | kubeconfig 写到仓库外 | scripts/automation/multipass_k3s_gitops.ps1:23 | ✅ |
| BFF 凭据 | cookie 仅服务端读取, Bearer 转发; HttpOnly 设置未在仓内找到 | route.ts:117-121、:177 | 🟡（HttpOnly ❓） |
| 客户端公开 API key | NEXT_PUBLIC_API_KEY 被读取并进入客户端对象 | frontend/src/mocks/real-mode.ts:45 | ⬜（不满足 FR-44-12） |
| 明文 Secret 清单 | 仓内存在 kind Secret 清单且含 stringData; 值未在本文引用 | deploy/k3s-local/secrets/platform-admin-secret.yaml:11、:24-25; kustomization.yaml:24-27 未引用该文件 | ❓（值与用途未核实） |
| 发布默认不执行 | dry_run 默认 true | release.yml:37-41 | ✅ |

### 4.6 依赖关系

- 前端: Next.js ^16.4.6 与 TypeScript 7.0.2（frontend/package.json:39、:66）; npm（frontend/package-lock.json）与 pnpm（frontend/pnpm-lock.yaml）并存。
- CI 与发布: GitHub Actions（全部 SHA 固定）、GitHub CLI（gh attestation verify 与 gh release create）、Docker Buildx v0.38.1（publish-star-canvas-services.yml:397）、cargo-deny 0.20.2（license-gate.yml:61）、cargo-sbom 0.10.0（star-stable-desktop.yml:133）。
- Rust: 工具链 1.99.1（rust-toolchain.toml:4）; Canvas 服务依赖 crates/canvas-engine、domain-canvas、canvas-realtime 的闭包（由 render 与上下文策略决定）。
- K3s 部署: kubectl、已存在的 context、namespace star-system、ghcr-pull-secret、Prometheus Operator 的 ServiceMonitor CRD（deploy/star-canvas-services-k3s.yaml:421; docs/deployment/star-canvas-services-deploy.md Prerequisites 节）。
- Multipass: 版本 ≥ 1.17.0 与 hcs 驱动（multipass_k3s_gitops.ps1:170-171）; Ubuntu 24.04 LTS guest（:17）。
- GitOps: Argo CD（argocd-applications.yaml）与 Kargo（kargo-dev-staging.yaml:24-53 三个 Warehouse 订阅; :67-69 dev Stage）。
- 平台: Vercel（项目与部署记录在仓外）; GHCR（镜像仓库, 仓外）。

### 4.7 页面设计

4.7 页面设计: 本功能无独立页面，入口见 运维控制台 /ops（frontend/src/app/ops/page.tsx:44 的 Vercel 发布行为静态种子; ClusterTab.tsx:16、:38、:238-239 标注为 mock 路径）。

## 5. 当前实现

| 模块 | 路径 | 状态 | 证据 |
|---|---|---|---|
| Vercel 项目配置 | frontend/vercel.json | 🟡 | :1-6（framework nextjs、installCommand npm ci、buildCommand npm run build）; 无 crons、env、headers 字段 |
| Vercel 忽略规则 | .vercelignore | 🟡 | :1 注释声明仅构建 frontend; :2-14 忽略规则 |
| Next 配置 | frontend/next.config.js | 🟡 | :38 ignoreBuildErrors; :48-57 rewrites; :61-84 headers 与 Service Worker |
| 同源 group BFF | frontend/src/app/api/group/[...path]/route.ts | 🟡 | :221-237 导出 GET、POST、PUT、PATCH、DELETE; 约束见 FR-44-05; 无单元测试 |
| 自动化调试代理 | frontend/src/app/automation-debug/api/scripts/route.ts | 🟡 | :10 FASTAPI_BASE 默认 127.0.0.1:8080; 未见生产禁用分支 |
| 稳定 Web 证据 | .github/workflows/star-stable-web.yml | 🟡 | :29-30 不部署; :52 environment; :107-136 npm 测试与 SBOM |
| 稳定 Desktop | .github/workflows/star-stable-desktop.yml | 🟡 | :81、:109、:160、:282、:412（--locked 与 Node）; :473-508 metadata 门; :509-717 证明与消费者校验 |
| Canvas 发布 | .github/workflows/publish-star-canvas-services.yml | 🟡 | :127-136 MIT 门（当前不满足）; :138-381 上下文; :408-497 构建与证明; :509-640 清单渲染 |
| 发布编排 | .github/workflows/release.yml | ✅ | :52-118 预检; :120-152 派发与 draft Release |
| CI | .github/workflows/ci.yml | 🟡 | :357-390 前端作业（typecheck、vitest、next build）; :392 workflow-lint; :469-490 advisory; :498-526 聚合门 |
| 许可与 advisory 门 | .github/workflows/license-gate.yml | ✅ | :63、:84（阻塞）、:126、:162（阻塞）; :99、:108 导出步骤非阻塞 |
| 主分支规则集 | .github/rulesets/main.json | ✅ | :25-31 要求 CI gate (required) 与 License (cargo-deny) |
| 开发分支规则集 | .github/rulesets/dev.json | 🟡 | 全文仅 deletion 与 non_fast_forward 规则 |
| 版本解析 | scripts/release/resolve_star_version.py | ✅ | :47、:55-63、:84-89、:166-168 |
| 证明校验 | scripts/release/verify_attested_release.py | ✅ | :261、:323-334 |
| 清单渲染 | scripts/release/render_star_canvas_manifest.py | ✅ | :128-148（占位符与摘要校验）、:166-173 参数 |
| Canvas 上下文策略 | scripts/release/star_canvas_context_policy.py | ✅ | 文件头部（fail-closed 禁词策略） |
| 发布前置检查 | scripts/ci/release_preflight.py | ✅ | :50 REQUIRED_CHECKS |
| 工作流派发 | scripts/ci/dispatch_release_workflows.sh | ✅ | :46-48 输入映射; :68 gh workflow run; :87 gh run watch |
| SBOM 校验 | scripts/ci/validate_sbom.js | 🟡 | 由 star-stable-desktop.yml:690 调用; 无专门测试 |
| Canvas 清单模板 | deploy/star-canvas-services-k3s.yaml | 🟡 | :1-3 声明未渲染不可部署; 占位符（见 FR-44-38）; :421 ServiceMonitor |
| 本地部署入口 | scripts/start-star-backend.ps1 | 🟡 | :82-90 直接 apply 模板; :98-102 rollout 等待 |
| 健康检查脚本 | scripts/verify-star-services.sh | 🟡 | :46-48 仅三个后端; 无测试 |
| Canvas 镜像定义 | crates/canvas-engine/Dockerfile、domain-canvas/Dockerfile、canvas-realtime/Dockerfile | ✅ | :4、:10 摘要; :13 非 root; :14 MIT 标签 |
| Canvas 服务进程 | crates/canvas-engine/src/main.rs、domain-canvas/src/main.rs、canvas-realtime/src/main.rs | ✅ | :30、:15、:32 与 :36 端口环境变量 |
| Canvas 健康路由 | crates/canvas-engine/src/lib.rs、domain-canvas/src/lib.rs、canvas-realtime/src/lib.rs | ✅ | :89-90、:84-85、:95-96 |
| Multipass 守卫 | scripts/automation/multipass_k3s_gitops.ps1 | ✅ | :170-171、:174、:297、:354-365、:372-403 |
| Multipass 文档 | deploy/multipass/README.md | 🟡 | :3 边界声明; :6 驱动选型写作 1.17.0-rc1 |
| 遗留 K3s 资产 | deploy/k3s-local/ | 🟡 | README.md:3、:20 声明退役; kustomization.yaml:24-27 仍引用 bff-deployment.yaml 与 star-api-rest-deploy.yaml; 本地镜像 bff-deployment.yaml:142、star-api-rest-deploy.yaml:31 |
| 本地上下文生成器 | scripts/automation/star_k3s_context.py | ✅ | :165 禁词; 20 个测试 |
| GitOps 应用 | deploy/gitops/argocd/argocd-applications.yaml | 🟡 | :61-81 star-dev 自动同步至 deploy/k3s-local; :102-119 star-staging 手动同步 |
| 镜像晋级 | deploy/gitops/kargo/kargo-dev-staging.yaml | 🟡 | :24-53 三个 Canvas 镜像 SemVer 订阅; :67-69 dev Stage |
| Helm 占位 | deploy/helm/star | ⬜ | Chart.yaml:3 标注无 workload; templates 仅 secret.yaml（:3）与 NOTES.txt |
| Desktop 配置 | crates/star-desktop/src-tauri/tauri.conf.json | 🟡 | :4 version 0.1.0; :32 createUpdaterArtifacts false |
| Rust 工具链与 profile | rust-toolchain.toml; Cargo.toml | ✅ / 🟡 | rust-toolchain.toml:4 与 Cargo.toml:212 为 1.99.1 ✅; Cargo.toml:318-320 无 strip 🟡 |
| 前端版本与依赖 | frontend/package.json | ✅ | :3 version 0.1.0、:8 build、:12 typecheck、:13 test、:39 next、:66 typescript |
| Vercel Rust 适配层 | vercel-rust/、crates/star-api-rest/src/vercel/ | ⬜ | pin 中无这些路径 |

## 6. 差距与后续

| 差距 | 影响 | 闭合它的下一步 |
|---|---|---|
| 许可元数据冲突: Cargo.toml:214 为 Apache-2.0, LICENSE:1 为 MIT | 稳定 Canvas 与 Desktop 发布门失败（publish-star-canvas-services.yml:127-136; star-stable-desktop.yml:473-508） | 统一 workspace 许可为 MIT 并重跑门禁（WBS W1） |
| 平台构建忽略类型错误: frontend/next.config.js:38 | Vercel 构建可带入类型错误（SRS GAP-07） | 清零既有错误后删除 ignoreBuildErrors, 并让 Vercel 构建执行类型检查 |
| 构建期环境契约缺失: real-mode.ts:39-49; AgentRunner.tsx:10 | 缺变量时线上静默回落默认值（SRS FR-VC-005; R-02） | 在 next.config.js 或构建脚本中对三个变量做必需校验, 缺失即失败 |
| 客户端携带后端地址与 API key: useChatStream.ts:5; real-mode.ts:45 | 违反 FR-VC-006 与 FR-VC-018 | 客户端仅使用同源相对路径; 删除 NEXT_PUBLIC_API_KEY 读取 |
| 同源代理仅覆盖 group 路由: route.ts:68-76; next.config.js:52-56 | /api/v1 原样改写, 不具备 BFF 约束与凭据注入 | 统一到受约束的 /api/* 骨架, 或为 /api/v1 添加同等检查 |
| 环境变量命名与 SRS 不一致: SRS 写 STAR_API_BASE_URL; 代码为 GROUP_API_BASE_URL（route.ts:126）与 STAR_API_BACKEND_ORIGIN（next.config.js:50） | 部署配置命名错误时无告警 | 在 SRS 与 DD 中固定名称并同步代码 |
| 部署入口可应用未渲染模板: start-star-backend.ps1:82-90; 清单 :48、:117、:186 | kubectl 对占位摘要报错, 缺少确定性拒绝 | apply 前检测 __*_REQUIRED__ 与非 sha256 摘要, 或只接受渲染产物 |
| Buildx SBOM 未独立校验: publish-star-canvas-services.yml:614-615 | 镜像内容证据不完整（WBS W3） | 增加 SBOM attestation 的独立校验 |
| 稳定 Web 无 Vercel 部署记录: star-stable-web.yml:29-30 | W6 的部署证据缺失 | 记录 Vercel deployment ID、source commit 与环境变量 revision |
| 双锁文件与无 packageManager: frontend/package-lock.json 与 pnpm-lock.yaml 并存 | 安装器不唯一（WBS W6） | 选定唯一锁文件, 删除另一份, 在 package.json 声明 packageManager |
| Node 版本不一致: ci.yml:374（22）与 star-stable-web.yml:102（24.22.2）; Vercel 无声明 | 构建环境不一致 | 统一为 Node 24.22.2 并在项目设置或 vercel.json 固定 |
| 稳定 Desktop 无更新与签名: tauri.conf.json:32; crates/star-desktop/README.md:87 | 安装包无自动更新与签名（WBS W5） | 配置 updater 公钥与签名密钥管理, 验证安装与回滚 |
| 版本未从 tag 派生: Cargo.toml:210、tauri.conf.json:4、frontend/package.json:3 均为 0.1.0 | 产品版本与 tag 不一致（WBS W0） | 构建时注入 STAR_RELEASE_VERSION 并校验 |
| 遗留 K3s 材料被 GitOps 自动同步: argocd-applications.yaml:70、:75-77; deploy/k3s-local/README.md:3、:20 声明退役 | dev 自动同步可能把退役材料应用到集群（运行状态 ❓） | 退役 star-dev Application 或改指向受支持路径; 停用 :local 镜像引用 |
| 明文 Secret 清单纳入版本库: deploy/k3s-local/secrets/platform-admin-secret.yaml:11、:24-25 | 凭据形态存入 git（值未核实） | 核实是否为占位; 改为 SealedSecret 或外部秘密管理 |
| 桌面并发组可取消同一 tag 的运行: star-stable-desktop.yml:78 cancel-in-progress: true; release.yml:46-49 对同 tag 设为不取消 | 同一 tag 的发布可能被后续运行中断 | 将桌面并发组的取消策略与发布编排对齐 |
| 自动化调试代理在 Vercel 形态下仍暴露: automation-debug/api/scripts/route.ts:10 | 失败呈现为 502, 误读为后端故障（SRS GAP-08; TD T-011） | 生产构建中禁用该路由并标注为本机专用 |
| 运维页的发布行与集群面为种子或 mock: frontend/src/app/ops/page.tsx:44; ClusterTab.tsx:16、:38、:238-239 | 界面可能被误读为真实发布状态（SRS FR-VC-016） | 显示未接入状态, 或接入真实运维服务 |
| dev 规则集无必需检查: .github/rulesets/dev.json | dev 合并不要求 CI gate（main.json:25-31 有） | 在 dev 规则集加入 CI gate (required); 远端保护配置 ❓ |
| 两实例 K3s 验收与 Canvas rollout 无运行证据 | 无法证明本功能的运行能力（WBS W7、W8） | 在目标宿主运行 Stage 0 与 all（经锁）, 保存 inventory 与 kubectl 输出 |
| Helm 空壳与说明不一致: deploy/helm/star/templates/NOTES.txt:1 "Star has been installed!" | 误导性说明 | 移除 NOTES 或移除空 chart |
| Vercel 侧 Preview 隔离、OTLP、Cron、托管 PG、RLS 与 Rust 控制面均未实现（FR-44-06、FR-44-10 至 FR-44-17） | Phase 1 的可观测、调度与数据能力缺失 | 先完成 VCD-0 批准（FR-44-18）, 再按 BD 与 DD 的门禁推进 |

## 7. 验收与测试

### 7.1 现有测试

本功能未执行任何测试或工作流; 下表为 pin 树中测试的存在性与静态计数。

| 测试 | 位置 | 静态用例数 | 覆盖范围 |
|---|---|---|---|
| 版本解析 | scripts/release/tests/test_resolve_star_version.py | 10 | tag 语法、检出状态、输出 |
| 清单渲染 | scripts/release/tests/test_render_star_canvas_manifest.py | 8 | 摘要记录与占位符渲染 |
| Canvas 上下文策略 | scripts/release/tests/test_star_canvas_context_policy.py | 35 | game 与 legacy 过滤规则（逐条用例未核对） |
| 证明校验 | scripts/release/tests/test_verify_attested_release.py | 11 | 签名工作流、摘要、tag 与 source 绑定（逐条用例未核对） |
| 遗留上下文生成器 | scripts/automation/test_star_k3s_context.py | 20 | 遗留 k3s-local 上下文生成 |
| 发布预检与 CI 门 | scripts/ci/tests/test_ci_scripts.py | 32 | gate.py、release_preflight.py（tag 语法、必需检查、失败关闭） |
| Multipass 守卫 | scripts/automation/test_multipass_k3s_gitops.ps1 | 14 处断言 | inventory 解析与拒绝（含空对象与空列表）、上限 |
| Canvas 服务 | crates/canvas-engine/tests（9 与 5）; crates/canvas-realtime/tests/smoke.rs（5）; crates/domain-canvas/tests/smoke.rs（5） | 24 | 服务层; 不涉及部署 |
| 重定向 | frontend/e2e/redirects.spec.ts | 文件存在 | next.config.js 重定向列表 |
| 前端 CI | ci.yml:383-390 | 作业 | typecheck、vitest run、next build |

### 7.2 无测试覆盖的对象

- 同源 group BFF（route.ts）与 /api/v1 改写（next.config.js:52-56）。
- Vercel 项目配置（frontend/vercel.json）与构建失败负向用例（SRS AC-VC-004）。
- 部署脚本 scripts/start-star-backend.ps1、scripts/verify-star-services.sh 与派发脚本 scripts/ci/dispatch_release_workflows.sh。
- 稳定工作流本身的运行结果; ci.yml:392 的 workflow-lint 只做静态检查。
- Desktop 配置（tauri.conf.json）与安装包内容。
- Canvas 清单的应用结果（仅有渲染测试）。

### 7.3 未验证项

- Vercel 项目的构建、部署、回滚与 Preview 隔离（SRS AC-VC-001、AC-VC-013）。
- 同源 BFF 的单元测试与负向用例（SRS AC-VC-003）。
- 稳定 Web、Desktop、Canvas 工作流的托管运行与 attestation 核验（WBS W3、W5、W7）。
- Desktop 安装、升级、回滚与 CSP（WBS W5）。
- Canvas 镜像摘要、SBOM 与最终镜像层内容（WBS W3、W7）。
- K3s rollout、健康与回滚（WBS W7）。
- 两实例 Multipass 与 K3s 验收（WBS W8）。
- 保护环境、分支保护与 required checks 的远端配置（WBS W4、W9）。
- v1.0.6 的远端 release 对象与标签提交内容（❓）。
- Rust 控制面的 VCD-2 可行性（ADR §5; TD §4.4）。

## 8. 来源与裁决

| 源文档或证据 | 吸收内容 | 与代码或其他源的差异 | 裁决 |
|---|---|---|---|
| docs/requirements/SRS-STAR-VERCEL-DEPLOY-001.md（v0.4） | FR-VC-001 至 021、NFR-VC-01 至 08、AC-VC-001 至 013、GAP-01 至 11 作为 Vercel 需求来源 | 第 31 行称全仓 0 个 vercel.json, pin 中存在 frontend/vercel.json; 第 1 节称 Next API route 仅 2 个, pin 中 frontend/src/app 下有 24 个 route.ts（api 下 22 个）; FR-VC-006 命名 STAR_API_BASE_URL, 代码为 GROUP_API_BASE_URL 与 STAR_API_BACKEND_ORIGIN; GAP-07 称 ci.yml:143-148 为 continue-on-error, pin 中该步骤为阻塞（ci.yml:381-384） | 需求编号与 AC 保持 SRS 原编号; 现状以 pin 代码为准; 差异在 §6 记录 |
| docs/basic-design/vercel/BD-STAR-VERCEL-DEPLOY-001.md（v0.3） | 组件边界、BFF 约束、能力归属、VCD 门 | 状态为草案未批准（:4）; BFF 约束中的部分已由 route.ts 实现 | 作为设计意图; 状态取 ⬜ 或 ❓ |
| docs/detailed-design/vercel/DD-STAR-VERCEL-DEPLOY-001.md（v0.3） | 环境矩阵、Cron 路径、Rust 证明门、责任映射 | 草案（:5）; §4 要求 TypeScript 错误不得以 ignoreBuildErrors 放行, 与 next.config.js:38 不一致 | 设计要求保留; 不一致列入 §6 |
| docs/test-design/vercel/TD-STAR-VERCEL-DEPLOY-001.md（v0.4） | T-001 至 T-049 用例与 AC 追踪 | 全部用例为 NOT_RUN（:5）; T-011 要求 Automation Debug 不暴露, 代码未禁用 | 作为测试计划, 不计为通过 |
| docs/adr/vercel/ADR-STAR-VERCEL-DEPLOY-001.md（v0.2） | 可选 Web 与 BFF 托管路径; Rust 条件门 | 草案未批准（:3） | 设计提案 |
| docs/implementation-plans/WBS-STAR-STABLE-RELEASE-20261031.md（修订 v1.59, 2026-11-08） | W0 至 W9 门禁状态; NO-GO（:4）; 完成定义（:31-33）; 已确认的发行决策（:21-29）; 优先级表（:37-48） | 与代码一致: W1（Cargo Apache-2.0）、W5（Node 24.22.2、--locked）、W6（双锁）、W7（清单占位符）、W8（inventory 守卫）。不一致: WBS 称 v1.0.6 远端无 tag（2026-11-01 API 查询）, pin 仓库引用存在 v1.0.6; WBS 称 Canvas 基础镜像为可变 tag, pin 中三个 Dockerfile 已固定摘要（:4、:10）; WBS 称 inventory 将 {} 解析为空, pin 的 ps1:297 与测试 :124 已拒绝 | 门禁状态按 WBS 记录, 标注为时点事实; 代码层面以 pin 为准; 标签存在性以仓库引用为准, 远端对象 ❓ |
| docs/deployment/star-canvas-services-deploy.md | 部署资产清单、前置条件、部署与验证步骤 | 与 scripts/start-star-backend.ps1 的行为一致; 未覆盖占位符检查 | 采用为用户文档; 行为以脚本为准 |
| deploy/k3s-local/README.md | 退役声明与受支持范围 | 文件仍在仓库, 且被 argocd-applications.yaml:70 引用 | 退役声明采用; 配置冲突列入 §6 |
| deploy/multipass/README.md | 宿主选型与守卫说明 | 写作 1.17.0-rc1（:6）, 脚本要求不低于 1.17.0（ps1:171） | 以脚本为准 |
| crates/star-desktop/README.md:86-87 | 未完成项（签名、自动更新） | 与 tauri.conf.json:32 一致 | 采用 |
| 已读取的代码与配置（pin 树） | §3 至 §5 所引行号 | 无 | 作为事实来源 |
| 未作为事实来源的材料 | AGENTS.md（seed 引用为硬约束来源; pin 版本未读取）; docs/reports/ 与 docs/briefs/ 下的 WBS 引用报告（未打开原文）; docs/architecture/2026-08-26-upgrade/adr/0054（Multipass README 引用, 未读取）; docs/ci-cd.md（release.yml 注释引用, 未读取） | 无 | 未采用其陈述作为事实; 相关结论仅引 WBS 的记录并标注时点 |
| v1.0.6 所指提交的内容 | 不在 pin 范围内 | 无 | 仅记录标签存在性与祖先关系; 内容与远端对象 ❓ |
