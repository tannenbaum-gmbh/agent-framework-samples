"""Invoke the hosted endpoint with Foundry-managed MCP tools."""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import time
from typing import Any

from azure.ai.projects import AIProjectClient
from azure.core.credentials import AccessToken
from azure.identity import AzureCliCredential, DefaultAzureCredential, get_bearer_token_provider
from openai import OpenAI

from .agent import AGENT_NAME, DEFAULT_QUESTION
from .config import get_settings


class AzureCliDelegatedCredential:
    """Request an explicit delegated scope using the signed-in Azure CLI account."""

    def __init__(self, tenant_id: str | None) -> None:
        self.tenant_id = tenant_id

    def get_token(self, *scopes: str, **kwargs: Any) -> AccessToken:
        if len(scopes) != 1:
            raise ValueError("Azure CLI delegated authentication requires exactly one scope.")
        if kwargs.get("claims"):
            raise RuntimeError("Azure CLI delegated authentication does not support claims challenges.")
        command = ["az", "account", "get-access-token", "--scope", scopes[0], "--output", "json"]
        if self.tenant_id:
            command.extend(["--tenant", self.tenant_id])
        result = subprocess.run(command, capture_output=True, text=True, timeout=60, check=False)
        if result.returncode:
            raise RuntimeError(f"Azure CLI token request failed (exit {result.returncode}): {result.stderr.strip()}")
        try:
            payload = json.loads(result.stdout)
            token = payload["accessToken"]
            expires_on = int(payload["expires_on"])
            if not isinstance(token, str) or not token or expires_on <= time.time():
                raise ValueError("Missing or expired token")
        except (ValueError, KeyError, TypeError) as exc:
            raise RuntimeError("Azure CLI returned an invalid token response.") from exc
        return AccessToken(token, expires_on)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("question", nargs="?", default=DEFAULT_QUESTION)
    parser.add_argument("--name", default=AGENT_NAME)
    parser.add_argument(
        "--auth", choices=("azure-rbac", "agent-blueprint"), default="azure-rbac",
        help="Endpoint authorization scheme (default: azure-rbac).",
    )
    blueprint_options = parser.add_mutually_exclusive_group()
    blueprint_options.add_argument(
        "--blueprint-resource",
        help="Blueprint resource URI; defaults to api://<blueprint-client-id> from Foundry.",
    )
    blueprint_options.add_argument(
        "--blueprint-scope", help="Fully qualified delegated scope, overriding the default access_agent permission.",
    )
    parser.add_argument("--tenant-id", help="Azure CLI tenant ID for blueprint authentication.")
    parser.add_argument("--debug", action="store_true", help="Print full responses; may contain private data.")
    args = parser.parse_args()
    if args.auth != "agent-blueprint" and (
        args.blueprint_resource is not None or args.blueprint_scope is not None or args.tenant_id is not None
    ):
        parser.error("Blueprint authentication options require --auth agent-blueprint.")
    if args.blueprint_resource is not None and (
        not args.blueprint_resource.strip() or args.blueprint_resource.strip().rstrip("/").endswith("/.default")
    ):
        parser.error("--blueprint-resource must be a resource URI without /.default.")
    if args.tenant_id is not None and not args.tenant_id.strip():
        parser.error("--tenant-id must not be empty.")
    if args.blueprint_scope is not None and (
        not args.blueprint_scope.strip() or args.blueprint_scope.strip().rstrip("/").endswith("/.default")
    ):
        parser.error("--blueprint-scope must be a delegated permission, not /.default.")
    settings = get_settings()
    if args.auth == "agent-blueprint":
        credential = AzureCliCredential(tenant_id=args.tenant_id) if args.tenant_id else AzureCliCredential()
    else:
        credential = DefaultAzureCredential()
    with credential, AIProjectClient(endpoint=settings.project_endpoint, credential=credential) as project:
        client_options = {}
        if args.auth == "agent-blueprint":
            scope = args.blueprint_scope
            if scope is None:
                resource = args.blueprint_resource
                if resource is None:
                    details = project.agents.get(agent_name=args.name)
                    blueprint_id = details.blueprint.get("client_id") if details.blueprint else None
                    if not isinstance(blueprint_id, str) or not blueprint_id.strip():
                        raise RuntimeError(
                            "Foundry did not return blueprint.client_id. Supply --blueprint-resource "
                            "or --blueprint-scope, or configure an agent blueprint first."
                        )
                    resource = f"api://{blueprint_id.strip()}"
                scope = f"{resource.strip().rstrip('/')}/access_agent"
            client_options["api_key"] = get_bearer_token_provider(
                AzureCliDelegatedCredential(args.tenant_id), scope.strip(),
            )
        with project.get_openai_client(agent_name=args.name, **client_options) as client:
            invoke(client, args.question, args.debug)


def invoke(client: OpenAI, question: str, debug: bool) -> None:
    response = client.responses.create(input=question, store=True)
    if debug:
        print(response.model_dump_json(indent=2), file=sys.stderr)
    if any(item.type == "oauth_consent_request" for item in (response.output or ())):
        raise RuntimeError(
            "Work IQ consent is required. Open this agent in a consent-capable client "
            "(such as the Foundry playground) as the intended user, grant consent, then retry."
        )
    if response.status != "completed":
        raise RuntimeError(
            f"Hosted agent response {response.status}: {response.error or response.incomplete_details}"
        )
    for item in response.output:
        if item.type == "mcp_call" and item.error:
            raise RuntimeError(f"MCP tool error: {item.error}")
        if item.type == "mcp_approval_request":
            raise RuntimeError(
                "Unexpected MCP approval request. Deploy a new version with app.deploy; "
                'MCP tools must use require_approval="never".'
            )
    print(response.output_text)


if __name__ == "__main__":
    main()
