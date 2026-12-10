"""Expose the code-owned agent through the Foundry Responses protocol."""

from __future__ import annotations

import base64
import json
import logging
import os

from azure.core.credentials import TokenCredential
from azure.identity import DefaultAzureCredential
from microsoft.opentelemetry import use_microsoft_opentelemetry
from opentelemetry.sdk.resources import Resource

from .config import Settings, get_settings

OBSERVABILITY_SCOPE = "api://9b975845-388f-4429-889e-eab1ef63949c/.default"


def configure_telemetry(settings: Settings, credential: TokenCredential) -> None:
    if not settings.agent365_agent_id or not settings.agent365_tenant_id:
        raise ValueError(
            "A365 telemetry requires hosted FOUNDRY_AGENT_ID and FOUNDRY_AGENT_TENANT_ID "
            "(or AZURE_TENANT_ID), or explicit AGENT365_AGENT_ID and AGENT365_TENANT_ID overrides."
        )

    def resolve_token(agent_id: str, tenant_id: str) -> str:
        if agent_id != settings.agent365_agent_id or tenant_id != settings.agent365_tenant_id:
            raise ValueError("A365 telemetry requested an unexpected agent or tenant.")
        token = credential.get_token(OBSERVABILITY_SCOPE, tenant_id=tenant_id).token
        payload = token.split(".")[1]
        claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        if (
            claims.get("scp") or claims.get("idtyp") == "user"
            or (claims.get("appid") or claims.get("azp")) != agent_id
            or claims.get("tid") != tenant_id
        ):
            raise ValueError("A365 telemetry requires an app-only token for the configured agent identity.")
        return token

    logging.basicConfig(level=logging.INFO)
    connection_string = os.environ.get("APPLICATIONINSIGHTS_CONNECTION_STRING", "").strip()
    monitor_options = {}
    if connection_string:
        monitor_options = {
            "enable_azure_monitor": True,
            "azure_monitor_connection_string": connection_string,
        }
        if os.environ.get("APPLICATIONINSIGHTS_AUTH_MODE", "").strip().lower() == "entra":
            monitor_options["azure_monitor_exporter_credential"] = credential

    use_microsoft_opentelemetry(
        enable_a365=True,
        a365_enable_observability_exporter=True,
        a365_use_s2s_endpoint=True,
        a365_token_resolver=resolve_token,
        a365_observability_scope_override=OBSERVABILITY_SCOPE,
        enable_sensitive_data=False,
        sampling_ratio=1.0,
        resource=Resource.create({
            "service.name": "mea-hosted-agent",
            "gen_ai.agent.id": settings.agent365_agent_id,
            "microsoft.tenant.id": settings.agent365_tenant_id,
        }),
        **monitor_options,
    )


def main() -> None:
    settings = get_settings()
    with DefaultAzureCredential() as credential:
        configure_telemetry(settings, credential)

        from agent_framework_foundry_hosting import ResponsesHostServer

        from .agent import create_agent

        server = ResponsesHostServer(
            agent=lambda: create_agent(settings, credential), configure_observability=None,
        )
        server.run()


if __name__ == "__main__":
    main()
