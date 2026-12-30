// SPDX-License-Identifier: MIT OR Apache-2.0

import type { Project, WorkItem } from "@/types/ids";
import { searchSimilarWorkItems } from "./vectorRagEngine";

export interface StarQlAst {
  project?: string;
  status?: string[];
  priority?: string[];
  assignee?: string;
  branch?: string;
  kind?: string[];
  label?: string;
  textTerms: string[];
}

/**
 * Parses a Jira-inspired STAR-QL query string such as:
 *   `project:A2A status:blocked,review priority:p0,p1 assignee:bot-1 oauth`
 */
export function parseStarQl(raw: string): StarQlAst {
  const ast: StarQlAst = { textTerms: [] };
  const tokens = raw.trim().split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    const colon = tok.indexOf(":");
    if (colon > 0 && colon < tok.length - 1) {
      const key = tok.slice(0, colon).toLowerCase();
      const val = tok.slice(colon + 1).trim();
      const list = val
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      if (key === "project" || key === "prj") ast.project = val.toLowerCase();
      else if (key === "status" || key === "st") ast.status = list;
      else if (key === "priority" || key === "p") ast.priority = list;
      else if (key === "assignee" || key === "owner") ast.assignee = val.toLowerCase().replace(/^@/, "");
      else if (key === "branch" || key === "br") ast.branch = val.toLowerCase();
      else if (key === "kind" || key === "type") ast.kind = list;
      else if (key === "label" || key === "tag") ast.label = val.toLowerCase();
      else ast.textTerms.push(tok.toLowerCase());
    } else {
      ast.textTerms.push(tok.toLowerCase());
    }
  }
  return ast;
}

/** Filters WorkItems deterministically using a STAR-QL query. */
export function filterWorkItemsByStarQl(
  workItems: readonly WorkItem[],
  query: string,
  projects: readonly Pick<Project, "id" | "key" | "name">[] = [],
): WorkItem[] {
  const trimmed = query.trim();
  if (!trimmed) return [...workItems];

  // Semantic vector search mode: `~oauth token` or `semantic:oauth token`
  if (trimmed.startsWith("~") || trimmed.toLowerCase().startsWith("semantic:")) {
    const semanticQuery = trimmed.startsWith("~")
      ? trimmed.slice(1).trim()
      : trimmed.slice("semantic:".length).trim();
    if (!semanticQuery) return [...workItems];
    return searchSimilarWorkItems(semanticQuery, workItems, {
      topK: workItems.length,
      minSimilarity: 0.08,
    }).map((m) => m.item);
  }

  const ast = parseStarQl(trimmed);
  const projectMap = new Map(projects.map((p) => [p.id, p]));

  return workItems.filter((wi) => {
    if (ast.project) {
      const proj = projectMap.get(wi.project_id);
      const matchProj =
        wi.project_id.toLowerCase() === ast.project ||
        wi.key.toLowerCase().startsWith(`${ast.project}-`) ||
        (proj?.key.toLowerCase() === ast.project) ||
        Boolean(proj?.name.toLowerCase().includes(ast.project));
      if (!matchProj) return false;
    }
    if (ast.status && !ast.status.includes(wi.status.toLowerCase())) return false;
    if (ast.priority && !ast.priority.includes(wi.priority.toLowerCase())) return false;
    if (ast.kind && !ast.kind.includes(wi.kind.toLowerCase())) return false;
    if (ast.assignee) {
      const asg = (wi.assignee_id ?? "").toLowerCase();
      if (!asg.includes(ast.assignee)) return false;
    }
    if (ast.branch) {
      const br = (wi.branch_name ?? "").toLowerCase();
      if (!br.includes(ast.branch)) return false;
    }
    if (ast.label) {
      if (!wi.labels.some((l) => l.toLowerCase().includes(ast.label!))) return false;
    }
    for (const term of ast.textTerms) {
      const haystack = `${wi.key} ${wi.title} ${wi.description ?? ""} ${wi.branch_name ?? ""} ${wi.labels.join(" ")}`.toLowerCase();
      if (!haystack.includes(term)) return false;
    }
    return true;
  });
}
