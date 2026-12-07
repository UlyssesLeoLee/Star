//! MCP Resources support with fail-closed provider listing and reads.
//!
//! A provider must expose concrete, authorized resource instances before they
//! can be returned by resources/list or read by resources/read. URI templates
//! and the existing fixture handlers are not concrete resources.

// @cypher schema=1 source_sha256=bc10873b947592116208dfd160ca53e18686c3288249767001e296b000ccec21
// MERGE (self:File {path:"crates/star-mcp/src/resources.rs"})
// MERGE (handler:Symbol {id:"crates/star-mcp/src/resources.rs::ResourcesHandler", kind:"struct"})
// MERGE (list:Symbol {id:"crates/star-mcp/src/resources.rs::ResourcesHandler.list", kind:"method"})
// MERGE (read:Symbol {id:"crates/star-mcp/src/resources.rs::ResourcesHandler.read", kind:"method"})
// MERGE (resource:Type {id:"crates/star-mcp/src/resources.rs::Resource"})
// MERGE (dynResource:Type {id:"crates/star-mcp/src/resources.rs::DynResource"})
// MERGE (descriptor:Type {id:"crates/star-mcp/src/resources.rs::ResourceDescriptor"})
// MERGE (parseUri:Symbol {id:"crates/star-mcp/src/resources.rs::parse_uri", kind:"function"})
// MERGE (providerMatches:Symbol {id:"crates/star-mcp/src/resources.rs::provider_matches_descriptor", kind:"function"})
// MERGE (contents:Symbol {id:"crates/star-mcp/src/resources.rs::contents", kind:"function"})
// MERGE (listRpc:Symbol {id:"crates/star-mcp/src/resources.rs::handle_resources_list", kind:"function"})
// MERGE (readRpc:Symbol {id:"crates/star-mcp/src/resources.rs::handle_resources_read", kind:"function"})
// MERGE (tests:Symbol {id:"crates/star-mcp/src/resources.rs::tests", kind:"module"})
// MERGE (providerSchemeTest:Symbol {id:"crates/star-mcp/src/resources.rs::tests::provider_uri_scheme_is_bound_to_its_list_and_read_source", kind:"function"})
// MERGE (listEndpoint:Endpoint {id:"MCP resources/list"})
// MERGE (readEndpoint:Endpoint {id:"MCP resources/read"})
// MERGE (self)-[:DEFINES]->(handler)
// MERGE (self)-[:DEFINES]->(resource)
// MERGE (self)-[:DEFINES]->(dynResource)
// MERGE (self)-[:DEFINES]->(descriptor)
// MERGE (self)-[:DEFINES]->(parseUri)
// MERGE (self)-[:DEFINES]->(providerMatches)
// MERGE (self)-[:DEFINES]->(contents)
// MERGE (self)-[:DEFINES]->(list)
// MERGE (self)-[:DEFINES]->(read)
// MERGE (self)-[:DEFINES]->(listRpc)
// MERGE (self)-[:DEFINES]->(readRpc)
// MERGE (self)-[:DEFINES]->(tests)
// MERGE (self)-[:DEFINES]->(providerSchemeTest)
// MERGE (list)-[:USES_TYPE]->(dynResource)
// MERGE (list)-[:USES_TYPE]->(descriptor)
// MERGE (list)-[:CALLS]->(providerMatches)
// MERGE (read)-[:CALLS]->(parseUri)
// MERGE (read)-[:CALLS]->(contents)
// MERGE (read)-[:CALLS]->(providerMatches)
// MERGE (read)-[:USES_TYPE]->(dynResource)
// MERGE (listRpc)-[:CALLS]->(list)
// MERGE (listRpc)-[:HANDLES]->(listEndpoint)
// MERGE (readRpc)-[:CALLS]->(read)
// MERGE (readRpc)-[:HANDLES]->(readEndpoint)
// MERGE (tests)-[:TESTS]->(list)
// MERGE (tests)-[:TESTS]->(read)
// MERGE (tests)-[:TESTS]->(listRpc)
// MERGE (tests)-[:TESTS]->(readRpc)
// MERGE (providerSchemeTest)-[:TESTS]->(list)
// MERGE (providerSchemeTest)-[:TESTS]->(read)
// MERGE (self)-[:IMPORTS]->(:ExternalService {name:"async_trait"})
// MERGE (self)-[:IMPORTS]->(:ExternalService {name:"serde"})
// MERGE (self)-[:IMPORTS]->(:ExternalService {name:"serde_json"})
// MERGE (self)-[:IMPORTS]->(:File {path:"crates/star-mcp/src/error.rs"})
// MERGE (self)-[:IMPORTS]->(:File {path:"crates/star-mcp/src/transport.rs"})
// MERGE (listRpc)-[:CALLS]->(:Symbol {id:"crates/star-mcp/src/handlers/mod.rs::all_domain_handlers", kind:"function"})
// MERGE (readRpc)-[:CALLS]->(:Symbol {id:"crates/star-mcp/src/handlers/mod.rs::all_domain_handlers", kind:"function"})
// @endcypher

use async_trait::async_trait;
use serde::Serialize;
use serde_json::{json, Value};

use crate::error::{error_code, ErrorSourceKind, McpError};
use crate::transport::{JsonRpcError, JsonRpcErrorBody, JsonRpcRequest, JsonRpcSuccess};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ResourceDescriptor {
    pub(crate) uri: String,
    pub(crate) name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) description: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub(crate) mime_type: Option<String>,
}

#[allow(unreachable_pub)]
#[allow(dead_code)]
#[derive(Debug, thiserror::Error)]
pub(crate) enum ResourceError {
    #[error("not found: {0}")]
    NotFound(String),
    #[error("invalid URI: {0}")]
    InvalidUri(String),
    #[error("permission denied: {0}")]
    PermissionDenied(String),
    #[error("serialize error: {0}")]
    Serialize(String),
    #[error("internal error: {0}")]
    Internal(String),
}

/// Typed resource provider.
///
/// Implementations must list only concrete URIs visible under the current
/// owner authorization. The empty default deliberately keeps legacy fixture
/// handlers out of the MCP Resources surface.
#[allow(unreachable_pub)]
#[async_trait]
pub(crate) trait Resource: Send + Sync {
    type Data: Serialize + Send + Sync;

    fn uri_pattern(&self) -> &str;

    #[allow(dead_code)]
    fn cache_ttl_sec(&self) -> u32;

    /// Concrete visible resources; URI templates belong to a separate MCP method.
    fn list_resources(&self) -> Vec<ResourceDescriptor> {
        Vec::new()
    }

    async fn read(&self, id: &str) -> Result<Option<Self::Data>, ResourceError>;
}

#[allow(unreachable_pub)]
#[async_trait]
pub(crate) trait DynResource: Send + Sync {
    fn uri_pattern(&self) -> &str;

    #[allow(dead_code)]
    fn cache_ttl_sec(&self) -> u32;

    fn list_resources(&self) -> Vec<ResourceDescriptor>;

    async fn read_json(&self, id: &str) -> Result<Option<Value>, ResourceError>;
}

#[async_trait]
impl<T> DynResource for T
where
    T: Resource,
    T::Data: Serialize + Send + Sync,
{
    fn uri_pattern(&self) -> &str {
        Resource::uri_pattern(self)
    }

    fn cache_ttl_sec(&self) -> u32 {
        Resource::cache_ttl_sec(self)
    }

    fn list_resources(&self) -> Vec<ResourceDescriptor> {
        Resource::list_resources(self)
    }

    async fn read_json(&self, id: &str) -> Result<Option<Value>, ResourceError> {
        match Resource::read(self, id).await? {
            Some(data) => serde_json::to_value(&data)
                .map(Some)
                .map_err(|error| ResourceError::Serialize(error.to_string())),
            None => Ok(None),
        }
    }
}

#[allow(unreachable_pub)]
pub(crate) struct KeyBuilder;

impl KeyBuilder {
    #[allow(dead_code)]
    pub(crate) fn for_resource(scheme: &str, id: &str) -> String {
        format!("{scheme}:{id}")
    }
}

#[allow(unreachable_pub)]
pub struct ResourcesHandler {
    pub(crate) domains: Vec<Box<dyn DynResource>>,
}

#[allow(unreachable_pub)]
impl Default for ResourcesHandler {
    fn default() -> Self {
        Self::new()
    }
}

#[allow(unreachable_pub)]
impl ResourcesHandler {
    pub fn new() -> Self {
        Self {
            domains: Vec::new(),
        }
    }

    /// Register typed providers. Existing domain fixture handlers list no
    /// concrete resources, so their sample read implementations remain hidden.
    pub fn with_domains(domains: Vec<Box<dyn DynResource>>) -> Self {
        Self { domains }
    }

    /// List only concrete URIs explicitly exposed by a provider.
    #[allow(dead_code)]
    pub fn list(&self) -> Vec<Value> {
        let mut seen = std::collections::HashSet::new();
        let mut resources = Vec::new();
        for provider in &self.domains {
            for descriptor in provider.list_resources() {
                if !provider_matches_descriptor(provider.as_ref(), &descriptor)
                    || !is_concrete_descriptor(&descriptor)
                    || !seen.insert(descriptor.uri.clone())
                {
                    continue;
                }
                if let Ok(resource) = serde_json::to_value(descriptor) {
                    resources.push(resource);
                }
            }
        }
        resources
    }

    /// Read only an exact concrete URI previously listed by a provider.
    #[allow(dead_code)]
    pub async fn read(&self, uri: &str) -> Result<Value, McpError> {
        let (scheme, path) = parse_uri(uri)?;
        if !self.supports_scheme(scheme) {
            return Err(McpError::new(
                error_code::RESOURCE_URI_INVALID,
                format!("unsupported resource scheme: '{scheme}://'"),
                "mcp",
                ErrorSourceKind::UserInput,
                false,
                Some("use a supported concrete resource URI".to_string()),
            ));
        }

        for provider in &self.domains {
            let descriptor = provider.list_resources().into_iter().find(|candidate| {
                candidate.uri == uri
                    && is_concrete_descriptor(candidate)
                    && provider_matches_descriptor(provider.as_ref(), candidate)
            });
            if let Some(descriptor) = descriptor {
                return match provider.read_json(path).await {
                    Ok(Some(data)) => Ok(contents(
                        uri,
                        &data,
                        descriptor
                            .mime_type
                            .as_deref()
                            .unwrap_or("application/json"),
                    )),
                    Ok(None) => Err(resource_not_found(uri)),
                    Err(error) => Err(map_resource_error(error)),
                };
            }
        }

        Err(resource_not_found(uri))
    }

    fn supports_scheme(&self, scheme: &str) -> bool {
        ["workspace", "worktree", "agent", "decision"]
            .iter()
            .any(|supported| supported.eq_ignore_ascii_case(scheme))
            || self.domains.iter().any(|provider| {
                provider
                    .uri_pattern()
                    .split_once("://")
                    .is_some_and(|(provider_scheme, _)| {
                        provider_scheme.eq_ignore_ascii_case(scheme)
                    })
            })
    }
}

fn provider_matches_descriptor(
    provider: &dyn DynResource,
    descriptor: &ResourceDescriptor,
) -> bool {
    let Some((provider_scheme, _)) = provider.uri_pattern().split_once("://") else {
        return false;
    };
    let Ok((descriptor_scheme, _)) = parse_uri(&descriptor.uri) else {
        return false;
    };
    !provider_scheme.is_empty() && provider_scheme.eq_ignore_ascii_case(descriptor_scheme)
}

fn is_concrete_descriptor(descriptor: &ResourceDescriptor) -> bool {
    if descriptor.name.trim().is_empty() || descriptor.uri.trim() != descriptor.uri {
        return false;
    }
    let Ok((_, path)) = parse_uri(&descriptor.uri) else {
        return false;
    };
    !path
        .chars()
        .any(|character| matches!(character, '{' | '}' | '<' | '>'))
}

fn resource_not_found(uri: &str) -> McpError {
    McpError::new(
        error_code::RESOURCE_NOT_FOUND,
        format!("no authorized owner-backed resource provider is connected for '{uri}'"),
        "mcp",
        ErrorSourceKind::External,
        false,
        Some(
            "connect an authorized provider that lists this concrete URI before reading it"
                .to_string(),
        ),
    )
}

fn map_resource_error(error: ResourceError) -> McpError {
    match error {
        ResourceError::NotFound(message) => McpError::new(
            error_code::RESOURCE_NOT_FOUND,
            message,
            "mcp",
            ErrorSourceKind::UserInput,
            false,
            None,
        ),
        ResourceError::InvalidUri(message) => McpError::new(
            error_code::RESOURCE_URI_INVALID,
            message,
            "mcp",
            ErrorSourceKind::UserInput,
            false,
            None,
        ),
        ResourceError::PermissionDenied(message) => McpError::new(
            error_code::POLICY_DENIED,
            message,
            "policy",
            ErrorSourceKind::Policy,
            false,
            None,
        ),
        ResourceError::Serialize(message) | ResourceError::Internal(message) => {
            McpError::internal(message)
        }
    }
}

fn contents(uri: &str, body: &Value, mime_type: &str) -> Value {
    let text = serde_json::to_string_pretty(body).unwrap_or_else(|_| "{}".to_string());
    json!({
        "contents": [{
            "uri": uri,
            "mimeType": mime_type,
            "text": text
        }]
    })
}

fn parse_uri(uri: &str) -> Result<(&str, &str), McpError> {
    let (scheme, rest) = uri.split_once("://").ok_or_else(|| {
        McpError::new(
            error_code::RESOURCE_URI_INVALID,
            format!("uri must be in scheme://path format, got: {uri}"),
            "mcp",
            ErrorSourceKind::UserInput,
            false,
            Some("provide a concrete URI using a supported resource scheme".to_string()),
        )
    })?;
    if scheme.is_empty() || rest.is_empty() {
        return Err(McpError::new(
            error_code::RESOURCE_URI_INVALID,
            format!("uri must have a non-empty scheme and path, got: {uri}"),
            "mcp",
            ErrorSourceKind::UserInput,
            false,
            None,
        ));
    }
    Ok((scheme, rest))
}

pub(crate) fn handle_resources_list(req: &JsonRpcRequest) -> Result<JsonRpcSuccess, JsonRpcError> {
    let handler = ResourcesHandler::with_domains(crate::handlers::all_domain_handlers());
    Ok(JsonRpcSuccess {
        jsonrpc: "2.0",
        id: req.id.clone(),
        result: json!({ "resources": handler.list() }),
    })
}

pub(crate) async fn handle_resources_read(
    req: &JsonRpcRequest,
) -> Result<JsonRpcSuccess, JsonRpcError> {
    let uri = req
        .params
        .get("uri")
        .and_then(Value::as_str)
        .ok_or_else(|| JsonRpcError {
            jsonrpc: "2.0",
            id: req.id.clone(),
            error: JsonRpcErrorBody {
                code: crate::transport::error_code::INVALID_PARAMS,
                message: "missing 'uri' in params".to_string(),
                data: None,
            },
        })?;

    let handler = ResourcesHandler::with_domains(crate::handlers::all_domain_handlers());
    match handler.read(uri).await {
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

    fn handler() -> ResourcesHandler {
        ResourcesHandler::new()
    }

    fn handler_with_legacy_domains() -> ResourcesHandler {
        ResourcesHandler::with_domains(crate::handlers::all_domain_handlers())
    }

    struct FixedResourceProvider {
        uri_pattern: &'static str,
        uri: &'static str,
    }

    #[async_trait::async_trait]
    impl Resource for FixedResourceProvider {
        type Data = Value;

        fn uri_pattern(&self) -> &str {
            self.uri_pattern
        }

        fn cache_ttl_sec(&self) -> u32 {
            60
        }

        fn list_resources(&self) -> Vec<ResourceDescriptor> {
            vec![ResourceDescriptor {
                uri: self.uri.to_string(),
                name: "fixed fixture".to_string(),
                description: None,
                mime_type: Some("application/json".to_string()),
            }]
        }

        async fn read(&self, id: &str) -> Result<Option<Self::Data>, ResourceError> {
            Ok(Some(json!({ "id": id, "source": "fixture" })))
        }
    }

    #[test]
    fn disconnected_provider_lists_no_concrete_resources() {
        assert!(handler().list().is_empty());
    }

    #[test]
    fn legacy_domain_fixtures_are_not_advertised() {
        let resources = handler_with_legacy_domains().list();
        assert!(resources.is_empty());
        for forbidden in [
            "workspace://current",
            "worktree://wt-STAR-1024",
            "agent://agent-1/state",
            "decision://dec-001",
        ] {
            assert!(!resources
                .iter()
                .any(|resource| resource["uri"] == forbidden));
        }
    }

    #[tokio::test]
    async fn provider_uri_scheme_is_bound_to_its_list_and_read_source() {
        let mismatched = ResourcesHandler::with_domains(vec![Box::new(FixedResourceProvider {
            uri_pattern: "worktree://{id}",
            uri: "agent://agent-1/state",
        })]);

        assert!(mismatched.list().is_empty());
        assert!(mismatched.read("agent://agent-1/state").await.is_err());

        let valid = ResourcesHandler::with_domains(vec![Box::new(FixedResourceProvider {
            uri_pattern: "worktree://{id}",
            uri: "WORKTREE://wt-1",
        })]);
        assert_eq!(valid.list()[0]["uri"], "WORKTREE://wt-1");
        let contents = valid.read("WORKTREE://wt-1").await.unwrap();
        assert_eq!(contents["contents"][0]["uri"], "WORKTREE://wt-1");
    }

    #[tokio::test]
    async fn reads_fail_closed_for_core_examples_and_domain_fixtures() {
        let handler = handler_with_legacy_domains();
        for uri in [
            "workspace://current",
            "worktree://wt-STAR-1024",
            "agent://agent-1/state",
            "decision://dec-001",
            "audit://audit-42",
        ] {
            let error = handler.read(uri).await.unwrap_err();
            assert_eq!(error.code, error_code::RESOURCE_NOT_FOUND, "{uri}");
            assert!(!error.retriable, "{uri}");
            assert!(error.message.contains("provider"), "{uri}");
        }
    }

    #[tokio::test]
    async fn malformed_and_unknown_scheme_uris_are_rejected() {
        let handler = handler_with_legacy_domains();
        assert_eq!(
            handler.read("not-a-uri").await.unwrap_err().code,
            error_code::RESOURCE_URI_INVALID
        );
        assert_eq!(
            handler.read("http://invalid").await.unwrap_err().code,
            error_code::RESOURCE_URI_INVALID
        );
    }

    #[tokio::test]
    async fn json_rpc_list_returns_an_empty_resources_array() {
        let request = JsonRpcRequest {
            jsonrpc: "2.0".to_string(),
            id: json!(1),
            method: "resources/list".to_string(),
            params: json!({}),
        };
        let response = handle_resources_list(&request).unwrap();
        assert_eq!(response.result["resources"], json!([]));
    }

    #[tokio::test]
    async fn json_rpc_read_reports_non_retriable_unavailable_resource() {
        let request = JsonRpcRequest {
            jsonrpc: "2.0".to_string(),
            id: json!(2),
            method: "resources/read".to_string(),
            params: json!({ "uri": "workspace://current" }),
        };
        let error = handle_resources_read(&request).await.unwrap_err();
        let data = error.error.data.unwrap();
        assert_eq!(data["code"], error_code::RESOURCE_NOT_FOUND);
        assert_eq!(data["retriable"], false);
        assert_eq!(data["source_kind"], "external");
        assert!(data["message"]
            .as_str()
            .unwrap()
            .contains("owner-backed resource provider"));
    }

    #[tokio::test]
    async fn json_rpc_read_requires_a_uri_parameter() {
        let request = JsonRpcRequest {
            jsonrpc: "2.0".to_string(),
            id: json!(3),
            method: "resources/read".to_string(),
            params: json!({}),
        };
        let error = handle_resources_read(&request).await.unwrap_err();
        assert_eq!(
            error.error.code,
            crate::transport::error_code::INVALID_PARAMS
        );
    }
}
