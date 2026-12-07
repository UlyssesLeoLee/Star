# @cypher schema=1 source_sha256=761ec475f37ea40b6d16b9e19e1a2178020c5cd225feff30ca3b199c455fb75f
# MERGE (self:File {path:"scripts/automation/vercel_google_oauth_prod_20261207.py"})
# MERGE (main:Symbol {id:"scripts/automation/vercel_google_oauth_prod_20261207.py::main",kind:"function"})
# MERGE (replace:Symbol {id:"scripts/automation/vercel_google_oauth_prod_20261207.py::replace_once",kind:"function"})
# MERGE (insert:Symbol {id:"scripts/automation/vercel_google_oauth_prod_20261207.py::insert_before_heading",kind:"function"})
# MERGE (history:Symbol {id:"scripts/automation/vercel_google_oauth_prod_20261207.py::append_history",kind:"function"})
# MERGE (between:Symbol {id:"scripts/automation/vercel_google_oauth_prod_20261207.py::replace_between",kind:"function"})
# MERGE (dedupe:Symbol {id:"scripts/automation/vercel_google_oauth_prod_20261207.py::keep_first_exact_line",kind:"function"})
# MERGE (read:Symbol {id:"scripts/automation/vercel_google_oauth_prod_20261207.py::read_text",kind:"function"})
# MERGE (encode:Symbol {id:"scripts/automation/vercel_google_oauth_prod_20261207.py::encode_like",kind:"function"})
# MERGE (self)-[:DEFINES]->(main)
# MERGE (self)-[:DEFINES]->(replace)
# MERGE (self)-[:DEFINES]->(insert)
# MERGE (self)-[:DEFINES]->(history)
# MERGE (self)-[:DEFINES]->(between)
# MERGE (self)-[:DEFINES]->(dedupe)
# MERGE (self)-[:DEFINES]->(read)
# MERGE (self)-[:DEFINES]->(encode)
# MERGE (main)-[:CALLS]->(read)
# MERGE (main)-[:CALLS]->(replace)
# MERGE (main)-[:CALLS]->(insert)
# MERGE (main)-[:CALLS]->(history)
# MERGE (main)-[:CALLS]->(between)
# MERGE (main)-[:CALLS]->(dedupe)
# MERGE (main)-[:CALLS]->(encode)
# @endcypher
"""One-shot migration for the pre-OAuth Vercel document baseline.

This script only applies to the registered v0.5/v0.4 baseline and refuses to
write after those documents advance. It is a historical migration helper, not
a validator or updater for the current document set.
"""
from __future__ import annotations

from pathlib import Path
import re
import sys


ROOT = Path(__file__).resolve().parents[2]

EXPECTED_BASELINE_HEADERS = {
    "docs/requirements/SRS-STAR-VERCEL-DEPLOY-001.md": "STAR Vercel 部署需求说明 v0.5",
    "docs/basic-design/vercel/BD-STAR-VERCEL-DEPLOY-001.md": "STAR Vercel 部署基本设计 v0.4",
    "docs/detailed-design/vercel/DD-STAR-VERCEL-DEPLOY-001.md": "STAR Vercel 部署详细设计 v0.4",
    "docs/test-design/vercel/TD-STAR-VERCEL-DEPLOY-001.md": "STAR Vercel 部署测试设计 v0.5",
}


def replace_once(text: str, old: str, new: str, label: str) -> str:
    newline = "\r\n" if "\r\n" in text else "\n"
    old = old.replace("\r\n", "\n").replace("\n", newline)
    new = new.replace("\r\n", "\n").replace("\n", newline)
    if new in text:
        return text
    if old in text:
        return text.replace(old, new, 1)
    raise RuntimeError(f"expected text not found in {label}")


def keep_first_exact_line(text: str, line_value: str) -> str:
    output: list[str] = []
    seen = False
    for line in text.splitlines(keepends=True):
        if line.rstrip("\r\n") == line_value:
            if seen:
                continue
            seen = True
        output.append(line)
    return "".join(output)


def insert_before_heading(text: str, heading_prefix: str, addition: str, label: str) -> str:
    marker = addition.splitlines()[0]
    if marker in text:
        return text
    lines = text.splitlines(keepends=True)
    for index, line in enumerate(lines):
        if line.startswith(heading_prefix):
            newline = "\r\n" if "\r\n" in text else "\n"
            lines.insert(index, addition.replace("\n", newline) + newline + newline)
            return "".join(lines)
    raise RuntimeError(f"heading {heading_prefix!r} not found in {label}")


def append_history(text: str, row: str, label: str) -> str:
    if row in text:
        return text
    newline = "\r\n" if "\r\n" in text else "\n"
    return text.rstrip("\r\n") + newline + row + newline


def replace_between(text: str, start: str, end: str, new: str, label: str) -> str:
    if 'destination: authBackendOrigin + "/api/v1/auth/:path*"' in text:
        return text
    start_at = text.find(start)
    end_at = text.find(end, start_at + len(start)) if start_at >= 0 else -1
    if start_at < 0 or end_at < 0:
        raise RuntimeError(f"expected block boundaries not found in {label}")
    newline = "\r\n" if "\r\n" in text else "\n"
    return text[:start_at] + new.replace("\n", newline) + newline + newline + text[end_at:]


def read_text(path: Path) -> str:
    return path.read_bytes().decode("utf-8")


def encode_like(path: Path, text: str) -> bytes:
    original = path.read_bytes() if path.exists() else b""
    if b"\r\r\n" in original:
        newline = "\n"
    elif b"\r\n" in original:
        newline = "\r\n"
    else:
        newline = "\n"
    text = text.replace("\r\r\n", "\n").replace("\r\n", "\n").replace("\r", "\n")
    return text.replace("\n", newline).encode("utf-8")


def main() -> int:
    for relative_path, expected_header in EXPECTED_BASELINE_HEADERS.items():
        baseline_path = ROOT / relative_path
        if not baseline_path.is_file() or expected_header not in read_text(baseline_path):
            print(
                "Refusing to write: the registered pre-OAuth document baseline "
                f"has advanced or changed at {relative_path}; no files changed.",
                file=sys.stderr,
            )
            return 2

    updates: dict[Path, str] = {}

    srs_path = ROOT / "docs/requirements/SRS-STAR-VERCEL-DEPLOY-001.md"
    srs = read_text(srs_path)
    srs = replace_once(srs, "STAR Vercel 部署需求说明 v0.5", "STAR Vercel 部署需求说明 v0.6", str(srs_path))
    srs = replace_once(
        srs,
        "状态: Requirements Baseline（Draft；生产 OAuth 增量已定义并进入隔离实现；生产部署、Google Console 配置和线上验收仍 NOT_RUN）",
        "状态: Requirements Baseline（Draft；生产 OAuth 候选源码在隔离 lane 编写；生产部署、Google Console 配置和线上验收仍 NOT_RUN）",
        str(srs_path),
    )
    srs = replace_once(
        srs,
        "阶段标注: `P1` = Phase 1 交付; `P2` = Phase 2 交付。状态统一 `⬜ 待实施`（本 SRS 0 实现）。",
        "阶段标注: `P1` = Phase 1 交付; `P2` = Phase 2 交付。Production OAuth 候选源码仅存在于隔离 lane；所有 hosted/deployment acceptance 仍为 NOT_RUN。",
        str(srs_path),
    )
    srs = replace_once(
        srs,
        "目标阶段: 需求定义 → 基本设计 (Phase 1 前端; Phase 2 Rust HTTP adapter 为可行性门后的候选)",
        "目标阶段: 生产 Google OAuth 增量；仅在 VCD-2、Owner/DB/RLS 与环境隔离门通过后启用 Rust auth adapter",
        str(srs_path),
    )
    old_downstream = (
        "下游: " + "\u0060BD-STAR-VERCEL-DEPLOY-001.md\u0060 v0.4、"
        + "\u0060DD-STAR-VERCEL-DEPLOY-001.md\u0060 v0.4、"
        + "\u0060TD-STAR-VERCEL-DEPLOY-001.md\u0060 v0.5；部署门仍由总 WBS 跟踪"
    )
    new_downstream = (
        "下游: " + "\u0060BD-STAR-VERCEL-DEPLOY-001.md\u0060 v0.5、"
        + "\u0060DD-STAR-VERCEL-DEPLOY-001.md\u0060 v0.5、"
        + "\u0060TD-STAR-VERCEL-DEPLOY-001.md\u0060 v0.6；部署门仍由总 WBS 跟踪"
    )
    srs = replace_once(srs, old_downstream, new_downstream, str(srs_path))
    srs = replace_once(srs, "日期: 2026-10-24", "日期: 2026-12-07", str(srs_path))
    srs = replace_once(srs, "FR-VC-001..FR-VC-021", "FR-VC-001..FR-VC-022", str(srs_path))
    srs = replace_once(srs, "AC-VC-001..AC-VC-013", "AC-VC-001..AC-VC-014", str(srs_path))
    srs = replace_once(srs, "GAP-01..11", "GAP-01..12", str(srs_path))
    srs = replace_once(srs, "FR 列表（FR-VC-001..021）", "FR 列表（FR-VC-001..022）", str(srs_path))
    srs = replace_once(srs, "AC-VC-001..013", "AC-VC-001..014", str(srs_path))
    srs = replace_once(srs, "GAP-01..11", "GAP-01..12", str(srs_path))
    srs = insert_before_heading(
        srs,
        "## §1 ",
        """### §0.1 生产 Google OAuth 增量目标（2026-12-07）

- 目标生产站点：https://star-ca.vercel.app/。Google Identity Services 使用现有浏览器 popup/credential 流程；浏览器只向同源 /api/v1/auth/* 发送 Google ID token。
- 服务端复用 crates/star-api-rest/src/auth/google.rs 与 PgGoogleTenantAuthRepository；Rust Owner 校验 Google ID token、创建/解析个人租户成员关系并签发 Star JWT。不得在 Next.js/TypeScript 复制身份或授权逻辑。
- Vercel 前端 Production 使用 NEXT_PUBLIC_GOOGLE_CLIENT_ID；Rust auth Project 使用同一值的服务端 GOOGLE_CLIENT_ID。GIS ID-token 流程不需要在浏览器或仓库保存 client secret。
- Rust auth Project 只能用专用 STAR_AUTH_DATABASE_URL、与 Star API 当前契约一致的 JWT 密钥/issuer/audience。部署函数不执行迁移；Preview 不得共享 Production 数据库凭据或 JWT 私钥。
- Google Cloud Console 必须将 https://star-ca.vercel.app 精确加入 Authorized JavaScript origins。当前代码、Vercel env、目标数据库/RLS 权限与 Console origin 均未完成生产验证；本增量不代表已上线。""",
        str(srs_path),
    )
    srs = insert_before_heading(
        srs,
        "## §5 ",
        """### 4.6 Production Google OAuth（FR-VC-022）

| ID | 需求 | 阶段 | 验收方式 | 状态 |
|---|---|---|---|---|
| FR-VC-022 | 在 https://star-ca.vercel.app/ 提供 Google Identity Services 登录；前端同源调用现有 Rust Google identity owner；Rust function 仅复用既有验证、个人租户成员关系与 Star JWT 签发逻辑。Production 与 Preview 凭据/数据库隔离，缺少上游、Owner、RLS、JWT 或 OAuth origin 配置时 fail closed；不在客户端暴露密钥。 | P2 条件实施 | AC-VC-014 与 VCD-2、Owner/DB/RLS、Preview 隔离门 | OPEN |""",
        str(srs_path),
    )
    srs = insert_before_heading(
        srs,
        "## §8 ",
        """### 7.1 Production Google OAuth Acceptance

| ID | 验收标准 | 验收方式 | 阶段 | 状态 |
|---|---|---|---|---|
| AC-VC-014 | Production origin 已获 Google Console 授权；部署后的 GIS 登录经 Star Rust owner 验证 ID token、返回个人租户 Star session，/api/v1/auth/me 复验当前成员关系；错误 token、错误 audience、缺失配置或 owner 不可用时拒绝；Preview 不可访问 Production 凭据/数据。 | Console 配置记录、部署 ID、脱敏请求/响应、owner/RLS 负向证据 | P2 | NOT_RUN |""",
        str(srs_path),
    )
    srs = insert_before_heading(
        srs,
        "## §9 ",
        """| GAP-12 | Production OAuth 当前无法启用：目标 origin 未在截图所示授权列表中；Production 前端缺少 Google Client ID 与 auth API origin；独立 auth runtime、STAR_AUTH_DATABASE_URL、JWT key pair/issuer/audience、owner migrations/grants/RLS 与 Production/Preview 数据隔离未验证。 | 不能安全接受登录或签发可被目标 API 接受的 session。 | 完成 Console origin、独立 Rust Project/VCD-2、Owner/DB/RLS/密钥与 Preview 隔离验证后，按 AC-VC-014 实测；未经证明不得打开登录按钮。 | OPEN |""",
        str(srs_path),
    )
    srs = replace_once(
        srs,
        "0 实现, 全部待 Phase 1/2 落地",
        "隔离 lane 已添加候选实现；线上部署、Rust runtime、Owner/RLS 与 OAuth origin 仍待验证",
        str(srs_path),
    )
    srs = replace_once(srs, "11 项待验证, 不得当已实现", "12 项待验证, 不得当已实现", str(srs_path))
    srs = append_history(
        srs,
        "| **v0.5** | **2026-12-07** | **Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核** | 增加生产域 https://star-ca.vercel.app/ 的 Google GIS OAuth 要件、FR-VC-022/AC-VC-014/GAP-12 与 fail-closed 门；明确复用现有 Rust identity owner、独立 auth runtime/DB/JWT 配置以及 Preview 隔离。无远端环境变更或生产验收声明。 | 用户明确目标为目前生产 Vercel URL；对现有部署与后端配置进行只读核对 |",
        str(srs_path),
    )
    srs = append_history(
        srs,
        "| **v0.6** | **2026-12-07** | **Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核** | 记录隔离 lane 中的候选实现状态，修正当前 FR/GAP 章节矩阵，并保持 Production OAuth、部署及线上验收为 NOT_RUN；同步下游设计版本。 | 本地 Cargo 依赖审查与设计追踪同步 |",
        str(srs_path),
    )
    updates[srs_path] = srs

    bd_path = ROOT / "docs/basic-design/vercel/BD-STAR-VERCEL-DEPLOY-001.md"
    bd = read_text(bd_path)
    bd = replace_once(bd, "STAR Vercel 部署基本设计 v0.4", "STAR Vercel 部署基本设计 v0.5", str(bd_path))
    bd = replace_once(bd, "\u0060docs/requirements/SRS-STAR-VERCEL-DEPLOY-001.md\u0060 v0.5", "\u0060docs/requirements/SRS-STAR-VERCEL-DEPLOY-001.md\u0060 v0.6", str(bd_path))
    bd = replace_once(
        bd,
        "此基本设计不授权生产部署，不证明平台能力，不新增 SRS 需求或验收阈值。",
        "生产 OAuth 需求由 SRS v0.5 增补并由 v0.6 记录候选实现状态；本设计按现有 SRS 标识追踪，不另增需求或验收编号，也不授权生产部署。",
        str(bd_path),
    )
    bd = replace_once(
        bd,
        "> **状态：草案，未批准；VCD-0 OPEN；实现/部署状态：NOT_RUN**",
        "> **状态：草案，未批准；VCD-0 OPEN；本地 OAuth 源码候选已落地；Vercel target build/runtime 与 production acceptance NOT_RUN**",
        str(bd_path),
    )
    bd = replace_once(
        bd,
        "仅使用 `SRS-STAR-VERCEL-DEPLOY-001.md` v0.4 的 FR-VC-001..021、NFR-VC-01..08、AC-VC-001..013、GAP-01..11。",
        "使用 `SRS-STAR-VERCEL-DEPLOY-001.md` v0.6 的 FR-VC-001..022、NFR-VC-01..08、AC-VC-001..014、GAP-01..12。",
        str(bd_path),
    )
    bd = replace_once(bd, "`AC-VC-001..013` 当前均为 **NOT_RUN**", "`AC-VC-001..014` 当前均为 **NOT_RUN**", str(bd_path))
    bd = replace_once(
        bd,
        "| VCD-3 | 满足 WLD-0/WLD-6 的 allowlisted endpoint 与 owner 回执；`AC-VC-008..010`、`AC-VC-012`。 |",
        "| VCD-3 | 满足 WLD-0/WLD-6 的 allowlisted endpoint 与 owner 回执；`AC-VC-008..010`、`AC-VC-012`、`AC-VC-014`（production OAuth 另需 Console origin 与 Preview 隔离证据）。 |",
        str(bd_path),
    )
    bd = insert_before_heading(
        bd,
        "| NFR-VC-01 |",
        "| FR-VC-022 | §2.1、§8 | AC-VC-014；TD T-050..T-056；OAuth source/build/hosted gates remain NOT_RUN |",
        str(bd_path),
    )
    bd = insert_before_heading(
        bd,
        "| GAP-01、",
        "| GAP-12 | §§2.1、8 | AC-VC-014; TD T-050..T-056; Production origin, Vercel config, Owner/DB/RLS and Preview isolation remain OPEN |",
        str(bd_path),
    )
    bd = replace_once(
        bd,
        "| FR-VC-022 | §2.1、§8 | AC-VC-014；TD T-050..T-056；OAuth source/build/hosted gates remain NOT_RUN |\n\n| NFR-VC-01 |",
        "| FR-VC-022 | §2.1、§8 | AC-VC-014；TD T-050..T-056；OAuth source/build/hosted gates remain NOT_RUN |\n| NFR-VC-01 |",
        str(bd_path),
    )
    bd = replace_once(
        bd,
        "| GAP-12 | §§2.1、8 | AC-VC-014; TD T-050..T-056; Production origin, Vercel config, Owner/DB/RLS and Preview isolation remain OPEN |\n\n| GAP-01、",
        "| GAP-12 | §§2.1、8 | AC-VC-014; TD T-050..T-056; Production origin, Vercel config, Owner/DB/RLS and Preview isolation remain OPEN |\n| GAP-01、",
        str(bd_path),
    )
    bd = replace_once(
        bd,
        "- 以 SRS v0.4 的 ID 范围为唯一 Vercel 需求/验收编号来源。通用 Functions WebSocket GA 与 Rust Runtime Beta/未知能力严格区分。",
        "- 以 SRS v0.6 的现有 FR/NFR/AC/GAP ID 为唯一 Vercel 需求/验收编号来源。通用 Functions WebSocket GA 与 Rust Runtime Beta/未知能力严格区分。",
        str(bd_path),
    )
    bd = insert_before_heading(
        bd,
        "## §3 ",
        """### 2.1 Production Google OAuth

OAuth 的生产呈现面仍是现有 Next.js Project，目标 origin 为 https://star-ca.vercel.app。Google auth 使用独立 Vercel Rust Project，Root Directory 为 vercel-auth-api，并显式允许 Build Step 读取 Root Directory 外的 path dependency 源码；它不与 Next.js Project 混用 framework preset。

前端通过 STAR_GOOGLE_AUTH_API_ORIGIN 将 /api/v1/auth/* 与 /api/v1/admin/status 同源重写至 Rust auth Project。一般 Star API 路径仍只可使用独立配置的 STAR_API_BACKEND_ORIGIN；Vercel Production/Preview 不回退到 loopback。任一 Vercel 环境配置 NEXT_PUBLIC_GOOGLE_CLIENT_ID 却没有该环境专属的 auth API origin 时，前端构建失败。

Rust function 从 crates/star-api-rest/src/auth/mod.rs 编译现有 auth 模块，并装配 auth::google::router；不依赖包含 Local Runtime 的完整 star-api-rest crate，也不复制 Google token 验证、成员当前性、个人租户、邀请与 session 逻辑。服务端要求 GOOGLE_CLIENT_ID、STAR_AUTH_DATABASE_URL、JWT_PRIVATE_KEY_PEM、JWT_PUBLIC_KEY_PEM、显式 JWT_ISSUER 和 JWT_AUDIENCE；每个 function 实例的数据库 pool 上限为 1。function 不运行 schema migration，不持有业务缓存/队列，也不自行写授权表。

Google Console 的 Authorized JavaScript origins 必须精确含 https://star-ca.vercel.app。GIS popup credential flow 不需要为此增加 redirect URI。Production 与 Preview 的 auth API、数据库角色/URL、JWT 私钥和 deployment protection 分开配置；生产 DB/RLS/grants 与身份/Owner gate 未通过前不接受 production login。""",
        str(bd_path),
    )
    bd = replace_once(
        bd,
        "Rust function 只装配 star_api_rest::auth::google::router，复用既有 Google token 验证、成员当前性、个人租户、邀请与 session 逻辑。服务端要求 GOOGLE_CLIENT_ID、STAR_AUTH_DATABASE_URL、JWT_PRIVATE_KEY_PEM、JWT_PUBLIC_KEY_PEM、显式 JWT_ISSUER 和 JWT_AUDIENCE；每个 function 实例的数据库 pool 上限为 1。function 不运行 schema migration，不持有业务缓存/队列，也不自行写授权表。",
        "Rust function 从 crates/star-api-rest/src/auth/mod.rs 编译现有 auth 模块，并装配 auth::google::router；不依赖包含 Local Runtime 的完整 star-api-rest crate，也不复制 Google token 验证、成员当前性、个人租户、邀请与 session 逻辑。服务端要求 GOOGLE_CLIENT_ID、STAR_AUTH_DATABASE_URL、JWT_PRIVATE_KEY_PEM、JWT_PUBLIC_KEY_PEM、显式 JWT_ISSUER 和 JWT_AUDIENCE；每个 function 实例的数据库 pool 上限为 1。function 不运行 schema migration，不持有业务缓存/队列，也不自行写授权表。",
        str(bd_path),
    )
    bd = append_history(
        bd,
        "| v0.4 | 2026-12-07 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 增加生产 Google OAuth 的独立 Rust auth Project、同源 auth 路由、配置 fail-closed、Owner 复用与 Preview 数据隔离边界。所有 hosted/runtime/DB/RLS 验收仍 OPEN/NOT_RUN。 | 用户明确目标为 https://star-ca.vercel.app；Vercel Runtime 与 monorepo Root Directory 官方文档复核 |",
        str(bd_path),
    )
    bd = append_history(
        bd,
        "| v0.5 | 2026-12-07 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 同步 SRS v0.6 与 OAuth 实施状态/验收追踪，记录 Vercel Rust 包直接编译既有 auth 模块以避免引入无关 Local Runtime 依赖；所有 hosted、Owner/RLS、Console 与 Preview gate 仍 OPEN/NOT_RUN。 | Rust Cargo link-conflict 复核与追踪自审 |",
        str(bd_path),
    )
    bd = replace_once(
        bd,
        "Vercel Production 不回退到 loopback。若 Production 配置了 NEXT_PUBLIC_GOOGLE_CLIENT_ID 却没有 auth API origin，前端构建失败。",
        "Vercel Production/Preview 不回退到 loopback。任一 Vercel 环境配置 NEXT_PUBLIC_GOOGLE_CLIENT_ID 却没有该环境专属的 auth API origin 时，前端构建失败。",
        str(bd_path),
    )
    updates[bd_path] = bd

    dd_path = ROOT / "docs/detailed-design/vercel/DD-STAR-VERCEL-DEPLOY-001.md"
    dd = read_text(dd_path)
    dd = replace_once(dd, "STAR Vercel 部署详细设计 v0.4", "STAR Vercel 部署详细设计 v0.5", str(dd_path))
    dd = replace_once(dd, "SRS-STAR-VERCEL-DEPLOY-001.md" + "\u0060 v0.5", "SRS-STAR-VERCEL-DEPLOY-001.md" + "\u0060 v0.6", str(dd_path))
    dd = replace_once(
        dd,
        "> - 状态：Draft；VCD-0 设计输入，未批准、未实施、未部署",
        "> - 状态：Draft；VCD-0 OPEN；OAuth function 源码候选已落地；Vercel runtime/deployment、Owner/RLS 与 production acceptance NOT_RUN",
        str(dd_path),
    )
    dd = insert_before_heading(
        dd,
        "## 3. ",
        """### 2.4 Production Google OAuth execution slice

**请求路径**

1. Browser loads GIS using build-time NEXT_PUBLIC_GOOGLE_CLIENT_ID and posts the returned ID token to same-origin /api/v1/auth/google.
2. Next.js rewrite sends /api/v1/auth/* and /api/v1/admin/status to STAR_GOOGLE_AUTH_API_ORIGIN. It does not accept a client-selected upstream. Other API paths use only STAR_API_BACKEND_ORIGIN; Vercel Production and Preview never use 127.0.0.1. Any Vercel environment that sets NEXT_PUBLIC_GOOGLE_CLIENT_ID must also set that environment's auth API origin or the build fails.
3. Rust api/auth.rs mounts the existing GoogleAuthState router with PgGoogleTenantAuthRepository. It validates required environment configuration before serving, connects through a one-connection pool, and returns failure without printing configuration values if setup is incomplete.
4. Google token verification, personal tenant resolution, invitations, session issue and current-membership checks remain the existing source module under crates/star-api-rest/src/auth and the Postgres Owner adapter; no auth behavior is copied into the Vercel function.

**Runtime project**

| Setting | Value / rule |
|---|---|
| Vercel project Root Directory | vercel-auth-api; enable access to files outside the Root Directory for ../crates/* path dependencies. |
| Function route | api/auth.rs; explicit /api/v1/auth/*, /api/v1/admin/status and /healthz route mappings select the function and use request.path transforms so Axum sees the matching Star route. |
| Frontend auth upstream | STAR_GOOGLE_AUTH_API_ORIGIN, HTTPS origin only in Vercel environments; same-origin browser calls remain unchanged. |
| General API upstream | STAR_API_BACKEND_ORIGIN; separate owner-backed service. Missing Production value leaves non-auth routes unavailable, never loopback. |
| Google audience | Frontend NEXT_PUBLIC_GOOGLE_CLIENT_ID and server GOOGLE_CLIENT_ID must be the same configured web client. |
| DB | STAR_AUTH_DATABASE_URL, least-privileged existing Owner role; no DDL grants and no migration execution in the function. |
| JWT | Required private/public PEM, explicit issuer and audience; signing pair must match the Star API verifier. No fallback local defaults. |
| Preview | Separate non-production DB credential, client registration or disabled login; no Production database/private key. |

This local adapter remains an implementation candidate until VCD-2 confirms the target toolchain, package size/runtime and request routing, and Owner/DB/RLS plus environment isolation gates pass. It does not expose group, task, Project, Worktree or execution routes. A successful login alone does not establish that unrelated app APIs are available.""",
        str(dd_path),
    )
    dd = replace_once(
        dd,
        "4. Google token verification, personal tenant resolution, invitations, session issue and current-membership checks remain in star-api-rest and the existing Postgres Owner adapter.",
        "4. Google token verification, personal tenant resolution, invitations, session issue and current-membership checks remain the existing source module under crates/star-api-rest/src/auth and the Postgres Owner adapter; no auth behavior is copied into the Vercel function.",
        str(dd_path),
    )
    dd = replace_once(
        dd,
        "| Function route | api/auth.rs; project rewrite /(.*) to /api/auth, preserving the incoming API path for the Axum router. |",
        "| Function route | api/auth.rs; explicit /api/v1/auth/*, /api/v1/admin/status and /healthz route mappings select the function and use request.path transforms so Axum sees the matching Star route. |",
        str(dd_path),
    )
    dd = replace_once(
        dd,
        "此追踪矩阵只引用 SRS v0.4 现有标识；不新增/扩展 SRS 的 FR、NFR、AC 或 GAP。",
        "此追踪矩阵覆盖 SRS v0.6 的现有 FR、NFR、AC 与 GAP 标识；详细设计不另创建需求编号。",
        str(dd_path),
    )
    dd = insert_before_heading(
        dd,
        "### 11.2 NFR, AC and GAP",
        "| FR-VC-022 | §2.4、§12 | AC-VC-014；TD T-050..T-056；deployment/origin/Owner/RLS gates OPEN |",
        str(dd_path),
    )
    dd = insert_before_heading(
        dd,
        "| SRS gap |",
        "| AC-VC-014 | §2.4、§12 | TD T-050..T-056；NOT_RUN until hosted OAuth and isolation evidence |",
        str(dd_path),
    )
    dd = insert_before_heading(
        dd,
        "## 12. Open decisions",
        "| GAP-12 | §2.4、§12 | TD T-050..T-056；Console origin, Vercel env, Owner/DB/RLS and Preview isolation remain OPEN |",
        str(dd_path),
    )
    dd = replace_once(
        dd,
        "| FR-VC-021 | §1.2、§4、§10 | AC-VC-013；T-043/T-044 |\n\n| FR-VC-022 | §2.4、§12 | AC-VC-014；TD T-050..T-056；deployment/origin/Owner/RLS gates OPEN |",
        "| FR-VC-021 | §1.2、§4、§10 | AC-VC-013；T-043/T-044 |\n| FR-VC-022 | §2.4、§12 | AC-VC-014；TD T-050..T-056；deployment/origin/Owner/RLS gates OPEN |",
        str(dd_path),
    )
    dd = replace_once(
        dd,
        "| AC-VC-013 | §1.2、§4、§10 | T-043..T-044 |\n\n| AC-VC-014 | §2.4、§12 | TD T-050..T-056；NOT_RUN until hosted OAuth and isolation evidence |",
        "| AC-VC-013 | §1.2、§4、§10 | T-043..T-044 |\n| AC-VC-014 | §2.4、§12 | TD T-050..T-056；NOT_RUN until hosted OAuth and isolation evidence |",
        str(dd_path),
    )
    dd = replace_once(
        dd,
        "| GAP-11 | §2.2、§5.1、§9 | TD T-030..T-035 |\n\n| GAP-12 | §2.4、§12 | TD T-050..T-056；Console origin, Vercel env, Owner/DB/RLS and Preview isolation remain OPEN |",
        "| GAP-11 | §2.2、§5.1、§9 | TD T-030..T-035 |\n| GAP-12 | §2.4、§12 | TD T-050..T-056；Console origin, Vercel env, Owner/DB/RLS and Preview isolation remain OPEN |",
        str(dd_path),
    )
    dd = append_history(
        dd,
        "| v0.4 | 2026-12-07 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 细化生产 OAuth 同源路径、独立 Rust auth Project、配置项、DB pool 上限与无回退规则；明确 Hosted API 仅覆盖已有 Google identity router，且 VCD-2/Owner/DB/RLS/Preview gate 未通过前不得宣称生产可用。 | 用户明确目标为 https://star-ca.vercel.app；Vercel Rust 与 monorepo 官方文档复核 |",
        str(dd_path),
    )
    dd = append_history(
        dd,
        "| v0.5 | 2026-12-07 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 同步 SRS v0.6 与 OAuth 追踪矩阵；确定独立 Vercel function 直接编译现有 auth 源模块，避免完整 star-api-rest 的 rusqlite/SQLx SQLite link 冲突。Hosted runtime、owner、RLS、origin 与 Preview 验收仍 NOT_RUN。 | 本地 Cargo 依赖构建发现与追踪自审 |",
        str(dd_path),
    )
    dd = replace_once(
        dd,
        "Other API paths use only STAR_API_BACKEND_ORIGIN; Vercel never uses 127.0.0.1 as a production fallback.",
        "Other API paths use only STAR_API_BACKEND_ORIGIN; Vercel Production and Preview never use 127.0.0.1. Any Vercel environment that sets NEXT_PUBLIC_GOOGLE_CLIENT_ID must also set that environment's auth API origin or the build fails.",
        str(dd_path),
    )
    updates[dd_path] = dd

    td_path = ROOT / "docs/test-design/vercel/TD-STAR-VERCEL-DEPLOY-001.md"
    td = read_text(td_path)
    td = replace_once(td, "STAR Vercel 部署测试设计 v0.5", "STAR Vercel 部署测试设计 v0.6", str(td_path))
    td = replace_once(td, "SRS-STAR-VERCEL-DEPLOY-001.md" + "\u0060 v0.5", "SRS-STAR-VERCEL-DEPLOY-001.md" + "\u0060 v0.6", str(td_path))
    td = insert_before_heading(
        td,
        "## 5. ",
        """### 4.8 Production Google OAuth（FR-VC-022 / AC-VC-014）

以下用例均保持 NOT_RUN；本地编译或 Vercel build 不能代替 hosted OAuth、Owner/RLS 或 Preview 隔离验收。

| Test | 目的 / 断言 | 证据 | 状态 |
|---|---|---|---|
| T-050 | 隔离 Vercel Rust Project 以 Root Directory vercel-auth-api 构建；路径依赖可读取，Rust 1.99.1/runtime build 成功，release function package 不超过当前保守上限。 | Vercel build/deployment ID、toolchain、artifact size、配置 revision | NOT_RUN |
| T-051 | Google Console 仅在用户授权的 Web client 上精确加入 https://star-ca.vercel.app；生产 GIS popup 返回 ID token，错误/未授权 origin 不得登录。 | Console origin 截图/变更记录、浏览器网络记录 | NOT_RUN |
| T-052 | 正确 audience/有效 ID token 通过 Google JWKS 验证，创建或读取个人 tenant membership 并返回 Star session；错误签名、过期、错误 audience、未验证 email 均拒绝且不创建授权事实。 | 脱敏 API 记录、Owner transaction/RLS 证据 | NOT_RUN |
| T-053 | /api/v1/auth/me 检查当前 membership id 与 generation；撤销成员关系后旧 Star JWT 立即失败。 | owner-backed 正负请求与 DB transaction evidence | NOT_RUN |
| T-054 | Next.js 只将 auth 与 admin-status 路径重写到 auth API origin；其它 API 只去 Star API origin；Vercel 环境缺上游时不走 loopback，任一环境配置 client ID 却没有该环境 auth origin 时构建失败。 | 构建日志、路由请求记录、负向配置构建 | NOT_RUN |
| T-055 | Preview 使用隔离 client/env/database/JWT key；来自 Preview 的登录或写入不能触达 Production 数据。 | Preview deployment ID、独立凭据指纹、DB/RLS 与网络拒绝证据 | NOT_RUN |
| T-056 | 缺少任一必要 JWT/Google/DB 配置时 auth function 不启动或拒绝请求；日志不含 token、PEM、数据库 URL、Google subject/email。 | 脱敏日志与 missing-env 负向请求 | NOT_RUN |

Traceability: FR-VC-022 → AC-VC-014 → T-050..T-056. No test is marked passed by this design update.""",
        str(td_path),
    )
    td = append_history(
        td,
        "| v0.5 | 2026-12-07 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 新增生产 Google OAuth 的 T-050..T-056 与 FR-VC-022/AC-VC-014 追踪，覆盖独立 Rust project、Google origin、Owner/currentness、路由、fail-closed、Preview 隔离与日志脱敏；所有用例 NOT_RUN。 | 用户明确目标为 https://star-ca.vercel.app |",
        str(td_path),
    )
    td = replace_once(td, "| AC-VC-013 | T-043..T-044 | NOT_RUN |", "| AC-VC-013 | T-043..T-044 | NOT_RUN |\n| AC-VC-014 | T-050..T-056 | NOT_RUN |", str(td_path))
    td = keep_first_exact_line(td, "| AC-VC-014 | T-050..T-056 | NOT_RUN |")
    td = replace_once(td, "| FR-VC-021 | T-014..T-016, T-019, T-043..T-044 |", "| FR-VC-021 | T-014..T-016, T-019, T-043..T-044 |\n| FR-VC-022 | T-050..T-056 |", str(td_path))
    td = keep_first_exact_line(td, "| FR-VC-022 | T-050..T-056 |")
    td = replace_once(
        td,
        "| GAP-11 | Full target-plan matrix for duration, streaming/WS, concurrency, RSS, logs/metrics, payload/package and rollback | T-030..T-035, T-046; NOT_RUN |",
        "| GAP-11 | Full target-plan matrix for duration, streaming/WS, concurrency, RSS, logs/metrics, payload/package and rollback | T-030..T-035, T-046; NOT_RUN |\n| GAP-12 | Production origin, Vercel env, Owner/DB/RLS and Preview isolation | T-050..T-056; NOT_RUN |",
        str(td_path),
    )
    td = keep_first_exact_line(td, "| GAP-12 | Production origin, Vercel env, Owner/DB/RLS and Preview isolation | T-050..T-056; NOT_RUN |")
    td = replace_once(
        td,
        "- **VCD-3:** only after VCD-2 PASS plus WLD-0/WLD-6 and concrete Owner/API/session/data/recovery review; AC-VC-012 proves the actual Owner-to-consumer receipt path without a new owner.",
        "- **VCD-3:** only after VCD-2 PASS plus WLD-0/WLD-6 and concrete Owner/API/session/data/recovery review; AC-VC-012 proves the actual Owner-to-consumer receipt path without a new owner, and AC-VC-014 stays NOT_RUN until production OAuth and Preview isolation evidence exists.",
        str(td_path),
    )
    td = append_history(
        td,
        "| v0.6 | 2026-12-07 | Ulysses（一人公司 12 角色 per DEC-008）— Mavis 接手审核 | 同步 SRS v0.6；补全 AC-VC-014、FR-VC-022 与 GAP-12 的全量测试追踪，保持所有 hosted OAuth 用例 NOT_RUN。 | 追踪矩阵自审与 Cargo 依赖修正 |",
        str(td_path),
    )
    td = replace_once(
        td,
        "| T-054 | Next.js 只将 auth 与 admin-status 路径重写到 auth API origin；其它 API 只去 Star API origin；Vercel 环境缺上游时不走 loopback，生产 client ID 与 auth origin 不完整时构建失败。 | 构建日志、路由请求记录、负向配置构建 | NOT_RUN |",
        "| T-054 | Next.js 只将 auth 与 admin-status 路径重写到 auth API origin；其它 API 只去 Star API origin；Vercel 环境缺上游时不走 loopback，任一环境配置 client ID 却没有该环境 auth origin 时构建失败。 | 构建日志、路由请求记录、负向配置构建 | NOT_RUN |",
        str(td_path),
    )
    updates[td_path] = td

    next_path = ROOT / "frontend/next.config.js"
    next_config = read_text(next_path)
    cypher = """/*
{{cypher}} schema=1
MERGE (self:File {path:"frontend/next.config.js"})
MERGE (config:Symbol {id:"frontend/next.config.js::nextConfig",kind:"variable"})
MERGE (origin:Symbol {id:"frontend/next.config.js::normalizeBackendOrigin",kind:"function"})
MERGE (rewrites:Symbol {id:"frontend/next.config.js::rewrites",kind:"function"})
MERGE (redirects:Symbol {id:"frontend/next.config.js::redirects",kind:"function"})
MERGE (headers:Symbol {id:"frontend/next.config.js::headers",kind:"function"})
MERGE (self)-[:DEFINES]->(config)
MERGE (self)-[:DEFINES]->(origin)
MERGE (self)-[:DEFINES]->(rewrites)
MERGE (self)-[:DEFINES]->(redirects)
MERGE (self)-[:DEFINES]->(headers)
MERGE (rewrites)-[:CALLS]->(origin)
MERGE (rewrites)-[:READS]->(:Config {id:"frontend/next.config.js::STAR_GOOGLE_AUTH_API_ORIGIN"})
MERGE (rewrites)-[:READS]->(:Config {id:"frontend/next.config.js::STAR_API_BACKEND_ORIGIN"})
MERGE (origin)-[:READS]->(:Config {id:"frontend/next.config.js::VERCEL_ENV"})
MERGE (redirects)-[:CALLS]->(:Symbol {id:"frontend/src/lib/redirects.shim.cjs::LEGACY_REDIRECTS",kind:"variable"})
{{endcypher}}
*/
"""
    cypher = cypher.replace("{{cypher}}", "@" + "cypher").replace(
        "{{endcypher}}", "@" + "endcypher"
    )
    if ("@" + "cypher schema=1") not in next_config:
        next_config = cypher + next_config
    helper = """function normalizeBackendOrigin(raw, envName) {
  const value = raw?.trim() ?? "";
  if (!value) return "";

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(envName + " must be an origin URL");
  }

  const deployed = Boolean(process.env.VERCEL_ENV);
  if (!["https:", "http:"].includes(parsed.protocol) || (deployed && parsed.protocol !== "https:")) {
    throw new Error(envName + " must use HTTPS in Vercel");
  }
  if (parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) {
    throw new Error(envName + " must contain only an origin");
  }
  return parsed.origin;
}

const isVercelBuild = Boolean(process.env.VERCEL_ENV);
const starApiBackendOrigin = normalizeBackendOrigin(
  process.env.STAR_API_BACKEND_ORIGIN,
  "STAR_API_BACKEND_ORIGIN",
);
const googleAuthBackendOrigin = normalizeBackendOrigin(
  process.env.STAR_GOOGLE_AUTH_API_ORIGIN,
  "STAR_GOOGLE_AUTH_API_ORIGIN",
);
const localBackendOrigin = isVercelBuild ? "" : "http://127.0.0.1:8081";
const apiBackendOrigin = starApiBackendOrigin || localBackendOrigin;
const authBackendOrigin = googleAuthBackendOrigin || (!isVercelBuild ? apiBackendOrigin : "");

if (
  isVercelBuild &&
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() &&
  !googleAuthBackendOrigin
) {
  throw new Error("Vercel Google OAuth requires STAR_GOOGLE_AUTH_API_ORIGIN");
}

"""
    if "function normalizeBackendOrigin(" not in next_config:
        next_config = insert_before_heading(
            next_config,
            "/** @type {import('next').NextConfig} */",
            helper.rstrip("\n"),
            str(next_path),
        )
    next_config = replace_once(
        next_config,
        '  process.env.VERCEL_ENV === "production" &&\n  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() &&\n  !googleAuthBackendOrigin\n) {\n  throw new Error("Production Google OAuth requires STAR_GOOGLE_AUTH_API_ORIGIN");',
        '  isVercelBuild &&\n  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() &&\n  !googleAuthBackendOrigin\n) {\n  throw new Error("Vercel Google OAuth requires STAR_GOOGLE_AUTH_API_ORIGIN");',
        str(next_path),
    )
    old_start = "  // 2026-11-11 Google 登录/后台: 同源代理 /api/v1/* → 本地 star-api-rest (8081)。"
    old_end = "  // Phase F.2 MSW client"
    rewrites = """  // Keep browser calls same-origin; send auth to the isolated Rust identity owner.
  async rewrites() {
    const routes = [];
    if (authBackendOrigin) {
      routes.push(
        {
          source: "/api/v1/auth/:path*",
          destination: authBackendOrigin + "/api/v1/auth/:path*",
        },
        {
          source: "/api/v1/admin/status",
          destination: authBackendOrigin + "/api/v1/admin/status",
        },
      );
    }
    if (apiBackendOrigin) {
      routes.push({
        source: "/api/v1/:path*",
        destination: apiBackendOrigin + "/api/v1/:path*",
      });
    }
    return routes;
  },
"""
    if 'destination: authBackendOrigin + "/api/v1/auth/:path*"' not in next_config:
        next_config = replace_between(next_config, old_start, old_end, rewrites.rstrip("\n"), str(next_path))
    updates[next_path] = next_config

    new_files = {
        ROOT / "vercel-auth-api/Cargo.toml": """[package]
name = "star-vercel-google-auth"
version = "0.1.0"
edition = "2024"
rust-version = "1.99.1"
publish = false

[dependencies]
async-trait = "0.1"
axum = { version = "0.8", features = ["macros"] }
base64 = "0.23"
chrono = { version = "0.4", default-features = false, features = ["serde", "clock"] }
hex = "0.4"
jsonwebtoken = { version = "12", features = ["rust_crypto"] }
pkcs8 = { version = "0.11", features = ["pem"] }
rand_core = { version = "0.6", features = ["getrandom"] }
reqwest = { version = "0.12", default-features = false, features = ["json", "rustls-tls"] }
rsa = { version = "0.9", features = ["pem"] }
ring = "0.17"
serde = { version = "1", features = ["derive"] }
serde_json = "1"
sha2 = "0.11"
star-pg-adapter = { path = "../crates/star-pg-adapter" }
thiserror = "2"
tokio = { version = "1", features = ["macros", "rt-multi-thread", "sync", "time"] }
tracing = "0.1"
tower = "0.5"
uuid = { version = "1", features = ["serde", "v4"] }
vercel_runtime = { version = "2.4", features = ["axum"] }

[[bin]]
name = "auth"
path = "api/auth.rs"

[profile.release]
codegen-units = 1
lto = "thin"
opt-level = 3
strip = "symbols"

[workspace]
""",
        ROOT / "vercel-auth-api/api/auth.rs": """/*
{{cypher}} schema=1
MERGE (self:File {path:"vercel-auth-api/api/auth.rs"})
MERGE (main:Symbol {id:"vercel-auth-api/api/auth.rs::main",kind:"function"})
MERGE (health:Symbol {id:"vercel-auth-api/api/auth.rs::healthz",kind:"function"})
MERGE (required:Symbol {id:"vercel-auth-api/api/auth.rs::required_env",kind:"function"})
MERGE (self)-[:DEFINES]->(main)
MERGE (self)-[:DEFINES]->(health)
MERGE (self)-[:DEFINES]->(required)
MERGE (self)-[:IMPORTS]->(:File {path:"crates/star-api-rest/src/auth/google.rs"})
MERGE (self)-[:IMPORTS]->(:File {path:"crates/star-api-rest/src/auth/mod.rs"})
MERGE (self)-[:IMPORTS]->(:File {path:"crates/star-pg-adapter/src/lib.rs"})
MERGE (self)-[:IMPORTS]->(:File {path:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs"})
MERGE (main)-[:CALLS]->(required)
MERGE (main)-[:CALLS]->(:Symbol {id:"crates/star-api-rest/src/auth/mod.rs::JwtConfig.from_env",kind:"method"})
MERGE (main)-[:CALLS]->(:Symbol {id:"crates/star-pg-adapter/src/lib.rs::connect_pool",kind:"function"})
MERGE (main)-[:CALLS]->(:Symbol {id:"crates/star-pg-adapter/src/repository/google_tenant_auth.rs::PgGoogleTenantAuthRepository.new",kind:"method"})
MERGE (main)-[:CALLS]->(:Symbol {id:"crates/star-api-rest/src/auth/google.rs::router",kind:"function"})
MERGE (main)-[:CALLS]->(:ExternalService {id:"vercel_runtime::run"})
MERGE (required)-[:READS]->(:Config {id:"vercel-auth-api::environment"})
MERGE (self)-[:EXPOSES]->(:Endpoint {id:"vercel-auth-api::/api/v1/auth/{path}"})
MERGE (self)-[:EXPOSES]->(:Endpoint {id:"vercel-auth-api::/api/v1/admin/status"})
{{endcypher}}
*/

use std::{env, io, sync::Arc, time::Duration};

use axum::{routing::get, Json};
use auth::{
    google::{router as google_auth_router, GoogleAuthState},
    JwtConfig,
};
use star_pg_adapter::{
    connect_pool,
    repository::PgGoogleTenantAuthRepository,
    PgConfig,
};
use tower::ServiceBuilder;
use vercel_runtime::{axum::VercelLayer, run, Error};

#[path = "../../crates/star-api-rest/src/auth/mod.rs"]
mod auth;

#[tokio::main]
async fn main() -> Result<(), Error> {
    required_env("GOOGLE_CLIENT_ID")?;
    required_env("JWT_ISSUER")?;
    required_env("JWT_AUDIENCE")?;

    let database_url = required_env("STAR_AUTH_DATABASE_URL")?;
    let jwt = Arc::new(JwtConfig::from_env().map_err(|error| {
        io::Error::new(
            io::ErrorKind::InvalidInput,
            format!("JWT configuration invalid ({})", error.code()),
        )
    })?);
    let pg_config = PgConfig {
        url: database_url,
        max_connections: 1,
        min_connections: 0,
        connect_timeout: Duration::from_secs(5),
        idle_timeout: Duration::from_secs(60),
    };
    let pool = connect_pool(&pg_config).await.map_err(|error| {
        io::Error::other(format!(
            "Google auth database unavailable ({})",
            error.code()
        ))
    })?;
    let google_auth = GoogleAuthState::from_env(jwt).with_repository(Arc::new(
        PgGoogleTenantAuthRepository::new(pool),
    ));
    let app = google_auth_router(google_auth).route("/healthz", get(healthz));
    let app = ServiceBuilder::new()
        .layer(VercelLayer::new())
        .service(app);

    run(app).await
}

fn required_env(name: &'static str) -> Result<String, io::Error> {
    env::var(name)
        .ok()
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| {
            io::Error::new(
                io::ErrorKind::InvalidInput,
                format!("required environment configuration missing: {name}"),
            )
        })
}

async fn healthz() -> Json<serde_json::Value> {
    Json(serde_json::json!({ "status": "ready" }))
}
""",
        ROOT / "vercel-auth-api/vercel.json": """{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "routes": [
    {
      "src": "/api/v1/auth/(?<path>.*)",
      "dest": "/api/auth",
      "transforms": [
        { "type": "request.path", "op": "set", "args": "/api/v1/auth/$path" }
      ]
    },
    {
      "src": "/api/v1/admin/status",
      "dest": "/api/auth",
      "transforms": [
        { "type": "request.path", "op": "set", "args": "/api/v1/admin/status" }
      ]
    },
    {
      "src": "/healthz",
      "dest": "/api/auth",
      "transforms": [
        { "type": "request.path", "op": "set", "args": "/healthz" }
      ]
    }
  ]
}
""",
        ROOT / "docs/briefs/vercel-google-oauth-prod-20261207.md": """# Production Google OAuth for Star Vercel

## Goal

Enable the existing Google Identity Services login on https://star-ca.vercel.app/ using Star's current Rust identity owner and personal-tenant policy.

## Current evidence

- Read-only inspection on 2026-12-07 found the alias https://star-ca.vercel.app/ on Vercel project `star-`; its Root Directory is `frontend` and Node.js version is 26.x. The latest production deployment inspected was created on 2026-12-03.
- The existing login UI posts a Google ID token to /api/v1/auth/google; the existing Rust owner verifies it and resolves the user's personal tenant.
- The Production environment listing contained no `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, `STAR_GOOGLE_AUTH_API_ORIGIN`, `STAR_AUTH_DATABASE_URL`, `GOOGLE_CLIENT_ID`, or `JWT_*` entries.
- Read-only GET requests to /api/v1/auth/google, /api/v1/auth/me, /api/v1/admin/status and /healthz returned 404 on the production alias.
- The provided Google Console screenshot does not show https://star-ca.vercel.app in Authorized JavaScript origins.
- Several database variable entries in the current Vercel project are assigned to both Preview and Production; values were not read, and separate database/role isolation is not proven.
- No remote deployment, Google Console mutation, Vercel environment mutation, or database write has been performed.

## Implementation in this lane

- Add a separate Rust Vercel project under vercel-auth-api, calling the existing Google auth router and Postgres owner adapter.
- Add a same-origin Next.js rewrite for auth/admin status endpoints and prevent production loopback fallback.
- Require explicit database, Google audience and JWT configuration; keep a one-connection pool and no migration behavior in the function.
- Synchronize SRS, basic design, detailed design and test design with FR-VC-022, AC-VC-014, GAP-12 and T-050..T-056.

## Local validation

- `cargo check --manifest-path vercel-auth-api/Cargo.toml -j 4` passes on the pinned Windows Rust 1.99.1 toolchain. It emits non-fatal warnings from shared auth modules and domain-kms; this does not prove Vercel's Linux runtime build, package size, or hosted path behavior.
- `node --check frontend/next.config.js`, parsing `vercel-auth-api/vercel.json`, and `git diff --check` pass.
- Hosted OAuth, Production/Preview isolation, Owner/DB/RLS, Google Console origin, deployment, and AC-VC-014 remain NOT_RUN.

## Activation gates

1. Vercel Rust Root Directory/path-dependency build and runtime prove compatible with the target account, Rust 1.99.1 and package limits.
2. Production identity owner database grants/RLS, migrations, connection role and least privilege are verified. Production/Preview use independent credentials and data.
3. JWT private/public pair, issuer and audience match the Star API verifier contract.
4. The Google Console owner signs in and adds exactly https://star-ca.vercel.app as an Authorized JavaScript origin.
5. Deploy the auth Project and configure production-only frontend/API env; confirm public production login, membership currentness and failure modes without using mock data.
6. Update the canonical WBS after the separately registered WBS lane releases and integrates its ownership.

Until all gates pass, report OAuth as not production-enabled.
""",
    }

    for path, desired in new_files.items():
        desired = desired.replace("{{cypher}}", "@" + "cypher").replace(
            "{{endcypher}}", "@" + "endcypher"
        )
        if path.exists():
            current = path.read_bytes().decode("utf-8")
            normalized_current = re.sub(r" source_sha256=[0-9a-f]{64}", "", current)
            normalized_desired = re.sub(r" source_sha256=[0-9a-f]{64}", "", desired)
            if normalized_current.replace("\r\n", "\n") != normalized_desired.replace("\r\n", "\n"):
                raise RuntimeError(f"refusing to overwrite unexpected existing file: {path}")
        else:
            updates[path] = desired

    for path, text in updates.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(encode_like(path, text))
        print(f"updated {path.relative_to(ROOT).as_posix()}")

    for path in new_files:
        if path.exists() and path not in updates:
            print(f"verified {path.relative_to(ROOT).as_posix()}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
