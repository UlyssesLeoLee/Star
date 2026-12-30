export interface A2aSkillSpec {
  id: string;
  name: string;
  description: string;
  tags: string[];
}

export interface A2aAgentCard {
  name: string;
  description: string;
  url: string;
  version: string;
  protocolVersion: string;
  capabilities: {
    streaming: boolean;
    pushNotifications: boolean;
    stateTransitionHistory: boolean;
  };
  defaultInputModes: string[];
  defaultOutputModes: string[];
  skills: A2aSkillSpec[];
}

export type A2aTaskStatus = "submitted" | "working" | "completed" | "failed" | "canceled";

export interface A2aMessagePart {
  type: "text" | "data";
  text?: string;
  data?: Record<string, unknown>;
}

export interface A2aArtifact {
  name: string;
  description: string;
  parts: A2aMessagePart[];
}

export interface A2aTaskRecord {
  id: string;
  tenantId: string;
  actorId: string;
  fromAgentId: string;
  toAgentId: string;
  skillId: string;
  status: A2aTaskStatus;
  prompt: string;
  artifacts: A2aArtifact[];
  history: Array<{ at: string; status: A2aTaskStatus; note: string }>;
  createdAt: string;
  updatedAt: string;
}

export const STAR_A2A_AGENT_CARD: A2aAgentCard = {
  name: "STAR A2A Office Agent",
  description:
    "Contract-driven Office & Engineering A2A Agent supporting Writer, Calc, Deck, and PM Task Card handoffs.",
  url: "/api/a2a/tasks",
  version: "1.0.0",
  protocolVersion: "0.2.1",
  capabilities: {
    streaming: false,
    pushNotifications: false,
    stateTransitionHistory: true,
  },
  defaultInputModes: ["text/plain", "application/json"],
  defaultOutputModes: ["text/markdown", "application/json"],
  skills: [
    {
      id: "office_writer",
      name: "Office Writer 文档起草与结构化",
      description: "根据需求或上下文自动生成结构化 Markdown 文档与检查清单",
      tags: ["office", "writer", "markdown", "docs"],
    },
    {
      id: "office_calc",
      name: "Office Calc 表格建模与公式计算",
      description: "生成带 SUM/AVG 等公式的预算、排期或指标矩阵",
      tags: ["office", "calc", "spreadsheet", "formula"],
    },
    {
      id: "office_deck",
      name: "Office Deck 演示文稿生成",
      description: "提炼多页幻灯片结构、要点与讲者备注",
      tags: ["office", "deck", "slides", "presentation"],
    },
    {
      id: "a2a_handoff_to_pm",
      name: "A2A 任务交接与看板同步",
      description: "将 Office 产出交接给执行 Agent 并生成 STAR 任务卡与分支",
      tags: ["a2a", "pm", "kanban", "langgraph"],
    },
  ],
};

export function executeLocalA2aOfficeSkill(params: {
  skillId: string;
  prompt: string;
  fromAgentId: string;
  toAgentId: string;
}): A2aArtifact[] {
  const { skillId, prompt, fromAgentId, toAgentId } = params;
  const cleanPrompt = prompt.trim() || "STAR A2A 办公协同任务";

  if (skillId === "office_calc") {
    return [
      {
        name: "A2A Calc 预算与排期表",
        description: `由 ${fromAgentId} → ${toAgentId} 协同生成的公式化表格`,
        parts: [
          {
            type: "data",
            data: {
              kind: "calc",
              title: `A2A 表格 · ${cleanPrompt.slice(0, 28)}`,
              cells: {
                A1: "工作项",
                B1: "预估工时(h)",
                C1: "单价",
                D1: "小计",
                A2: "需求与文档 (Writer)",
                B2: "8",
                C2: "100",
                D2: "=B2*C2",
                A3: "数据建模 (Calc)",
                B3: "12",
                C3: "100",
                D3: "=B3*C3",
                A4: "A2A 联调测试",
                B4: "10",
                C4: "120",
                D4: "=B4*C4",
                A5: "总计",
                B5: "=SUM(B2:B4)",
                D5: "=SUM(D2:D4)",
              },
            },
          },
        ],
      },
    ];
  }

  if (skillId === "office_deck") {
    return [
      {
        name: "A2A Deck 演示文稿",
        description: `由 ${fromAgentId} → ${toAgentId} 协同生成的幻灯片`,
        parts: [
          {
            type: "data",
            data: {
              kind: "deck",
              title: `A2A 汇报 · ${cleanPrompt.slice(0, 28)}`,
              slides: [
                {
                  id: "a2a-sl-1",
                  title: cleanPrompt.slice(0, 40),
                  bullets: [
                    `发起 Agent: ${fromAgentId} → 执行 Agent: ${toAgentId}`,
                    "目标: 通过 STAR A2A 协议实现办公与研发一体化交付",
                  ],
                  notes: "概述本次 A2A 协同的背景与目标",
                },
                {
                  id: "a2a-sl-2",
                  title: "核心能力与验收标准",
                  bullets: [
                    "Writer 结构化文档 + Calc 公式网格 + Deck 演示放映",
                    "A2A 标准化 Agent Card 与任务状态机（submitted → working → completed）",
                    "一键转入 STAR 看板触发 LangGraph + RAG 自动执行",
                  ],
                  notes: "强调端到端可追溯与测试覆盖",
                },
              ],
            },
          },
        ],
      },
    ];
  }

  return [
    {
      name: "A2A Writer 协同文档",
      description: `由 ${fromAgentId} → ${toAgentId} 协同起草的 Markdown 文档`,
      parts: [
        {
          type: "data",
          data: {
            kind: "writer",
            title: `A2A 文档 · ${cleanPrompt.slice(0, 28)}`,
            content: [
              `# ${cleanPrompt}`,
              "",
              `> A2A 协同链路：\`${fromAgentId}\` → \`${toAgentId}\` · 技能：\`${skillId}\``,
              "",
              "## 1. 目标与范围",
              "- 覆盖文档（Writer）、电子表格（Calc）与演示文稿（Deck）核心办公能力。",
              "- 通过标准 A2A 协议实现多 Agent 之间的结构化任务委托与产物回传。",
              "",
              "## 2. 执行计划与验收项",
              "- [x] 发布 A2A Agent Card 能力描述",
              "- [ ] 完成文档/表格/演示协同产物审阅",
              "- [ ] 一键同步为 STAR 看板任务卡并绑定特性分支",
            ].join("\n"),
          },
        },
      ],
    },
  ];
}
