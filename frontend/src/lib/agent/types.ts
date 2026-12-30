/*
@cypher schema=1 source_sha256=a137778421974bf26e704e5ca0cbc163ee1774348d99c7278cc89597017c28ff
MERGE (self:File {path:"frontend/src/lib/agent/types.ts"})
CREATE (agentKindDisplayLabel:Function {name:"agentKindDisplayLabel", language:"typescript", visibility:"public"})
MERGE (self)-[:DEFINES]->(agentKindDisplayLabel)
@endcypher
*/

/**
 * AI 凭证类型定义 (per ADR-0051 §2.1 凭证分类总表)
 *
 * 守门合规:
 * - 守门 #5: 不打印 value, 仅引用 key
 * - 守门 #13 c: per-agent 隔离 (per V2-1 crates/star-credential)
 * - 守门 #14 v2: Mavis 临时代签 admin 域
 */

export type CredentialKind =
  | "alibaba_token_plan"
  | "qwen"
  | "deepseek"
  | "zhipu_glm"
  | "moonshot_kimi"
  | "doubao_ark"
  | "minimax"
  | "baidu_qianfan"
  | "tencent_hunyuan"
  | "siliconflow"
  | "stepfun"
  | "baichuan"
  | "yi_01ai"
  | "openai"
  | "claude"
  | "anthropic"
  | "google_gemini"
  | "google_vertex"
  | "azure_openai"
  | "aws_bedrock"
  | "xai_grok"
  | "mistral"
  | "groq"
  | "together"
  | "openrouter"
  | "perplexity"
  | "ollama"
  | "github_copilot"
  | "cursor"
  | "openai_codex"
  | "claude_code"
  | "cline"
  | "tavily"
  | "brave"
  | "serpapi"
  | "openai_embedding"
  | "cohere"
  | "voyage"
  | "custom";

export type CredentialCategory = "llm" | "code_ai" | "search" | "embedding" | "custom";

export interface CredentialProviderMeta {
  kind: CredentialKind;
  label: string;
  category: CredentialCategory;
  defaultEnvKey: string;
  baseUrlHint?: string;
  /** Default chat model IDs auto-populated when user doesn't specify models explicitly. */
  defaultModels?: readonly string[];
}

/** Single canonical catalog of all supported API credential providers. */
export const CREDENTIAL_PROVIDER_CATALOG: readonly CredentialProviderMeta[] = [
  // 国内主流 & 阿里 Token Plan
  {
    kind: "alibaba_token_plan",
    label: "阿里云百炼 Token Plan / Coding Plan（中国站）",
    category: "llm",
    defaultEnvKey: "DASHSCOPE_API_KEY",
    baseUrlHint: "https://coding.dashscope.aliyuncs.com/v1",
    defaultModels: ["qwen3.5-plus", "qwen3-coder-plus", "qwen3-max-2026-01-23", "kimi-k2.5", "glm-5", "MiniMax-M2.5"],
  },
  {
    kind: "qwen",
    label: "通义千问 Qwen（阿里云百炼按量）",
    category: "llm",
    defaultEnvKey: "QWEN_API_KEY",
    baseUrlHint: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    defaultModels: ["qwen-plus", "qwen-max", "qwen-coder-plus"],
  },
  {
    kind: "deepseek",
    label: "DeepSeek",
    category: "llm",
    defaultEnvKey: "DEEPSEEK_API_KEY",
    baseUrlHint: "https://api.deepseek.com/v1",
  },
  {
    kind: "zhipu_glm",
    label: "智谱 GLM (BigModel)",
    category: "llm",
    defaultEnvKey: "ZHIPU_API_KEY",
    baseUrlHint: "https://open.bigmodel.cn/api/paas/v4",
  },
  {
    kind: "moonshot_kimi",
    label: "Kimi / Moonshot AI",
    category: "llm",
    defaultEnvKey: "MOONSHOT_API_KEY",
    baseUrlHint: "https://api.moonshot.cn/v1",
  },
  {
    kind: "doubao_ark",
    label: "豆包 / 火山方舟 Ark",
    category: "llm",
    defaultEnvKey: "ARK_API_KEY",
    baseUrlHint: "https://ark.cn-beijing.volces.com/api/v3",
  },
  {
    kind: "minimax",
    label: "MiniMax",
    category: "llm",
    defaultEnvKey: "MINIMAX_API_KEY",
    baseUrlHint: "https://api.minimax.chat/v1",
  },
  {
    kind: "baidu_qianfan",
    label: "百度千帆 / 文心一言",
    category: "llm",
    defaultEnvKey: "QIANFAN_API_KEY",
  },
  {
    kind: "tencent_hunyuan",
    label: "腾讯混元",
    category: "llm",
    defaultEnvKey: "HUNYUAN_API_KEY",
  },
  {
    kind: "siliconflow",
    label: "硅基流动 SiliconFlow",
    category: "llm",
    defaultEnvKey: "SILICONFLOW_API_KEY",
    baseUrlHint: "https://api.siliconflow.cn/v1",
  },
  {
    kind: "stepfun",
    label: "阶跃星辰 StepFun",
    category: "llm",
    defaultEnvKey: "STEPFUN_API_KEY",
  },
  {
    kind: "baichuan",
    label: "百川智能 Baichuan",
    category: "llm",
    defaultEnvKey: "BAICHUAN_API_KEY",
  },
  {
    kind: "yi_01ai",
    label: "零一万物 Yi",
    category: "llm",
    defaultEnvKey: "YI_API_KEY",
  },
  // 国际主流
  { kind: "openai", label: "OpenAI", category: "llm", defaultEnvKey: "OPENAI_API_KEY" },
  { kind: "claude", label: "Claude", category: "llm", defaultEnvKey: "ANTHROPIC_API_KEY" },
  { kind: "anthropic", label: "Anthropic", category: "llm", defaultEnvKey: "ANTHROPIC_API_KEY" },
  { kind: "google_gemini", label: "Google Gemini", category: "llm", defaultEnvKey: "GEMINI_API_KEY" },
  { kind: "google_vertex", label: "Google Vertex AI", category: "llm", defaultEnvKey: "GOOGLE_VERTEX_API_KEY" },
  { kind: "azure_openai", label: "Azure OpenAI", category: "llm", defaultEnvKey: "AZURE_OPENAI_API_KEY" },
  { kind: "aws_bedrock", label: "AWS Bedrock", category: "llm", defaultEnvKey: "AWS_BEARER_TOKEN_BEDROCK" },
  { kind: "xai_grok", label: "xAI Grok", category: "llm", defaultEnvKey: "XAI_API_KEY" },
  { kind: "mistral", label: "Mistral", category: "llm", defaultEnvKey: "MISTRAL_API_KEY" },
  { kind: "groq", label: "Groq", category: "llm", defaultEnvKey: "GROQ_API_KEY" },
  { kind: "together", label: "Together AI", category: "llm", defaultEnvKey: "TOGETHER_API_KEY" },
  { kind: "openrouter", label: "OpenRouter", category: "llm", defaultEnvKey: "OPENROUTER_API_KEY" },
  { kind: "perplexity", label: "Perplexity", category: "llm", defaultEnvKey: "PERPLEXITY_API_KEY" },
  { kind: "ollama", label: "Ollama (本地)", category: "llm", defaultEnvKey: "OLLAMA_API_KEY", baseUrlHint: "http://127.0.0.1:11434/v1" },
  // 编程 AI
  { kind: "github_copilot", label: "GitHub Copilot", category: "code_ai", defaultEnvKey: "GITHUB_TOKEN" },
  { kind: "cursor", label: "Cursor", category: "code_ai", defaultEnvKey: "CURSOR_API_KEY" },
  { kind: "openai_codex", label: "OpenAI Codex", category: "code_ai", defaultEnvKey: "OPENAI_API_KEY" },
  { kind: "claude_code", label: "Claude Code", category: "code_ai", defaultEnvKey: "ANTHROPIC_API_KEY" },
  { kind: "cline", label: "Cline", category: "code_ai", defaultEnvKey: "CLINE_API_KEY" },
  // 搜索
  { kind: "tavily", label: "Tavily Search", category: "search", defaultEnvKey: "TAVILY_API_KEY" },
  { kind: "brave", label: "Brave Search", category: "search", defaultEnvKey: "BRAVE_API_KEY" },
  { kind: "serpapi", label: "SerpAPI", category: "search", defaultEnvKey: "SERPAPI_API_KEY" },
  // 向量
  { kind: "openai_embedding", label: "OpenAI Embeddings", category: "embedding", defaultEnvKey: "OPENAI_API_KEY" },
  { kind: "cohere", label: "Cohere", category: "embedding", defaultEnvKey: "COHERE_API_KEY" },
  { kind: "voyage", label: "Voyage AI", category: "embedding", defaultEnvKey: "VOYAGE_API_KEY" },
  // 自定义
  { kind: "custom", label: "自定义 (Custom Provider)", category: "custom", defaultEnvKey: "" },
];

export const CREDENTIAL_PROVIDER_MAP: Record<CredentialKind, CredentialProviderMeta> =
  Object.fromEntries(CREDENTIAL_PROVIDER_CATALOG.map((item) => [item.kind, item])) as Record<
    CredentialKind,
    CredentialProviderMeta
  >;

export const CREDENTIAL_CATEGORY_LABEL: Record<CredentialCategory, string> = {
  llm: "大模型 (LLM)",
  code_ai: "编程 AI",
  search: "搜索工具",
  embedding: "向量模型",
  custom: "自定义",
};

export const CREDENTIAL_CATEGORY_ORDER: readonly CredentialCategory[] = [
  "llm",
  "code_ai",
  "search",
  "embedding",
  "custom",
];

export type InferredProviderProtocol = "openai_compatible" | "anthropic" | "gemini" | "custom";

/** Maps a credential kind string to the matching LLM provider protocol. */
export function inferProviderProtocol(kind: string): InferredProviderProtocol {
  if (kind === "anthropic" || kind === "claude" || kind === "claude_code") {
    return "anthropic";
  }
  if (kind === "google_gemini" || kind === "google_vertex" || kind === "gemini" || kind === "google") {
    return "gemini";
  }
  if (kind === "custom") {
    return "custom";
  }
  return "openai_compatible";
}

export interface AgentCredential {
  /** 凭证 ID (per-agent 唯一). */
  id: string;
  /** 凭证种类. */
  kind: CredentialKind;
  /** 凭证分类. */
  category: CredentialCategory;
  /** 显示名 (per agent 私有). */
  displayName: string;
  /** 环境变量 key 名 (e.g. "OPENAI_API_KEY"). */
  envKey: string;
  /** 是否激活 (per-agent 启用/禁用). */
  active: boolean;
  /** 创建时间 (epoch ms). */
  createdAt: number;
  /** 最近使用时间 (epoch ms). */
  lastUsedAt: number | null;
}

export interface AgentCredentialCreateInput {
  kind: CredentialKind;
  displayName: string;
  envKey: string;
}

export interface AgentCredentialUpdateInput {
  displayName?: string;
  envKey?: string;
  active?: boolean;
}

/** Agent ID (per SA-XX 或 SA-10). */
export type AgentId =
  | "SA-01"
  | "SA-02"
  | "SA-03"
  | "SA-04"
  | "SA-05"
  | "SA-06"
  | "SA-07"
  | "SA-08"
  | "SA-09"
  | "SA-10";

export const ALL_AGENT_IDS: AgentId[] = [
  "SA-01", "SA-02", "SA-03", "SA-04", "SA-05",
  "SA-06", "SA-07", "SA-08", "SA-09", "SA-10",
];

/** 凭证种类 → 分类映射. */
export function credentialCategory(kind: CredentialKind): CredentialCategory {
  return CREDENTIAL_PROVIDER_MAP[kind]?.category ?? "custom";
}

/** Converts internal agent-kind identifiers into recognizable provider/model labels. */
export function agentKindDisplayLabel(kind: string): string {
  switch (kind) {
    case "claude-sonnet":
      return "Claude Sonnet";
    case "gpt-4o":
      return "GPT-4o";
    case "codex":
      return "Codex";
    case "internal-vibe-coder":
      return "Built-in Code Agent";
    case "gemini-2":
      return "Gemini";
    case "minimax-v1":
      return "MiniMax";
    default:
      return "Custom Agent";
  }
}
