//! Local MCP prompt templates. They provide guidance and never execute tools.
//!
//! The prompt argument descriptors follow MCP 2026-07-28: name, description,
//! and required. Validation of value types stays local to prompts/get.

// @cypher schema=1 source_sha256=17906ea0a4c3da3a12bb11c8912fbc228a9155ef4022e4371d892d2dbf68e8c8
// MERGE (self:File {path:"crates/star-mcp/src/prompts.rs"})
// MERGE (handler:Symbol {id:"crates/star-mcp/src/prompts.rs::PromptsHandler", kind:"struct"})
// MERGE (list:Symbol {id:"crates/star-mcp/src/prompts.rs::PromptsHandler.list", kind:"method"})
// MERGE (get:Symbol {id:"crates/star-mcp/src/prompts.rs::PromptsHandler.get", kind:"method"})
// MERGE (getSubmit:Symbol {id:"crates/star-mcp/src/prompts.rs::PromptsHandler.get_submit", kind:"method"})
// MERGE (getReview:Symbol {id:"crates/star-mcp/src/prompts.rs::PromptsHandler.get_review", kind:"method"})
// MERGE (getContext:Symbol {id:"crates/star-mcp/src/prompts.rs::PromptsHandler.get_context", kind:"method"})
// MERGE (getWorkflow:Symbol {id:"crates/star-mcp/src/prompts.rs::PromptsHandler.get_workflow", kind:"method"})
// MERGE (getDebug:Symbol {id:"crates/star-mcp/src/prompts.rs::PromptsHandler.get_debug", kind:"method"})
// MERGE (listRpc:Symbol {id:"crates/star-mcp/src/prompts.rs::handle_prompts_list", kind:"function"})
// MERGE (getRpc:Symbol {id:"crates/star-mcp/src/prompts.rs::handle_prompts_get", kind:"function"})
// MERGE (tests:Symbol {id:"crates/star-mcp/src/prompts.rs::tests", kind:"module"})
// MERGE (booleanOptionsTest:Symbol {id:"crates/star-mcp/src/prompts.rs::tests::false_boolean_options_disable_validation_and_trace_guidance", kind:"function"})
// MERGE (listEndpoint:Endpoint {id:"MCP prompts/list"})
// MERGE (getEndpoint:Endpoint {id:"MCP prompts/get"})
// MERGE (self)-[:DEFINES]->(handler)
// MERGE (self)-[:DEFINES]->(list)
// MERGE (self)-[:DEFINES]->(get)
// MERGE (self)-[:DEFINES]->(getSubmit)
// MERGE (self)-[:DEFINES]->(getReview)
// MERGE (self)-[:DEFINES]->(getContext)
// MERGE (self)-[:DEFINES]->(getWorkflow)
// MERGE (self)-[:DEFINES]->(getDebug)
// MERGE (self)-[:DEFINES]->(listRpc)
// MERGE (self)-[:DEFINES]->(getRpc)
// MERGE (self)-[:DEFINES]->(tests)
// MERGE (self)-[:DEFINES]->(booleanOptionsTest)
// MERGE (listRpc)-[:CALLS]->(list)
// MERGE (getRpc)-[:CALLS]->(get)
// MERGE (get)-[:CALLS]->(getSubmit)
// MERGE (get)-[:CALLS]->(getReview)
// MERGE (get)-[:CALLS]->(getContext)
// MERGE (get)-[:CALLS]->(getWorkflow)
// MERGE (get)-[:CALLS]->(getDebug)
// MERGE (listRpc)-[:HANDLES]->(listEndpoint)
// MERGE (getRpc)-[:HANDLES]->(getEndpoint)
// MERGE (booleanOptionsTest)-[:TESTS]->(get)
// MERGE (tests)-[:TESTS]->(list)
// MERGE (tests)-[:TESTS]->(get)
// MERGE (self)-[:IMPORTS]->(:ExternalService {name:"serde_json"})
// MERGE (self)-[:IMPORTS]->(:File {path:"crates/star-mcp/src/error.rs"})
// MERGE (self)-[:IMPORTS]->(:File {path:"crates/star-mcp/src/transport.rs"})
// @endcypher

use serde_json::{json, Value};

use crate::error::{error_code, ErrorSourceKind, McpError};
use crate::transport::{JsonRpcError, JsonRpcErrorBody, JsonRpcRequest, JsonRpcSuccess};

#[allow(unreachable_pub)]
#[derive(Debug, Default, Clone)]
pub struct PromptsHandler;

#[allow(unreachable_pub)]
impl PromptsHandler {
    pub fn new() -> Self {
        Self
    }

    /// List the local prompt templates and MCP-compatible argument descriptors.
    #[allow(dead_code)]
    pub fn list(&self) -> Vec<Value> {
        vec![
            prompt_descriptor(
                "submit",
                "Prepare a submission checklist for a worktree.",
                &[
                    ("worktree_id", "Target worktree identifier.", true),
                    (
                        "force",
                        "Whether the caller requests the force path.",
                        false,
                    ),
                    (
                        "include_validation",
                        "Whether to include validation steps.",
                        false,
                    ),
                ],
            ),
            prompt_descriptor(
                "review",
                "Prepare a code review request checklist.",
                &[
                    ("mr_id", "Merge request identifier.", true),
                    ("reviewers", "Optional reviewer handles.", false),
                    ("depth", "Review depth: shallow, normal, or deep.", false),
                ],
            ),
            prompt_descriptor(
                "context",
                "Plan a bounded context collection from a root node.",
                &[
                    (
                        "root_node",
                        "Root node reference for context collection.",
                        true,
                    ),
                    (
                        "depth",
                        "Traversal depth from zero through five; defaults to two.",
                        false,
                    ),
                    (
                        "relations",
                        "Optional list of relation names to include.",
                        false,
                    ),
                ],
            ),
            prompt_descriptor(
                "workflow",
                "Prepare a neutral capability fallback plan for the current environment.",
                &[
                    (
                        "current_level",
                        "Current capability level, from one through four.",
                        true,
                    ),
                    (
                        "capability_missing",
                        "Missing capability: mcp_client, cli_binary, http_client, or git.",
                        true,
                    ),
                    ("ide", "Optional IDE or environment identifier.", false),
                ],
            ),
            prompt_descriptor(
                "debug",
                "Prepare evidence-based troubleshooting guidance for an error.",
                &[
                    ("error_code", "SCREAMING_SNAKE_CASE error code.", true),
                    (
                        "retry_count",
                        "Non-negative retry count; defaults to zero.",
                        false,
                    ),
                    (
                        "include_trace",
                        "Whether supplied trace context may be included.",
                        false,
                    ),
                ],
            ),
        ]
    }

    /// Render guidance only. This function does not dispatch tools or perform side effects.
    #[allow(dead_code)]
    pub async fn get(&self, name: &str, arguments: &Value) -> Result<Value, McpError> {
        match name {
            "submit" => self.get_submit(arguments),
            "review" => self.get_review(arguments),
            "context" => self.get_context(arguments),
            "workflow" => self.get_workflow(arguments),
            "debug" => self.get_debug(arguments),
            other => Err(McpError::new(
                error_code::PROMPT_NOT_FOUND,
                format!("unknown prompt: '{other}' (available: submit, review, context, workflow, debug)"),
                "mcp",
                ErrorSourceKind::UserInput,
                false,
                Some("call prompts/list to enumerate available prompts".to_string()),
            )),
        }
    }

    fn get_submit(&self, args: &Value) -> Result<Value, McpError> {
        let worktree_id = required_string_arg(args, "worktree_id")?;
        let force = optional_bool_arg(args, "force")?.unwrap_or(false);
        let include_validation = optional_bool_arg(args, "include_validation")?.unwrap_or(true);
        let validation_guidance = if include_validation {
            "按项目要求列出需要执行的验证，并记录实际运行的检查与证据。"
        } else {
            "不要生成验证清单，也不要暗示验证已运行或相关要求已豁免。"
        };
        let description = format!("Submission preparation guidance for worktree '{worktree_id}'");
        let user_text = format!(
            "请为 worktree '{worktree_id}' 准备提交检查清单。\n\n\
             - force 请求：{force}。这不会覆盖当前授权、策略或强制验证门。\n\
             - include_validation：{include_validation}。{validation_guidance}\n\
             - 汇总待检查的变更、提交说明和任何缺少的证据。\n\
             - 提交、创建合并请求或通知评审前，先确认调用方授权，并在执行后核对真实回执。\n\n\
             此模板只提供指导；它没有调用工具，也不表示提交或验证已经发生。"
        );
        Ok(prompt_messages(&description, &user_text))
    }

    fn get_review(&self, args: &Value) -> Result<Value, McpError> {
        let mr_id = required_string_arg(args, "mr_id")?;
        let reviewers = optional_string_array_arg(args, "reviewers")?;
        let depth = optional_enum_arg(args, "depth", &["shallow", "normal", "deep"])?
            .unwrap_or_else(|| "normal".to_string());
        let reviewer_text = if reviewers.is_empty() {
            "未指定（由调用方按当前策略决定）".to_string()
        } else {
            reviewers.join(", ")
        };
        let description = format!("Review request preparation guidance for '{mr_id}'");
        let user_text = format!(
            "请准备 MR '{mr_id}' 的 review 请求草案。\n\n\
             - 指定 reviewers：{reviewer_text}\n\
             - 期望深度：{depth}\n\
             - 在获得授权后核对 MR 状态、变更范围和适用的评审政策。\n\
             - 草案应列出需要评审的风险与问题；实际请求和评审结果须以执行回执为准。\n\n\
             此模板只提供指导；它没有读取 MR、联系评审者或提交 review 请求。"
        );
        Ok(prompt_messages(&description, &user_text))
    }

    fn get_context(&self, args: &Value) -> Result<Value, McpError> {
        let root_node = required_string_arg(args, "root_node")?;
        let depth = optional_u64_arg(args, "depth", 5)?.unwrap_or(2);
        let relations = optional_string_array_arg(args, "relations")?;
        let relation_text = if relations.is_empty() {
            "使用调用方授权范围内的默认关系".to_string()
        } else {
            relations.join(", ")
        };
        let description = format!("Bounded context collection guidance from '{root_node}'");
        let user_text = format!(
            "请从根节点 '{root_node}' 规划上下文收集。\n\n\
             - 最大遍历深度：{depth}\n\
             - 关系筛选：{relation_text}\n\
             - 仅在存在已授权且可用的读取工具时取回数据；保留来源引用，并说明缺失或未验证的部分。\n\
             - 不要从节点名称推断不存在的事实，也不要把计划当作已读取的上下文。\n\n\
             此模板只提供指导；它没有读取资源或查询 owner。"
        );
        Ok(prompt_messages(&description, &user_text))
    }

    fn get_workflow(&self, args: &Value) -> Result<Value, McpError> {
        let current_level = required_u64_arg(args, "current_level", 1, 4)?;
        let capability_missing = required_enum_arg(
            args,
            "capability_missing",
            &["mcp_client", "cli_binary", "http_client", "git"],
        )?;
        let ide = optional_string_arg(args, "ide")?.unwrap_or_else(|| "未指定".to_string());
        let description = format!("Capability fallback guidance for level {current_level}");
        let user_text = format!(
            "请根据当前环境整理能力降级建议。\n\n\
             - 当前能力 Level：{current_level}\n\
             - 缺失能力：{capability_missing}\n\
             - 环境标识：{ide}\n\
             - 先核验已配置能力与策略，再提出下一步可行选项；需要切换执行方式时请先征求调用方确认。\n\
             - 不要将建议说成已验证的环境状态，也不要推断 Star 领域或组织归属。\n\n\
             此模板只提供指导；它没有检测 IDE、运行 fallback 或调用工具。"
        );
        Ok(prompt_messages(&description, &user_text))
    }

    fn get_debug(&self, args: &Value) -> Result<Value, McpError> {
        let error_code = required_error_code_arg(args, "error_code")?;
        let retry_count = optional_u64_arg(args, "retry_count", u64::MAX)?.unwrap_or(0);
        let include_trace = optional_bool_arg(args, "include_trace")?.unwrap_or(false);
        let trace_guidance = if include_trace {
            "仅在调用方提供且当前授权允许时纳入 trace 信息。"
        } else {
            "即使调用方提供 trace，也必须省略；不要读取或披露 trace 信息。"
        };
        let description = format!("Evidence-based troubleshooting guidance for '{error_code}'");
        let user_text = format!(
            "请基于错误证据整理排查步骤。\n\n\
             - 错误码：{error_code}\n\
             - 已重试次数：{retry_count}\n\
             - include_trace：{include_trace}。{trace_guidance}\n\
             - 检查错误的 source、retriable 状态和恢复提示；不确定时保留未知，不要自动重试或泄露敏感日志。\n\n\
             此模板只提供指导；它没有读取日志、检查运行状态或触发重试。"
        );
        Ok(prompt_messages(&description, &user_text))
    }
}

fn prompt_descriptor(name: &str, description: &str, args: &[(&str, &str, bool)]) -> Value {
    let arguments: Vec<Value> = args
        .iter()
        .map(|(arg_name, arg_description, required)| {
            json!({
                "name": arg_name,
                "description": arg_description,
                "required": required,
            })
        })
        .collect();
    json!({ "name": name, "description": description, "arguments": arguments })
}

fn prompt_messages(description: &str, user_text: &str) -> Value {
    json!({
        "description": description,
        "messages": [{
            "role": "user",
            "content": { "type": "text", "text": user_text }
        }]
    })
}

fn required_string_arg(args: &Value, name: &str) -> Result<String, McpError> {
    match args.get(name) {
        None | Some(Value::Null) => Err(McpError::new(
            error_code::PROMPT_ARG_MISSING,
            format!("missing required argument '{name}' (non-empty string)"),
            "mcp",
            ErrorSourceKind::UserInput,
            false,
            Some(format!("provide {name}=<non-empty string> in arguments")),
        )),
        Some(Value::String(value)) if !value.trim().is_empty() => Ok(value.trim().to_string()),
        Some(_) => Err(invalid_argument(name, "a non-empty string")),
    }
}

fn optional_string_arg(args: &Value, name: &str) -> Result<Option<String>, McpError> {
    match args.get(name) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::String(value)) if !value.trim().is_empty() => {
            Ok(Some(value.trim().to_string()))
        }
        Some(_) => Err(invalid_argument(name, "a non-empty string")),
    }
}

fn optional_bool_arg(args: &Value, name: &str) -> Result<Option<bool>, McpError> {
    match args.get(name) {
        None | Some(Value::Null) => Ok(None),
        Some(Value::Bool(value)) => Ok(Some(*value)),
        Some(_) => Err(invalid_argument(name, "a boolean")),
    }
}

fn optional_string_array_arg(args: &Value, name: &str) -> Result<Vec<String>, McpError> {
    match args.get(name) {
        None | Some(Value::Null) => Ok(Vec::new()),
        Some(Value::Array(values)) => values
            .iter()
            .map(|value| match value.as_str() {
                Some(text) if !text.trim().is_empty() => Ok(text.trim().to_string()),
                _ => Err(invalid_argument(name, "an array of non-empty strings")),
            })
            .collect(),
        Some(_) => Err(invalid_argument(name, "an array of non-empty strings")),
    }
}

fn required_enum_arg(args: &Value, name: &str, allowed: &[&str]) -> Result<String, McpError> {
    let value = required_string_arg(args, name)?;
    if allowed.contains(&value.as_str()) {
        Ok(value)
    } else {
        Err(invalid_argument(
            name,
            &format!("one of {}", allowed.join(", ")),
        ))
    }
}

fn optional_enum_arg(
    args: &Value,
    name: &str,
    allowed: &[&str],
) -> Result<Option<String>, McpError> {
    match optional_string_arg(args, name)? {
        None => Ok(None),
        Some(value) if allowed.contains(&value.as_str()) => Ok(Some(value)),
        Some(_) => Err(invalid_argument(
            name,
            &format!("one of {}", allowed.join(", ")),
        )),
    }
}

fn required_u64_arg(args: &Value, name: &str, min: u64, max: u64) -> Result<u64, McpError> {
    let value = match args.get(name) {
        None | Some(Value::Null) => {
            return Err(McpError::new(
                error_code::PROMPT_ARG_MISSING,
                format!("missing required argument '{name}' (integer)"),
                "mcp",
                ErrorSourceKind::UserInput,
                false,
                Some(format!(
                    "provide {name} as an integer from {min} through {max}"
                )),
            ));
        }
        Some(value) => value
            .as_u64()
            .ok_or_else(|| invalid_argument(name, "a non-negative integer"))?,
    };
    if (min..=max).contains(&value) {
        Ok(value)
    } else {
        Err(invalid_argument(
            name,
            &format!("an integer from {min} through {max}"),
        ))
    }
}

fn optional_u64_arg(args: &Value, name: &str, max: u64) -> Result<Option<u64>, McpError> {
    match args.get(name) {
        None | Some(Value::Null) => Ok(None),
        Some(value) => {
            let parsed = value
                .as_u64()
                .ok_or_else(|| invalid_argument(name, "a non-negative integer"))?;
            if parsed <= max {
                Ok(Some(parsed))
            } else {
                Err(invalid_argument(
                    name,
                    &format!("an integer no greater than {max}"),
                ))
            }
        }
    }
}

fn required_error_code_arg(args: &Value, name: &str) -> Result<String, McpError> {
    let value = required_string_arg(args, name)?;
    let valid = value
        .bytes()
        .all(|byte| byte.is_ascii_uppercase() || byte.is_ascii_digit() || byte == b'_')
        && value.bytes().any(|byte| byte.is_ascii_uppercase());
    if valid {
        Ok(value)
    } else {
        Err(invalid_argument(name, "a SCREAMING_SNAKE_CASE error code"))
    }
}

fn invalid_argument(name: &str, expected: &str) -> McpError {
    McpError::new(
        error_code::USER_INPUT,
        format!("invalid prompt argument '{name}': expected {expected}"),
        "mcp",
        ErrorSourceKind::UserInput,
        false,
        Some(format!("provide {name} as {expected}")),
    )
}

pub(crate) fn handle_prompts_list(req: &JsonRpcRequest) -> Result<JsonRpcSuccess, JsonRpcError> {
    let prompts = PromptsHandler::new().list();
    Ok(JsonRpcSuccess {
        jsonrpc: "2.0",
        id: req.id.clone(),
        result: json!({ "prompts": prompts }),
    })
}

pub(crate) async fn handle_prompts_get(
    req: &JsonRpcRequest,
) -> Result<JsonRpcSuccess, JsonRpcError> {
    let name = req
        .params
        .get("name")
        .and_then(Value::as_str)
        .ok_or_else(|| JsonRpcError {
            jsonrpc: "2.0",
            id: req.id.clone(),
            error: JsonRpcErrorBody {
                code: crate::transport::error_code::INVALID_PARAMS,
                message: "missing 'name' in params".to_string(),
                data: None,
            },
        })?;
    let arguments = req
        .params
        .get("arguments")
        .cloned()
        .unwrap_or_else(|| json!({}));
    match PromptsHandler::new().get(name, &arguments).await {
        Ok(result) => Ok(JsonRpcSuccess {
            jsonrpc: "2.0",
            id: req.id.clone(),
            result,
        }),
        Err(error) => Err(JsonRpcError {
            jsonrpc: "2.0",
            id: req.id.clone(),
            error: JsonRpcErrorBody {
                code: crate::transport::error_code::INVALID_PARAMS,
                message: error.to_string(),
                data: serde_json::to_value(&error).ok(),
            },
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn arguments(prompt: &str) -> Value {
        match prompt {
            "submit" => json!({ "worktree_id": "wt-1" }),
            "review" => json!({ "mr_id": "mr-1" }),
            "context" => json!({ "root_node": "worktree:wt-1" }),
            "workflow" => json!({ "current_level": 2, "capability_missing": "git" }),
            "debug" => json!({ "error_code": "RESOURCE_NOT_FOUND" }),
            _ => json!({}),
        }
    }

    #[test]
    fn list_uses_the_current_argument_contract_without_type_fields() {
        let prompts = PromptsHandler::new().list();
        let expected = [
            (
                "submit",
                vec![
                    ("worktree_id", true),
                    ("force", false),
                    ("include_validation", false),
                ],
            ),
            (
                "review",
                vec![("mr_id", true), ("reviewers", false), ("depth", false)],
            ),
            (
                "context",
                vec![("root_node", true), ("depth", false), ("relations", false)],
            ),
            (
                "workflow",
                vec![
                    ("current_level", true),
                    ("capability_missing", true),
                    ("ide", false),
                ],
            ),
            (
                "debug",
                vec![
                    ("error_code", true),
                    ("retry_count", false),
                    ("include_trace", false),
                ],
            ),
        ];
        assert_eq!(prompts.len(), expected.len());
        for (prompt, (name, expected_args)) in prompts.iter().zip(expected) {
            assert_eq!(prompt["name"], name);
            let args = prompt["arguments"].as_array().unwrap();
            assert_eq!(args.len(), expected_args.len());
            for (arg, (expected_name, required)) in args.iter().zip(expected_args) {
                assert_eq!(arg.as_object().unwrap().len(), 3);
                assert_eq!(arg["name"], expected_name);
                assert!(!arg["description"].as_str().unwrap().is_empty());
                assert_eq!(arg["required"], required);
                assert!(arg.get("type").is_none());
            }
        }
    }

    #[tokio::test]
    async fn prompts_render_guidance_without_claiming_execution() {
        let handler = PromptsHandler::new();
        for name in ["submit", "review", "context", "workflow", "debug"] {
            let result = handler.get(name, &arguments(name)).await.unwrap();
            let messages = result["messages"].as_array().unwrap();
            assert_eq!(messages.len(), 1);
            assert_eq!(messages[0]["role"], "user");
            let text = messages[0]["content"]["text"].as_str().unwrap();
            assert!(text.contains("此模板只提供指导"), "{name}");
            assert!(!text.contains("_mock"), "{name}");
        }
    }

    #[tokio::test]
    async fn submit_and_review_validate_required_and_optional_shapes() {
        let handler = PromptsHandler::new();
        assert_eq!(
            handler.get("submit", &json!({})).await.unwrap_err().code,
            error_code::PROMPT_ARG_MISSING
        );
        assert_eq!(
            handler
                .get("submit", &json!({ "worktree_id": "wt-1", "force": "yes" }))
                .await
                .unwrap_err()
                .code,
            error_code::USER_INPUT
        );
        assert_eq!(
            handler
                .get(
                    "review",
                    &json!({ "mr_id": "mr-1", "reviewers": ["ok", 3] })
                )
                .await
                .unwrap_err()
                .code,
            error_code::USER_INPUT
        );
        assert_eq!(
            handler
                .get("review", &json!({ "mr_id": "mr-1", "depth": "extreme" }))
                .await
                .unwrap_err()
                .code,
            error_code::USER_INPUT
        );
        assert!(handler
            .get(
                "review",
                &json!({ "mr_id": "mr-1", "reviewers": ["alice"], "depth": "deep" })
            )
            .await
            .is_ok());
    }

    #[tokio::test]
    async fn false_boolean_options_disable_validation_and_trace_guidance() {
        let handler = PromptsHandler::new();
        let submit = handler
            .get(
                "submit",
                &json!({ "worktree_id": "wt-1", "include_validation": false }),
            )
            .await
            .unwrap();
        let submit_text = submit["messages"][0]["content"]["text"].as_str().unwrap();
        assert!(submit_text.contains("不要生成验证清单"));
        assert!(!submit_text.contains("按项目要求列出需要执行的验证"));

        let debug = handler
            .get(
                "debug",
                &json!({ "error_code": "RESOURCE_NOT_FOUND", "include_trace": false }),
            )
            .await
            .unwrap();
        let debug_text = debug["messages"][0]["content"]["text"].as_str().unwrap();
        assert!(debug_text.contains("即使调用方提供 trace，也必须省略"));
        assert!(!debug_text.contains("只有调用方提供且当前授权允许时才纳入 trace"));
    }

    #[tokio::test]
    async fn context_and_workflow_validate_ranges_and_enums() {
        let handler = PromptsHandler::new();
        assert_eq!(
            handler.get("context", &json!({})).await.unwrap_err().code,
            error_code::PROMPT_ARG_MISSING
        );
        assert_eq!(
            handler
                .get("context", &json!({ "root_node": "issue:1", "depth": 6 }))
                .await
                .unwrap_err()
                .code,
            error_code::USER_INPUT
        );
        assert_eq!(
            handler
                .get(
                    "context",
                    &json!({ "root_node": "issue:1", "relations": ["blocks", 7] })
                )
                .await
                .unwrap_err()
                .code,
            error_code::USER_INPUT
        );
        assert_eq!(
            handler
                .get(
                    "workflow",
                    &json!({ "current_level": "2", "capability_missing": "git" })
                )
                .await
                .unwrap_err()
                .code,
            error_code::USER_INPUT
        );
        assert_eq!(
            handler
                .get(
                    "workflow",
                    &json!({ "current_level": 2, "capability_missing": "database" })
                )
                .await
                .unwrap_err()
                .code,
            error_code::USER_INPUT
        );
        assert!(handler
            .get(
                "workflow",
                &json!({ "current_level": 2, "capability_missing": "git", "ide": "local" })
            )
            .await
            .is_ok());
    }

    #[tokio::test]
    async fn debug_validates_error_code_and_retry_options() {
        let handler = PromptsHandler::new();
        assert_eq!(
            handler.get("debug", &json!({})).await.unwrap_err().code,
            error_code::PROMPT_ARG_MISSING
        );
        assert_eq!(
            handler
                .get("debug", &json!({ "error_code": "lowercase" }))
                .await
                .unwrap_err()
                .code,
            error_code::USER_INPUT
        );
        assert_eq!(
            handler
                .get("debug", &json!({ "error_code": "OK", "retry_count": -1 }))
                .await
                .unwrap_err()
                .code,
            error_code::USER_INPUT
        );
        assert_eq!(
            handler
                .get("debug", &json!({ "error_code": "OK", "include_trace": 1 }))
                .await
                .unwrap_err()
                .code,
            error_code::USER_INPUT
        );
        assert!(handler
            .get(
                "debug",
                &json!({ "error_code": "RESOURCE_NOT_FOUND", "retry_count": 1, "include_trace": true })
            )
            .await
            .is_ok());
    }

    #[tokio::test]
    async fn json_rpc_get_rejects_invalid_arguments_with_error_data() {
        let req = JsonRpcRequest {
            jsonrpc: "2.0".to_string(),
            id: json!(1),
            method: "prompts/get".to_string(),
            params: json!({
                "name": "workflow",
                "arguments": { "current_level": 5, "capability_missing": "git" }
            }),
        };
        let error = handle_prompts_get(&req).await.unwrap_err();
        let data = error.error.data.unwrap();
        assert_eq!(data["code"], error_code::USER_INPUT);
        assert_eq!(data["retriable"], false);
    }
}
