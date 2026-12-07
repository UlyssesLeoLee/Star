#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# @cypher schema=1 source_sha256=cf20fdadd1e0af53069ed10fdb2e0dc4864f96a69d43842c9dcb0f2d32c9a449
# MERGE (self:File {path:"scripts/automation/project_owner_google_route_currentness_20261206.py"})
# MERGE (main:Symbol {id:"scripts/automation/project_owner_google_route_currentness_20261206.py::main",kind:"function"})
# MERGE (transform:Symbol {id:"scripts/automation/project_owner_google_route_currentness_20261206.py::transform_routes",kind:"function"})
# MERGE (worktrees:File {path:"crates/star-api-rest/src/group_api/worktrees.rs"})
# MERGE (brief:File {path:"docs/briefs/google-project-owner-currentness-impl-20261204.md"})
# MERGE (self)-[:DEFINES]->(main)
# MERGE (self)-[:DEFINES]->(transform)
# MERGE (main)-[:CALLS]->(transform)
# MERGE (transform)-[:WRITES]->(worktrees)
# MERGE (transform)-[:WRITES]->(brief)
# @endcypher
"""Apply the Project Owner route-currentness review fix through one auditable script."""

from __future__ import annotations

import argparse
from pathlib import Path


WORKTREES_PATH = Path("crates/star-api-rest/src/group_api/worktrees.rs")
BRIEF_PATH = Path("docs/briefs/google-project-owner-currentness-impl-20261204.md")

READ_GATE = '    require_scope(&actor, "project:read")?;\n'
WRITE_GATE = '    require_scope(&actor, "project:write")?;\n'
OWNER_WRITE_EARLY_RETURN = '''    if capability == ProjectOwnerCapabilityV1::ProjectWrite {
        return Err(project_owner_write_fence_unavailable());
    }
    let query = ProjectOwnerAuthorizationQueryV1::new(
'''
OWNER_WRITE_AFTER_AUTH = '''    let query = ProjectOwnerAuthorizationQueryV1::new(
'''
OWNER_RECEIPT_END = '''    if !receipt.authorizes(&query) {
        return Err(GroupApiError::forbidden());
    }
    Ok(receipt)
'''
OWNER_RECEIPT_WITH_WRITE_FENCE = '''    if !receipt.authorizes(&query) {
        return Err(GroupApiError::forbidden());
    }
    if capability == ProjectOwnerCapabilityV1::ProjectWrite {
        return Err(project_owner_write_fence_unavailable());
    }
    Ok(receipt)
'''
OWNER_RECEIPT_WRITE_CHECK = '''    if !receipt.authorizes(&query) {
        return Err(GroupApiError::forbidden());
    }
    if capability == ProjectOwnerCapabilityV1::ProjectWrite {
        return Err(project_owner_write_fence_unavailable());
    }
    Ok(receipt)
'''
OWNER_RECEIPT_VALIDATOR_CALL = '''    validate_project_currentness_receipt(receipt, &query)
'''
OWNER_VALIDATOR_HELPER = '''fn validate_project_currentness_receipt(
    receipt: ProjectOwnerCurrentnessReceiptV1,
    query: &ProjectOwnerAuthorizationQueryV1,
) -> Result<ProjectOwnerCurrentnessReceiptV1, GroupApiError> {
    if !receipt.authorizes(query) {
        return Err(GroupApiError::forbidden());
    }
    if query.capability() == ProjectOwnerCapabilityV1::ProjectWrite {
        return Err(project_owner_write_fence_unavailable());
    }
    Ok(receipt)
}

'''
OWNER_WRITE_FENCE_TESTS = '''#[cfg(test)]
mod project_owner_write_fence_tests {
    use super::*;

    fn write_query() -> ProjectOwnerAuthorizationQueryV1 {
        ProjectOwnerAuthorizationQueryV1::new(
            Uuid::from_u128(1),
            Uuid::from_u128(2),
            Uuid::from_u128(3),
            ProjectOwnerCapabilityV1::ProjectWrite,
        )
        .expect("valid ProjectWrite query")
    }

    fn write_receipt(
        query: ProjectOwnerAuthorizationQueryV1,
        allowed: bool,
    ) -> ProjectOwnerCurrentnessReceiptV1 {
        ProjectOwnerCurrentnessReceiptV1::from_owner_result(
            1,
            allowed,
            query.actor_id(),
            query.tenant_id(),
            query.project_id(),
            query.capability(),
            Some(4),
            Some(7),
            Some(ProjectOwnerRoleV1::ProjectAdmin),
            Utc::now(),
        )
    }

    #[test]
    fn denied_owner_write_is_forbidden_before_fence_unavailable() {
        let query = write_query();
        let denied = validate_project_currentness_receipt(write_receipt(query, false), &query)
            .expect_err("a denied current ProjectWrite must be forbidden");
        assert_eq!(denied.status, StatusCode::FORBIDDEN);

        let allowed = validate_project_currentness_receipt(write_receipt(query, true), &query)
            .expect_err("an authorized write still needs the resource-owner fence");
        assert_eq!(allowed.status, StatusCode::SERVICE_UNAVAILABLE);
    }
}

'''
MEMBER_LIST_AUTHORIZATION = '''    if !page.receipt.authorizes(&authorization) {
        return Err(GroupApiError::forbidden());
    }
    let next_cursor = page
'''
MEMBER_LIST_MANAGER_AUTHORIZATION = '''    if !page.receipt.authorizes(&authorization) {
        return Err(GroupApiError::forbidden());
    }
    let role = page.receipt.role().ok_or_else(GroupApiError::forbidden)?;
    require_manager_role(role.as_str())?;
    let next_cursor = page
'''
MEMBER_DISCLOSURE_TEST = '''    #[test]
    fn project_member_disclosure_requires_project_admin() {
        assert!(require_manager_role("project_admin").is_ok());
        for role in ["developer", "viewer"] {
            assert_eq!(
                require_manager_role(role)
                    .expect_err("non-admin role must not read Project membership")
                    .status,
                StatusCode::FORBIDDEN
            );
        }
    }

'''
REVIEW_SECTION = """

### Google JWT route gates and member-list disclosure (2026-12-06)

- Removed Project `project:read` / `project:write` JWT-scope gates from Project, Worktree, Lane, and Branch handlers. Each route now relies on its existing Project Owner currentness query; the route does not widen Google JWT claims. ProjectWrite is checked against current owner facts before the handler returns the existing unavailable response while the resource-owner fence is absent.
- The member-list response contains user IDs, Project roles, and authorization generations, so it is now limited to a current `project_admin` role using the existing manager-role guard. The broader disclosure policy remains a product requirement gap; this conservative restriction must not be relaxed without an explicit requirement.
- Focused source-level evidence is local only. Google OAuth/browser, target PostgreSQL/RLS, trusted bootstrap/backfill, downstream revocation fencing, and production acceptance remain OPEN/NOT_RUN.
"""
ROLE_IMPORT_NEW = (
    "    ProjectOwnerCurrentnessPort, ProjectOwnerCurrentnessReceiptV1, ProjectOwnerMemberCursorV1,\n"
    "    ProjectOwnerMemberListQueryV1, ProjectOwnerMemberLookupQueryV1, ProjectOwnerPortError,\n"
    "    ProjectOwnerProjectListQueryV1,\n"
)
ROLE_IMPORT_WITH_ROLE = (
    "    ProjectOwnerCurrentnessPort, ProjectOwnerCurrentnessReceiptV1, ProjectOwnerMemberCursorV1,\n"
    "    ProjectOwnerMemberListQueryV1, ProjectOwnerMemberLookupQueryV1, ProjectOwnerPortError,\n"
    "    ProjectOwnerProjectListQueryV1, ProjectOwnerRoleV1,\n"
)
ROLE_IMPORT_INTERMEDIATE = (
    "    ProjectOwnerCurrentnessPort, ProjectOwnerCurrentnessReceiptV1, ProjectOwnerRoleV1, ProjectOwnerMemberCursorV1,\n"
    "    ProjectOwnerMemberListQueryV1, ProjectOwnerMemberLookupQueryV1, ProjectOwnerPortError,\n"
    "    ProjectOwnerProjectListQueryV1,\n"
)


def _replace_scope_gates(source: str) -> str:
    read_count = source.count(READ_GATE)
    write_count = source.count(WRITE_GATE)
    if (read_count, write_count) == (0, 0):
        return source
    if (read_count, write_count) != (7, 5):
        raise ValueError(
            "expected 7 ProjectRead and 5 ProjectWrite JWT gates before transformation; "
            f"found {read_count} and {write_count}"
        )
    return source.replace(READ_GATE, "").replace(WRITE_GATE, "")


def transform_routes(source: str) -> str:
    source = _replace_scope_gates(source)
    if ROLE_IMPORT_WITH_ROLE in source:
        source = source.replace(ROLE_IMPORT_WITH_ROLE, ROLE_IMPORT_NEW, 1)
    elif ROLE_IMPORT_INTERMEDIATE in source:
        source = source.replace(ROLE_IMPORT_INTERMEDIATE, ROLE_IMPORT_NEW, 1)
    elif ROLE_IMPORT_NEW not in source:
        raise ValueError("expected the Project Owner currentness imports")
    short_role_test = "Some(ProjectOwnerRoleV1::ProjectAdmin),"
    qualified_role_test = "Some(domain_project::project_owner::ProjectOwnerRoleV1::ProjectAdmin),"
    if short_role_test in source:
        source = source.replace(short_role_test, qualified_role_test, 1)
    elif qualified_role_test not in source:
        raise ValueError("expected the ProjectAdmin currentness test fixture")
    if OWNER_WRITE_EARLY_RETURN in source:
        source = source.replace(OWNER_WRITE_EARLY_RETURN, OWNER_WRITE_AFTER_AUTH, 1)
        if source.count(OWNER_RECEIPT_END) != 1:
            raise ValueError("expected one owner receipt completion block")
        source = source.replace(
            OWNER_RECEIPT_END, OWNER_RECEIPT_WITH_WRITE_FENCE, 1
        )
    elif OWNER_WRITE_AFTER_AUTH not in source or (
        OWNER_RECEIPT_WITH_WRITE_FENCE not in source
        and OWNER_RECEIPT_VALIDATOR_CALL not in source
    ):
        raise ValueError("ProjectWrite must be owner-authorized before its unavailable fence")

    if OWNER_RECEIPT_WRITE_CHECK in source:
        source = source.replace(
            OWNER_RECEIPT_WRITE_CHECK, OWNER_RECEIPT_VALIDATOR_CALL, 1
        )
        helper_anchor = "/// Check a target member through the canonical Project Owner transaction.\n"
        if source.count(helper_anchor) != 1:
            raise ValueError("expected one Project Owner helper insertion point")
        source = source.replace(helper_anchor, OWNER_VALIDATOR_HELPER + helper_anchor, 1)
        test_anchor = "#[cfg(test)]\nmod project_member_cursor_tests {\n"
        if source.count(test_anchor) != 1:
            raise ValueError("expected one Project Owner test module insertion point")
        source = source.replace(test_anchor, OWNER_WRITE_FENCE_TESTS + test_anchor, 1)
    elif (
        OWNER_RECEIPT_VALIDATOR_CALL not in source
        or "fn validate_project_currentness_receipt(" not in source
        or "fn denied_owner_write_is_forbidden_before_fence_unavailable()" not in source
    ):
        raise ValueError("ProjectWrite currentness ordering helper/test is missing")

    if MEMBER_LIST_AUTHORIZATION in source:
        source = source.replace(
            MEMBER_LIST_AUTHORIZATION, MEMBER_LIST_MANAGER_AUTHORIZATION, 1
        )
    elif MEMBER_LIST_MANAGER_AUTHORIZATION not in source:
        raise ValueError("member-list route is missing its current project-admin check")

    source = source.replace(
        "(lm)-[:CALLS]->(va),(lm)-[:CALLS]->(rs);",
        "(lm)-[:CALLS]->(va);",
        1,
    )
    source = source.replace(
        "(projects)-[:CALLS]->(validate_actor),(projects)-[:CALLS]->(require_scope);",
        "(projects)-[:CALLS]->(validate_actor);",
        1,
    )
    if "(lm)-[:CALLS]->(rm)" not in source:
        source = source.replace(
            "(lm)-[:CALLS]->(ownerRepoMembers),(lm)-[:CALLS]->(ownerError),",
            "(lm)-[:CALLS]->(ownerRepoMembers),(lm)-[:CALLS]->(ownerError),(lm)-[:CALLS]->(rm),",
            1,
        )
    currentness_node = (
        '(validateCurrent:Function {name:"validate_project_currentness_receipt",'
        'type:"function",language:"rust",visibility:"private"})'
    )
    owner_repo_node = (
        '(ownerRepo:Class {name:"PgProjectOwnerRepository",type:"struct",language:"rust"})'
    )
    if currentness_node + "," + owner_repo_node not in source:
        if source.count(owner_repo_node) != 1:
            raise ValueError("expected one Project Owner repository node in the Cypher header")
        source = source.replace(
            owner_repo_node, currentness_node + "," + owner_repo_node, 1
        )
        if currentness_node + "," + owner_repo_node not in source:
            raise ValueError("failed to add Project Owner receipt validator node")
    duplicate_currentness_edge = (
        '(ownerCurrent)-[:CALLS]->(validateCurrent),'
        '(ownerCurrent)-[:CALLS]->(validateCurrent),'
    )
    source = source.replace(
        duplicate_currentness_edge,
        '(ownerCurrent)-[:CALLS]->(validateCurrent),',
        1,
    )
    if '(ownerCurrent)-[:CALLS]->(validateCurrent)' not in source:
        source = source.replace(
            '(ownerCurrent)-[:CALLS]->(ownerRepoAuth),',
            '(ownerCurrent)-[:CALLS]->(validateCurrent),(ownerCurrent)-[:CALLS]->(ownerRepoAuth),',
            1,
        )

    if "fn project_member_disclosure_requires_project_admin()" not in source:
        test_anchor = '''    #[test]
    fn bootstrap_and_stale_cursor_errors_are_distinct() {
'''
        if source.count(test_anchor) != 1:
            raise ValueError("expected one member-cursor test insertion point")
        source = source.replace(test_anchor, MEMBER_DISCLOSURE_TEST + test_anchor, 1)

    member_match_prefix = (
        '//! MATCH (m:Module {name:"worktrees",type:"module"}),'
        '(lm:Function {name:"list_project_members",type:"function"}),'
    )
    member_match_canonical = (
        member_match_prefix
        + '(ownerCurrent:Function {name:"authorize_project_current",type:"function"}),'
        + '(ownerError:Function {name:"map_project_owner_error",type:"function"}),'
        + '(rm:Function {name:"require_manager_role",type:"function"}),'
        + '(validateCurrent:Function {name:"validate_project_currentness_receipt",type:"function"});'
    )
    source_lines = source.splitlines()
    member_match_indices = [
        index for index, line in enumerate(source_lines)
        if line.startswith(member_match_prefix)
    ]
    if len(member_match_indices) != 1:
        current_match_lines = [
            line for line in source.splitlines() if line.startswith("//! MATCH (m:Module {name:\"worktrees\"")
        ]
        raise ValueError(
            f"expected exactly one Project member Cypher MATCH line; found={current_match_lines!r}"
        )
    source_lines[member_match_indices[0]] = member_match_canonical
    source = "\n".join(source_lines) + ("\n" if source.endswith("\n") else "")

    member_disclosure_node = (
        '(memberDisclosure:Function {name:"project_member_disclosure_requires_project_admin"'
    )
    if member_disclosure_node not in source:
        source = source.replace(
            '(cursorErrorsTest:Function {name:"bootstrap_and_stale_cursor_errors_are_distinct",type:"function",language:"rust",visibility:"private"}),(domainCursor:Class',
            '(cursorErrorsTest:Function {name:"bootstrap_and_stale_cursor_errors_are_distinct",type:"function",language:"rust",visibility:"private"}),(memberDisclosure:Function {name:"project_member_disclosure_requires_project_admin",type:"function",language:"rust",visibility:"private"}),(domainCursor:Class',
            1,
        )
        source = source.replace(
            '(cursorErrorsTest)-[:TESTS]->(ownerError);',
            '(cursorErrorsTest)-[:TESTS]->(ownerError),(memberCursorTests)-[:CONTAINS]->(memberDisclosure),(memberDisclosure)-[:TESTS]->(rm);',
            1,
        )
    elif "(memberDisclosure)-[:TESTS]->(rm)" not in source:
        raise ValueError("Cypher header is missing the member disclosure test edges")

    write_test_module = (
        '(writeFenceOrderTests:Module {name:"project_owner_write_fence_tests",type:"module",language:"rust"})'
    )
    if write_test_module not in source:
        source = source.replace(
            '(ownerPortError:Class {name:"ProjectOwnerPortError",type:"enum",language:"rust"});',
            '(ownerPortError:Class {name:"ProjectOwnerPortError",type:"enum",language:"rust"}),'
            '(writeFenceOrderTests:Module {name:"project_owner_write_fence_tests",type:"module",language:"rust"}),'
            '(writeFenceOrder:Function {name:"denied_owner_write_is_forbidden_before_fence_unavailable",type:"function",language:"rust",visibility:"private"});',
            1,
        )
        source = source.replace(
            '(memberDisclosure)-[:TESTS]->(rm);',
            '(memberDisclosure)-[:TESTS]->(rm),(m)-[:CONTAINS]->(writeFenceOrderTests),'
            '(writeFenceOrderTests)-[:CONTAINS]->(writeFenceOrder),'
            '(writeFenceOrder)-[:TESTS]->(validateCurrent);',
            1,
        )
    elif "(writeFenceOrder)-[:TESTS]->(validateCurrent)" not in source:
        raise ValueError("Cypher header is missing the ProjectWrite ordering test edges")

    if 'require_scope(&actor, "project:read")?' in source:
        raise ValueError("ProjectRead JWT gate remains after route transformation")
    if 'require_scope(&actor, "project:write")?' in source:
        raise ValueError("ProjectWrite JWT gate remains after route transformation")
    if "(projects)-[:CALLS]->(require_scope)" in source or "(lm)-[:CALLS]->(rs)" in source:
        raise ValueError("Cypher header still records a removed Project scope call")
    if "(lm)-[:CALLS]->(rm)" not in source:
        raise ValueError("Cypher header is missing the member-list role guard edge")
    if "fn project_member_disclosure_requires_project_admin()" not in source:
        raise ValueError("member-list disclosure regression test is missing")
    if "(memberDisclosure)-[:TESTS]->(rm)" not in source:
        raise ValueError("Cypher header is missing the disclosure test edge")
    if "fn denied_owner_write_is_forbidden_before_fence_unavailable()" not in source:
        raise ValueError("ProjectWrite owner-before-fence regression test is missing")
    if "(writeFenceOrder)-[:TESTS]->(validateCurrent)" not in source:
        raise ValueError("Cypher header is missing the ProjectWrite ordering test edge")
    return source


def transform_brief(brief: str) -> str:
    if "### Google JWT route gates and member-list disclosure (2026-12-06)" in brief:
        return brief
    if "## Review remediation evidence (2026-12-06)" not in brief:
        raise ValueError("expected Project Owner review-remediation section")
    return brief.rstrip() + REVIEW_SECTION


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo", type=Path, required=True)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--apply", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()

    source_path = args.repo / WORKTREES_PATH
    brief_path = args.repo / BRIEF_PATH
    source = source_path.read_text(encoding="utf-8")
    brief = brief_path.read_text(encoding="utf-8")
    new_source = transform_routes(source)
    new_brief = transform_brief(brief)
    if args.check:
        if source != new_source or brief != new_brief:
            raise SystemExit("Project Owner route-currentness remediation is pending")
        print("Project Owner route-currentness remediation is present")
        return 0
    source_path.write_text(new_source, encoding="utf-8", newline="")
    brief_path.write_text(new_brief, encoding="utf-8", newline="")
    print("Updated Project Owner routes and review brief")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
