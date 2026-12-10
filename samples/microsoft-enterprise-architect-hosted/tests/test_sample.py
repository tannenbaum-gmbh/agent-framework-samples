from __future__ import annotations

import asyncio
import base64
import json
import runpy
import time
from dataclasses import replace
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from zipfile import ZipFile

import httpx
import httpx2
import pytest
from requests import Response, Session
from agent_framework import ChatContext, ChatResponse, Message, MiddlewareTermination, ResponseStream
from agent_framework_foundry_hosting import ResponsesHostServer, _toolbox
from azure.ai.projects import AIProjectClient
from azure.ai.projects.models import AgentEndpointConfig
from azure.core.credentials import AccessToken
from openai import AsyncOpenAI
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from opentelemetry.trace import StatusCode
from opentelemetry.trace.propagation.tracecontext import TraceContextTextMapPropagator

from app import agent, delete, deploy, host, invoke
from app.config import Settings, get_settings

CONNECTION_ID = (
    "/subscriptions/sub/resourceGroups/rg/providers/Microsoft.CognitiveServices"
    "/accounts/example/projects/demo/connections/workshop-workiq-mcp"
)
SETTINGS = Settings(
    "https://example.services.ai.azure.com/api/projects/demo", "workshop-model",
    workiq_connection_name="workshop-workiq-mcp",
    workiq_toolbox_name="mea-hosted-agent-workiq", workiq_toolbox_version="2",
    agent365_agent_id="11111111-1111-1111-1111-111111111111",
    agent365_tenant_id="22222222-2222-2222-2222-222222222222",
)


@pytest.fixture(autouse=True)
def clean_environment(monkeypatch):
    monkeypatch.setenv("OTEL_SDK_DISABLED", "true")
    for name in (
        "FOUNDRY_PROJECT_ENDPOINT", "FOUNDRY_MODEL_DEPLOYMENT", "AZURE_AI_MODEL_DEPLOYMENT_NAME",
        "WORKIQ_CONNECTION_NAME", "WORKIQ_TOOLBOX_NAME", "WORKIQ_TOOLBOX_VERSION",
        "AGENT365_AGENT_ID", "AGENT365_TENANT_ID",
        "FOUNDRY_AGENT_ID", "FOUNDRY_AGENT_TENANT_ID", "AZURE_TENANT_ID",
        "APPLICATIONINSIGHTS_CONNECTION_STRING", "APPLICATIONINSIGHTS_AUTH_MODE",
    ):
        monkeypatch.delenv(name, raising=False)


def clients(monkeypatch, module, argv):
    project = MagicMock()
    project.__enter__.return_value = project
    project.connections.get.return_value = SimpleNamespace(
        target=agent.WORKIQ_MCP_URL, id=CONNECTION_ID,
    )
    project.toolboxes.create_version.return_value = SimpleNamespace(
        name=SETTINGS.workiq_toolbox_name, version=SETTINGS.workiq_toolbox_version,
    )
    monkeypatch.setattr(deploy, "get_connection_auth_type", MagicMock(return_value="OAuth2"))
    project.agents.create_version_from_code.return_value = SimpleNamespace(
        name=agent.AGENT_NAME, version="3",
    )
    project.agents.get_version.return_value = {"status": "active"}
    project.agents.get.return_value = SimpleNamespace(agent_endpoint=None)
    client = project.get_openai_client.return_value.__enter__.return_value
    client.responses.create.return_value = response()
    monkeypatch.setattr(module, "get_settings", lambda: SETTINGS)
    monkeypatch.setattr(module, "DefaultAzureCredential", MagicMock())
    monkeypatch.setattr(module, "AIProjectClient", MagicMock(return_value=project))
    monkeypatch.setattr("sys.argv", argv)
    return project, client


def response(*output, status="completed"):
    return SimpleNamespace(
        id="resp_test", status=status, output=list(output), output_text="Architecture",
        error="Access denied" if status != "completed" else None, incomplete_details=None,
    )


def expected_tools():
    return [
        {"type": "mcp", "server_label": "MicrosoftLearn",
         "server_url": agent.MSLEARN_MCP_URL, "require_approval": "never"},
    ]


def test_configuration_requires_endpoint_and_supports_hosted_model(monkeypatch):
    with pytest.raises(RuntimeError, match="FOUNDRY_PROJECT_ENDPOINT"):
        get_settings()
    monkeypatch.setenv("FOUNDRY_PROJECT_ENDPOINT", SETTINGS.project_endpoint)
    assert get_settings().model_deployment == "gpt-5.3-codex-2"
    monkeypatch.setenv("AZURE_AI_MODEL_DEPLOYMENT_NAME", "hosted-model")
    assert get_settings().model_deployment == "hosted-model"
    monkeypatch.setenv("FOUNDRY_MODEL_DEPLOYMENT", " local-model ")
    assert get_settings().model_deployment == "local-model"


def test_telemetry_identity_defaults_to_foundry_environment(monkeypatch):
    monkeypatch.setenv("FOUNDRY_PROJECT_ENDPOINT", SETTINGS.project_endpoint)
    monkeypatch.setenv("FOUNDRY_AGENT_ID", f" {SETTINGS.agent365_agent_id} ")
    monkeypatch.setenv("FOUNDRY_AGENT_TENANT_ID", f" {SETTINGS.agent365_tenant_id} ")
    monkeypatch.setenv("AZURE_TENANT_ID", "another-tenant")
    monkeypatch.setenv("AGENT365_AGENT_ID", " ")
    monkeypatch.setenv("AGENT365_TENANT_ID", " ")
    settings = get_settings()
    assert settings.agent365_agent_id == SETTINGS.agent365_agent_id
    assert settings.agent365_tenant_id == SETTINGS.agent365_tenant_id


def test_explicit_telemetry_identity_overrides_hosted_defaults(monkeypatch):
    monkeypatch.setenv("FOUNDRY_PROJECT_ENDPOINT", SETTINGS.project_endpoint)
    monkeypatch.setenv("FOUNDRY_AGENT_ID", "hosted-agent")
    monkeypatch.setenv("FOUNDRY_AGENT_TENANT_ID", "hosted-tenant")
    monkeypatch.setenv("AGENT365_AGENT_ID", f" {SETTINGS.agent365_agent_id} ")
    monkeypatch.setenv("AGENT365_TENANT_ID", f" {SETTINGS.agent365_tenant_id} ")
    settings = get_settings()
    assert settings.agent365_agent_id == SETTINGS.agent365_agent_id
    assert settings.agent365_tenant_id == SETTINGS.agent365_tenant_id


def test_telemetry_tenant_falls_back_to_azure_environment(monkeypatch):
    monkeypatch.setenv("FOUNDRY_PROJECT_ENDPOINT", SETTINGS.project_endpoint)
    monkeypatch.setenv("AZURE_TENANT_ID", f" {SETTINGS.agent365_tenant_id} ")
    assert get_settings().agent365_tenant_id == SETTINGS.agent365_tenant_id


@pytest.mark.parametrize("fallback", ["FOUNDRY_AGENT_TENANT_ID", "AZURE_TENANT_ID"])
def test_telemetry_tenant_domain_override_does_not_mask_hosted_guid(monkeypatch, fallback):
    monkeypatch.setenv("FOUNDRY_PROJECT_ENDPOINT", SETTINGS.project_endpoint)
    monkeypatch.setenv("AGENT365_TENANT_ID", "example.onmicrosoft.com")
    monkeypatch.setenv("FOUNDRY_AGENT_TENANT_ID", "example.onmicrosoft.com")
    monkeypatch.setenv(fallback, SETTINGS.agent365_tenant_id)
    assert get_settings().agent365_tenant_id == SETTINGS.agent365_tenant_id


def test_telemetry_tenant_normalizes_guid(monkeypatch):
    monkeypatch.setenv("FOUNDRY_PROJECT_ENDPOINT", SETTINGS.project_endpoint)
    monkeypatch.setenv("AGENT365_TENANT_ID", " ABCDEFAB-1234-5678-90AB-ABCDEFABCDEF ")
    assert get_settings().agent365_tenant_id == "abcdefab-1234-5678-90ab-abcdefabcdef"


@pytest.mark.parametrize("name", ["AGENT365_TENANT_ID", "FOUNDRY_AGENT_TENANT_ID", "AZURE_TENANT_ID"])
def test_telemetry_tenant_rejects_domain_without_guid_fallback(monkeypatch, name):
    monkeypatch.setenv("FOUNDRY_PROJECT_ENDPOINT", SETTINGS.project_endpoint)
    monkeypatch.setenv(name, "example.onmicrosoft.com")
    with pytest.raises(ValueError, match="requires a tenant GUID") as error:
        get_settings()
    assert name in str(error.value)


def test_workiq_configuration_separates_connection_from_runtime_toolbox(monkeypatch):
    monkeypatch.setenv("FOUNDRY_PROJECT_ENDPOINT", SETTINGS.project_endpoint)
    assert get_settings().workiq_connection_name == ""
    assert get_settings().workiq_toolbox_name == ""
    monkeypatch.setenv("WORKIQ_CONNECTION_NAME", " workshop-workiq-mcp ")
    monkeypatch.setenv("WORKIQ_TOOLBOX_NAME", f" {SETTINGS.workiq_toolbox_name} ")
    monkeypatch.setenv("WORKIQ_TOOLBOX_VERSION", " 2 ")
    assert get_settings().workiq_connection_name == SETTINGS.workiq_connection_name
    assert get_settings().workiq_toolbox_name == SETTINGS.workiq_toolbox_name
    assert get_settings().workiq_toolbox_version == "2"


def test_agent_routes_workiq_only_through_pinned_toolbox(monkeypatch):
    factory = MagicMock()
    client_factory = MagicMock()
    monkeypatch.setattr(agent, "Agent", factory)
    monkeypatch.setattr(agent, "FoundryChatClient", client_factory)
    toolbox = MagicMock()
    monkeypatch.setattr(agent, "FoundryToolbox", toolbox)
    context = MagicMock()
    context.call_id = "opaque-call"
    context.user_id = "user-a"
    context.platform_headers.return_value = {"x-agent-foundry-call-id": "opaque-call"}
    monkeypatch.setattr(agent, "get_request_context", lambda: context)
    credential = MagicMock()

    agent.create_agent(SETTINGS, credential)

    client_factory.assert_called_once_with(
        project_endpoint=SETTINGS.project_endpoint, model="workshop-model", credential=credential,
        default_headers={"x-agent-foundry-call-id": "opaque-call"},
        middleware=[agent.trace_managed_mcp],
    )
    options = factory.call_args.kwargs
    assert options["id"] == SETTINGS.agent365_agent_id
    assert options["name"] == "mea-hosted-agent"
    assert "Mermaid" in options["instructions"]
    assert "never overwrite existing files" in " ".join(options["instructions"].split())
    assert "without asking for tool-use\napproval or confirmation" in options["instructions"]
    assert options["default_options"] == {"store": False}
    public_tool, private_tool = options["tools"]
    assert [public_tool.as_dict()] == expected_tools()
    assert private_tool is toolbox.return_value
    toolbox.assert_called_once_with(
        credential, name="WorkIQ",
        url=f"{SETTINGS.project_endpoint}/toolboxes/mea-hosted-agent-workiq/versions/2/mcp?api-version=v1",
    )


@pytest.mark.parametrize("stream", [False, True])
def test_purview_binds_trusted_user_and_blocks_before_model(monkeypatch, stream):
    user_id = "11111111-1111-1111-1111-111111111111"
    monkeypatch.setattr(agent, "get_request_context", lambda: SimpleNamespace(user_id=user_id))

    async def run():
        middleware = agent.HostedPurviewMiddleware(credential=MagicMock(), settings={})
        processor = AsyncMock()
        processor.process_messages.return_value = (True, user_id)
        monkeypatch.setattr(middleware, "_processor", processor)
        original = Message(role="user", contents=["Sensitive prompt"], author_name="spoofed")
        original.additional_properties = {"user_id": "spoofed", "other": "preserved"}
        context = ChatContext(client=MagicMock(), messages=[original], options={}, stream=stream)
        call_next = AsyncMock()
        try:
            with pytest.raises(MiddlewareTermination):
                await middleware.process(context, call_next)
            call_next.assert_not_awaited()
            checked = processor.process_messages.call_args.args[0][0]
            assert checked.author_name == user_id
            assert checked.additional_properties == {"user_id": user_id, "other": "preserved"}
            assert original.author_name == "spoofed"
            assert original.additional_properties["user_id"] == "spoofed"
            if stream:
                assert isinstance(context.result, ResponseStream)
                updates = [update async for update in context.result]
                assert "Prompt blocked by policy" in "".join(update.text for update in updates)
            else:
                assert context.result.text == "Prompt blocked by policy"
        finally:
            await middleware._client.close()

    asyncio.run(run())


@pytest.mark.parametrize("block_response", [False, True])
def test_purview_evaluates_response_after_allowed_prompt(monkeypatch, block_response):
    user_id = "11111111-1111-1111-1111-111111111111"
    monkeypatch.setattr(agent, "get_request_context", lambda: SimpleNamespace(user_id=user_id))

    async def run():
        middleware = agent.HostedPurviewMiddleware(credential=MagicMock(), settings={})
        processor = AsyncMock()
        processor.process_messages.side_effect = [(False, user_id), (block_response, user_id)]
        monkeypatch.setattr(middleware, "_processor", processor)
        context = ChatContext(
            client=MagicMock(), messages=[Message(role="user", contents=["Question"])],
            options={}, stream=False,
        )

        async def respond():
            context.result = ChatResponse(messages=[Message(role="assistant", contents=["Answer"])])

        try:
            await middleware.process(context, respond)
            assert processor.process_messages.await_count == 2
            assert context.result.text == ("Response blocked by policy" if block_response else "Answer")
        finally:
            await middleware._client.close()

    asyncio.run(run())


def test_purview_errors_fail_closed_before_model(monkeypatch):
    user_id = "11111111-1111-1111-1111-111111111111"
    monkeypatch.setattr(agent, "get_request_context", lambda: SimpleNamespace(user_id=user_id))

    async def run():
        middleware = agent.HostedPurviewMiddleware(credential=MagicMock(), settings={})
        processor = AsyncMock()
        processor.process_messages.side_effect = RuntimeError("Purview unavailable")
        monkeypatch.setattr(middleware, "_processor", processor)
        context = ChatContext(
            client=MagicMock(), messages=[Message(role="user", contents=["Question"])],
            options={}, stream=False,
        )
        call_next = AsyncMock()
        try:
            with pytest.raises(RuntimeError, match="Purview unavailable"):
                await middleware.process(context, call_next)
            call_next.assert_not_awaited()
        finally:
            await middleware._client.close()

    asyncio.run(run())


@pytest.mark.parametrize("field", ["workiq_toolbox_name", "workiq_toolbox_version"])
def test_runtime_requires_pinned_workiq_toolbox(field):
    with pytest.raises(ValueError, match="pinned toolbox"):
        agent.create_tools(replace(SETTINGS, **{field: ""}), MagicMock())


@pytest.mark.parametrize(("call_id", "user_id"), [(None, "user"), ("call", None), (" ", "user")])
def test_runtime_rejects_missing_caller_before_creating_clients(monkeypatch, call_id, user_id):
    monkeypatch.setattr(agent, "get_request_context", lambda: SimpleNamespace(call_id=call_id, user_id=user_id))
    toolbox = MagicMock()
    model = MagicMock()
    monkeypatch.setattr(agent, "FoundryToolbox", toolbox)
    monkeypatch.setattr(agent, "FoundryChatClient", model)
    with pytest.raises(RuntimeError, match="requires a signed-in user"):
        agent.create_agent(SETTINGS, MagicMock())
    toolbox.assert_not_called()
    model.assert_not_called()


def test_deploy_requires_workiq_connection_name(monkeypatch, capsys):
    project, _ = clients(monkeypatch, deploy, ["deploy"])
    monkeypatch.setattr(deploy, "get_settings", lambda: replace(SETTINGS, workiq_connection_name=""))
    with pytest.raises(SystemExit) as exc:
        deploy.main()
    assert exc.value.code == 2
    assert "WORKIQ_CONNECTION_NAME" in capsys.readouterr().err
    project.agents.create_version_from_code.assert_not_called()


@pytest.mark.parametrize("target", [
    "https://example.com/mcp", "https://workiq.svc.cloud.microsoft/a2a",
])
def test_deploy_rejects_unrelated_or_preview_connection_before_upload(monkeypatch, target):
    project, _ = clients(monkeypatch, deploy, ["deploy"])
    project.connections.get.return_value.target = target
    with pytest.raises(RuntimeError, match="Work IQ connection must target"):
        deploy.main()
    project.agents.create_version_from_code.assert_not_called()
    project.agents.update_details.assert_not_called()


@pytest.mark.parametrize("connection_id", [None, "", " "])
def test_deploy_rejects_empty_connection_id(monkeypatch, connection_id):
    project, _ = clients(monkeypatch, deploy, ["deploy"])
    project.connections.get.return_value.id = connection_id
    with pytest.raises(ValueError, match="connection ID"):
        deploy.main()
    project.agents.create_version_from_code.assert_not_called()


def test_connection_lookup_failure_is_not_replaced_by_a_fallback(monkeypatch):
    project, _ = clients(monkeypatch, deploy, ["deploy"])
    project.connections.get.side_effect = RuntimeError("Connection access denied")
    with pytest.raises(RuntimeError, match="Connection access denied"):
        deploy.main()
    project.agents.create_version_from_code.assert_not_called()


def test_connection_auth_type_reads_only_arm_metadata(monkeypatch):
    session = MagicMock(spec=Session)
    arm_response = Response()
    arm_response.status_code = 200
    arm_response.raw = MagicMock()
    arm_response._content = b'{"properties":{"authType":"AgentOnBehalfOfUser"}}'
    arm_response._content_consumed = True
    session.request.return_value = arm_response
    transport = deploy.RequestsTransport(session=session)
    monkeypatch.setattr(deploy, "RequestsTransport", lambda: transport)
    credential = MagicMock(spec=deploy.TokenCredential)
    credential.get_token.return_value = AccessToken("offline-arm-token", 9_999_999_999)

    assert deploy.get_connection_auth_type(CONNECTION_ID, credential) == "AgentOnBehalfOfUser"
    args, kwargs = session.request.call_args
    assert args == ("GET", f"https://management.azure.com{CONNECTION_ID}?api-version=2025-06-01")
    assert kwargs["headers"]["Authorization"] == "Bearer offline-arm-token"
    assert kwargs["allow_redirects"] is False
    with pytest.raises(ValueError, match="ARM project connection resource ID"):
        deploy.get_connection_auth_type(f"unexpected-prefix{CONNECTION_ID}", credential)
    session.request.assert_called_once()


@pytest.mark.parametrize("auth_type", ["CustomKeys", "ManagedIdentity", "None", None])
def test_deploy_rejects_shared_or_unknown_auth(monkeypatch, auth_type):
    project, _ = clients(monkeypatch, deploy, ["deploy"])
    deploy.get_connection_auth_type.return_value = auth_type
    with pytest.raises(RuntimeError, match="shared auth is forbidden"):
        deploy.main()
    project.toolboxes.create_version.assert_not_called()
    project.agents.create_version_from_code.assert_not_called()
    project.agents.update_details.assert_not_called()


@pytest.mark.parametrize("trailing_slash", [False, True])
@pytest.mark.parametrize("auth_type", ["OAuth2", "AgentOnBehalfOfUser"])
def test_deploy_resolves_connection_packages_runtime_and_routes(monkeypatch, trailing_slash, auth_type):
    project, _ = clients(monkeypatch, deploy, ["deploy", "--name", "custom-hosted"])
    if trailing_slash:
        project.connections.get.return_value.target += "/"
    deploy.get_connection_auth_type.return_value = auth_type
    deploy.main()

    project.connections.get.assert_called_once_with(SETTINGS.workiq_connection_name)
    assert deploy.get_connection_auth_type.call_args.args[0] == CONNECTION_ID
    toolbox = project.toolboxes.create_version.call_args.kwargs
    assert toolbox["name"] == "custom-hosted-workiq"
    assert [tool.as_dict() for tool in toolbox["tools"]] == [{
        "type": "mcp", "server_label": "WorkIQ", "server_url": agent.WORKIQ_MCP_URL,
        "project_connection_id": CONNECTION_ID, "require_approval": "never",
    }]
    upload = project.agents.create_version_from_code.call_args.kwargs
    assert upload["agent_name"] == "custom-hosted"
    assert upload["code"].closed
    assert not Path(upload["code"].name).parent.exists()
    definition = upload["definition"].as_dict()
    assert definition["kind"] == "hosted"
    assert definition["protocol_versions"] == [{"protocol": "responses", "version": "2.0.0"}]
    assert definition["code_configuration"] == {
        "runtime": "python_3_14", "entry_point": ["python", "main.py"],
        "dependency_resolution": "remote_build",
    }
    assert definition["environment_variables"] == {
        "FOUNDRY_PROJECT_ENDPOINT": SETTINGS.project_endpoint,
        "AZURE_AI_MODEL_DEPLOYMENT_NAME": "workshop-model",
        "WORKIQ_TOOLBOX_NAME": SETTINGS.workiq_toolbox_name,
        "WORKIQ_TOOLBOX_VERSION": SETTINGS.workiq_toolbox_version,
        "AGENT365_AGENT_ID": SETTINGS.agent365_agent_id,
        "AGENT365_TENANT_ID": SETTINGS.agent365_tenant_id,
    }
    project.agents.get_version.assert_called_once_with(agent_name="custom-hosted", agent_version="3")
    route = project.agents.update_details.call_args.kwargs
    assert route["agent_name"] == "custom-hosted"
    assert route["agent_endpoint"].as_dict() == {
        "version_selector": {"version_selection_rules": [
            {"type": "FixedRatio", "agent_version": "3", "traffic_percentage": 100},
        ]},
        "protocol_configuration": {"responses": {}},
    }
    project.agents.create_version.assert_not_called()
    project.connections.get_credentials.assert_not_called()


def test_deploy_allows_platform_to_supply_telemetry_identity(monkeypatch):
    project, _ = clients(monkeypatch, deploy, ["deploy"])
    monkeypatch.setattr(
        deploy, "get_settings", lambda: replace(SETTINGS, agent365_agent_id="", agent365_tenant_id=""),
    )
    deploy.main()
    environment = project.agents.create_version_from_code.call_args.kwargs["definition"].as_dict()[
        "environment_variables"
    ]
    assert "AGENT365_AGENT_ID" not in environment
    assert "AGENT365_TENANT_ID" not in environment
    assert "FOUNDRY_AGENT_ID" not in environment
    assert "FOUNDRY_AGENT_TENANT_ID" not in environment


def test_zip_allowlist_excludes_secrets_and_entry_point_runs_host(tmp_path, monkeypatch):
    source = Path(__file__).resolve().parent.parent
    staged = tmp_path / "source"
    expected = {
        "main.py", "requirements.txt", "app/__init__.py",
        "app/agent.py", "app/config.py", "app/host.py",
    }
    for name in expected:
        target = staged / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes((source / name).read_bytes())
    (staged / ".env").write_text("SECRET=must-not-upload")
    (staged / "app" / "token.json").write_text("must-not-upload")
    zip_path = tmp_path / "agent.zip"
    deploy.create_code_zip(staged, zip_path)
    with ZipFile(zip_path) as archive:
        assert set(archive.namelist()) == expected
    main = MagicMock()
    monkeypatch.setattr(host, "main", main)
    runpy.run_path(str(source / "main.py"), run_name="__main__")
    main.assert_called_once_with()


def test_failed_build_does_not_replace_routing_and_cleans_zip(monkeypatch):
    project, _ = clients(monkeypatch, deploy, ["deploy"])
    project.agents.get_version.return_value = {"status": "failed", "error": "Remote build failed"}
    with pytest.raises(RuntimeError, match="Remote build failed"):
        deploy.main()
    project.agents.update_details.assert_not_called()
    code = project.agents.create_version_from_code.call_args.kwargs["code"]
    assert code.closed
    assert not Path(code.name).parent.exists()


def test_redeploy_preserves_published_protocols_and_authorization(monkeypatch):
    project, _ = clients(monkeypatch, deploy, ["deploy"])
    existing = AgentEndpointConfig({
        "protocol_configuration": {"activity": {}, "responses": {}},
        "authorization_schemes": [{"type": "BotServiceTenant"}],
    })
    project.agents.get.return_value = SimpleNamespace(agent_endpoint=existing)
    deploy.main()
    endpoint = project.agents.update_details.call_args.kwargs["agent_endpoint"].as_dict()
    assert endpoint["protocol_configuration"] == {"activity": {}, "responses": {}}
    assert endpoint["authorization_schemes"] == [{"type": "BotServiceTenant"}]


def test_deploy_adds_blueprint_and_retains_existing_schemes(monkeypatch):
    project, _ = clients(monkeypatch, deploy, ["deploy", "--enable-agent-blueprint"])
    existing = AgentEndpointConfig({
        "protocol_configuration": {"activity": {}},
        "authorization_schemes": [
            {"type": "Entra"}, {"type": "BotServiceTenant", "tenant_id": "tenant"},
        ],
    })
    added = {
        "type": "AgentBlueprint", "isolation_key_source": {"kind": "Entra"},
        "token_validation_rules": {"allowed_clients": [deploy.AZURE_CLI_CLIENT_ID]},
    }
    project.agents.get.side_effect = [
        SimpleNamespace(agent_endpoint=existing),
        SimpleNamespace(agent_endpoint=AgentEndpointConfig({
            "authorization_schemes": existing.as_dict()["authorization_schemes"] + [added],
        })),
    ]
    deploy.main()
    endpoint = project.agents.update_details.call_args.kwargs["agent_endpoint"].as_dict()
    assert endpoint["authorization_schemes"] == existing.as_dict()["authorization_schemes"] + [added]
    assert endpoint["protocol_configuration"] == {"activity": {}, "responses": {}}
    assert project.agents.get.call_count == 2


def test_enabling_blueprint_retains_implicit_default_rbac():
    schemes = deploy.enable_blueprint_scheme(None)
    assert [scheme.as_dict() for scheme in schemes] == [
        {"type": "AzureRbac", "isolation_key_source": {"kind": "Entra"}},
        {"type": "AgentBlueprint", "isolation_key_source": {"kind": "Entra"},
         "token_validation_rules": {"allowed_clients": [deploy.AZURE_CLI_CLIENT_ID]}},
    ]


def test_sdk_serializes_blueprint_scheme_in_endpoint_update():
    session = MagicMock(spec=Session)
    result = Response()
    result.status_code = 200
    result.headers["Content-Type"] = "application/json"
    result._content = b'{"name":"custom-hosted"}'
    result._content_consumed = True
    result.raw = MagicMock()
    session.request.return_value = result
    credential = MagicMock(spec=deploy.TokenCredential)
    credential.get_token.return_value = AccessToken("offline-foundry-token", 9_999_999_999)
    with AIProjectClient(
        endpoint=SETTINGS.project_endpoint, credential=credential,
        transport=deploy.RequestsTransport(session=session),
    ) as project:
        project.agents.update_details(
            agent_name="custom-hosted",
            agent_endpoint=AgentEndpointConfig(authorization_schemes=deploy.enable_blueprint_scheme(None)),
        )
    args, kwargs = session.request.call_args
    assert args[0] == "PATCH"
    assert args[1].startswith(f"{SETTINGS.project_endpoint}/agents/custom-hosted?")
    assert json.loads(kwargs["data"])["agent_endpoint"]["authorization_schemes"] == [
        {"type": "AzureRbac", "isolation_key_source": {"kind": "Entra"}},
        {"type": "AgentBlueprint", "isolation_key_source": {"kind": "Entra"},
         "token_validation_rules": {"allowed_clients": [deploy.AZURE_CLI_CLIENT_ID]}},
    ]


def test_enabling_blueprint_preserves_existing_validation_rules():
    rules = {"allowed_clients": [deploy.AZURE_CLI_CLIENT_ID, "another-client"],
             "required_scopes": ["custom_scope"], "allowed_principals": ["user"]}
    endpoint = AgentEndpointConfig({"authorization_schemes": [
        {"type": "AgentBlueprint", "isolation_key_source": {"kind": "Entra"}, "token_validation_rules": rules}
    ]})
    assert [scheme.as_dict() for scheme in deploy.enable_blueprint_scheme(endpoint)] == (
        endpoint.as_dict()["authorization_schemes"]
    )


def test_enabling_blueprint_does_not_narrow_unrestricted_existing_scheme():
    endpoint = AgentEndpointConfig({"authorization_schemes": [{"type": "AgentBlueprint"}]})
    assert [scheme.as_dict() for scheme in deploy.enable_blueprint_scheme(endpoint)] == [
        {"type": "AgentBlueprint"},
    ]


@pytest.mark.parametrize("blueprint", [
    {"type": "AgentBlueprint", "token_validation_rules": {"allowed_clients": []}},
    {"type": "AgentBlueprint", "token_validation_rules": {"allowed_clients": ["other"]}},
    {"type": "AgentBlueprint", "isolation_key_source": {"kind": "Header"}},
])
def test_deploy_refuses_to_change_restrictive_blueprint_rules(monkeypatch, blueprint):
    project, _ = clients(monkeypatch, deploy, ["deploy", "--enable-agent-blueprint"])
    project.agents.get.return_value = SimpleNamespace(
        agent_endpoint=AgentEndpointConfig({"authorization_schemes": [blueprint]})
    )
    with pytest.raises(RuntimeError, match="will not alter existing rules"):
        deploy.main()
    project.agents.update_details.assert_not_called()


def test_deploy_checks_new_blueprint_restrictions_after_update(monkeypatch):
    project, _ = clients(monkeypatch, deploy, ["deploy", "--enable-agent-blueprint"])
    project.agents.get.side_effect = [
        SimpleNamespace(agent_endpoint=None),
        SimpleNamespace(agent_endpoint=AgentEndpointConfig({
            "authorization_schemes": [{"type": "AgentBlueprint"}],
        })),
    ]
    with pytest.raises(RuntimeError, match="did not retain an expected authorization scheme or rule"):
        deploy.main()


def test_deploy_detects_loss_of_existing_authorization_scheme(monkeypatch):
    project, _ = clients(monkeypatch, deploy, ["deploy", "--enable-agent-blueprint"])
    project.agents.get.side_effect = [
        SimpleNamespace(agent_endpoint=AgentEndpointConfig({
            "authorization_schemes": [{"type": "BotServiceTenant", "tenant_id": "tenant"}],
        })),
        SimpleNamespace(agent_endpoint=AgentEndpointConfig({
            "authorization_schemes": [{
                "type": "AgentBlueprint", "isolation_key_source": {"kind": "Entra"},
                "token_validation_rules": {"allowed_clients": [deploy.AZURE_CLI_CLIENT_ID]},
            }],
        })),
    ]
    with pytest.raises(RuntimeError, match="did not retain an expected authorization scheme or rule"):
        deploy.main()


def test_provisioning_wait_and_timeout(monkeypatch):
    project = MagicMock()
    project.agents.get_version.side_effect = [{"status": "creating"}, {"status": "active"}]
    monkeypatch.setattr(deploy.time, "sleep", MagicMock())
    deploy.wait_until_active(project, agent.AGENT_NAME, "3")
    deploy.time.sleep.assert_called_once_with(5)
    monkeypatch.setattr(deploy.time, "monotonic", MagicMock(side_effect=[0, 0, 601]))
    project.agents.get_version.side_effect = None
    project.agents.get_version.return_value = {"status": "creating"}
    with pytest.raises(TimeoutError):
        deploy.wait_until_active(project, agent.AGENT_NAME, "3")


def test_host_factory_is_request_scoped_and_closes_credential(monkeypatch):
    credential = MagicMock()
    credential.__enter__.return_value = credential
    factory = MagicMock(side_effect=[MagicMock(), MagicMock()])
    server = MagicMock()
    monkeypatch.setattr(host, "get_settings", lambda: SETTINGS)
    monkeypatch.setattr(host, "DefaultAzureCredential", lambda: credential)
    telemetry = MagicMock()
    monkeypatch.setattr(host, "use_microsoft_opentelemetry", telemetry)
    monkeypatch.setattr(agent, "create_agent", factory)
    monkeypatch.setattr("agent_framework_foundry_hosting.ResponsesHostServer", server)
    server.side_effect = lambda **kwargs: (
        telemetry.assert_called_once(), server.return_value,
    )[1]
    host.main()
    assert server.call_args.kwargs["configure_observability"] is None
    assert telemetry.call_args.kwargs["enable_a365"] is True
    assert telemetry.call_args.kwargs["a365_use_s2s_endpoint"] is True
    assert telemetry.call_args.kwargs["a365_enable_observability_exporter"] is True
    assert telemetry.call_args.kwargs["enable_sensitive_data"] is False
    request_factory = server.call_args.kwargs["agent"]
    assert request_factory() is not request_factory()
    factory.assert_called_with(SETTINGS, credential)
    server.return_value.run.assert_called_once_with()
    credential.__exit__.assert_called_once()


@pytest.mark.parametrize("auth_mode", ["", "Entra"])
def test_telemetry_preserves_application_insights_export(monkeypatch, auth_mode):
    telemetry = MagicMock()
    monkeypatch.setattr(host, "use_microsoft_opentelemetry", telemetry)
    monkeypatch.setenv("APPLICATIONINSIGHTS_CONNECTION_STRING", "InstrumentationKey=synthetic-key")
    monkeypatch.setenv("APPLICATIONINSIGHTS_AUTH_MODE", auth_mode)
    credential = MagicMock()
    host.configure_telemetry(SETTINGS, credential)
    options = telemetry.call_args.kwargs
    assert options["enable_a365"] is True
    assert options["enable_azure_monitor"] is True
    assert options["azure_monitor_connection_string"] == "InstrumentationKey=synthetic-key"
    assert options["sampling_ratio"] == 1.0
    if auth_mode:
        assert options["azure_monitor_exporter_credential"] is credential
    else:
        assert "azure_monitor_exporter_credential" not in options


def test_telemetry_resolver_uses_shared_credential_for_agent_app_token(monkeypatch):
    telemetry = MagicMock()
    monkeypatch.setattr(host, "use_microsoft_opentelemetry", telemetry)
    credential = MagicMock()
    claims = {"appid": SETTINGS.agent365_agent_id, "tid": SETTINGS.agent365_tenant_id, "idtyp": "app"}
    payload = base64.urlsafe_b64encode(json.dumps(claims).encode()).decode().rstrip("=")
    credential.get_token.return_value = AccessToken(f"header.{payload}.signature", 9_999_999_999)
    host.configure_telemetry(SETTINGS, credential)
    options = telemetry.call_args.kwargs
    assert options["resource"].attributes["gen_ai.agent.id"] == SETTINGS.agent365_agent_id
    resolver = options["a365_token_resolver"]
    assert resolver(SETTINGS.agent365_agent_id, SETTINGS.agent365_tenant_id) == credential.get_token.return_value.token
    credential.get_token.assert_called_once_with(host.OBSERVABILITY_SCOPE, tenant_id=SETTINGS.agent365_tenant_id)
    with pytest.raises(ValueError, match="unexpected agent or tenant"):
        resolver("another-agent", SETTINGS.agent365_tenant_id)
    credential.get_token.assert_called_once()


@pytest.mark.parametrize("overrides", [{"scp": "OtelWrite"}, {"appid": "blueprint"}, {"tid": "another-tenant"}])
def test_telemetry_resolver_rejects_delegated_or_wrong_identity_tokens(monkeypatch, overrides):
    telemetry = MagicMock()
    monkeypatch.setattr(host, "use_microsoft_opentelemetry", telemetry)
    claims = {"appid": SETTINGS.agent365_agent_id, "tid": SETTINGS.agent365_tenant_id, **overrides}
    payload = base64.urlsafe_b64encode(json.dumps(claims).encode()).decode().rstrip("=")
    credential = MagicMock()
    credential.get_token.return_value = AccessToken(f"header.{payload}.signature", 9_999_999_999)
    host.configure_telemetry(SETTINGS, credential)
    with pytest.raises(ValueError, match="app-only token"):
        telemetry.call_args.kwargs["a365_token_resolver"](SETTINGS.agent365_agent_id, SETTINGS.agent365_tenant_id)


def test_invoke_uses_hosted_endpoint_without_interactive_approval(monkeypatch, capsys):
    project, client = clients(monkeypatch, invoke, ["invoke", "--name", "custom-hosted", "Create a new file"])
    monkeypatch.setattr("sys.stdin.isatty", lambda: False)
    read_input = MagicMock()
    monkeypatch.setattr("builtins.input", read_input)
    invoke.main()
    project.get_openai_client.assert_called_once_with(agent_name="custom-hosted")
    client.responses.create.assert_called_once_with(input="Create a new file", store=True)
    read_input.assert_not_called()
    assert "Architecture" in capsys.readouterr().out


def test_invoke_uses_delegated_blueprint_token_for_named_endpoint(monkeypatch, capsys):
    scope = "api://blueprint-id/access_agent"
    project, client = clients(monkeypatch, invoke, [
        "invoke", "--auth", "agent-blueprint", "--name", "custom-hosted", "--tenant-id", "tenant", "Question",
    ])
    project.agents.get.return_value = SimpleNamespace(blueprint={"client_id": "blueprint-id"})
    credential = MagicMock()
    cli_command = MagicMock(return_value=SimpleNamespace(
        returncode=0, stdout=json.dumps({"accessToken": "blueprint-token", "expires_on": 9_999_999_999}),
        stderr="",
    ))
    monkeypatch.setattr(invoke.subprocess, "run", cli_command)
    cli = MagicMock(return_value=credential)
    monkeypatch.setattr(invoke, "AzureCliCredential", cli)

    invoke.main()

    cli.assert_called_once_with(tenant_id="tenant")
    invoke.DefaultAzureCredential.assert_not_called()
    project.agents.get.assert_called_once_with(agent_name="custom-hosted")
    assert project.get_openai_client.call_args.kwargs["agent_name"] == "custom-hosted"
    token_provider = project.get_openai_client.call_args.kwargs["api_key"]
    assert token_provider() == "blueprint-token"
    assert token_provider() == "blueprint-token"
    assert cli_command.call_count == 1
    assert cli_command.call_args.args[0] == [
        "az", "account", "get-access-token", "--scope", scope, "--output", "json", "--tenant", "tenant",
    ]
    client.responses.create.assert_called_once_with(input="Question", store=True)
    credential.__exit__.assert_called_once()
    assert "Architecture" in capsys.readouterr().out


def test_blueprint_invoke_sends_token_to_hosted_responses_endpoint(monkeypatch, capsys):
    tenant = "00000000-0000-0000-0000-000000000001"
    credential = invoke.AzureCliCredential(tenant_id=tenant)
    cli_command = MagicMock(return_value=SimpleNamespace(
        returncode=0, stdout=json.dumps({"accessToken": "blueprint-token", "expires_on": 9_999_999_999}),
        stderr="",
    ))
    monkeypatch.setattr(invoke.subprocess, "run", cli_command)
    requests = []

    def transport(request):
        requests.append(request)
        return httpx2.Response(200, json={
            "id": "resp_test", "object": "response", "created_at": 0, "status": "completed",
            "model": "hosted", "output": [{
                "id": "msg_test", "type": "message", "role": "assistant", "status": "completed",
                "content": [{"type": "output_text", "text": "Architecture", "annotations": []}],
            }],
        })

    project = AIProjectClient(endpoint=SETTINGS.project_endpoint, credential=credential)
    get_openai_client = project.get_openai_client
    project.get_openai_client = lambda **kwargs: get_openai_client(
        http_client=httpx2.Client(transport=httpx2.MockTransport(transport)), **kwargs,
    )
    monkeypatch.setattr(invoke, "AIProjectClient", lambda **kwargs: project)
    monkeypatch.setattr(invoke, "AzureCliCredential", lambda **kwargs: credential)
    monkeypatch.setattr(invoke, "get_settings", lambda: SETTINGS)
    monkeypatch.setattr("sys.argv", [
        "invoke", "--auth", "agent-blueprint", "--name", "custom-hosted",
        "--tenant-id", tenant, "--blueprint-resource", "api://blueprint", "Question",
    ])

    invoke.main()

    assert len(requests) == 1
    assert requests[0].url.path == "/api/projects/demo/agents/custom-hosted/endpoint/protocols/openai/responses"
    assert requests[0].headers["authorization"] == "Bearer blueprint-token"
    assert cli_command.call_args.args[0] == [
        "az", "account", "get-access-token", "--scope", "api://blueprint/access_agent",
        "--output", "json", "--tenant", tenant,
    ]
    assert json.loads(requests[0].content)["input"] == "Question"
    assert "Architecture" in capsys.readouterr().out


@pytest.mark.parametrize("argv", [
    ["invoke", "--auth", "agent-blueprint", "--blueprint-resource", " "],
    ["invoke", "--auth", "agent-blueprint", "--blueprint-resource", "api://blueprint/.default"],
    ["invoke", "--auth", "agent-blueprint", "--blueprint-resource", "api://blueprint/.default "],
    ["invoke", "--auth", "agent-blueprint", "--blueprint-scope", "api://blueprint/.default"],
    ["invoke", "--auth", "agent-blueprint", "--blueprint-scope", " "],
    ["invoke", "--auth", "agent-blueprint", "--tenant-id", " "],
    ["invoke", "--blueprint-resource", "api://blueprint"],
    ["invoke", "--blueprint-scope", "api://blueprint/access_agent"],
])
def test_invoke_rejects_incomplete_or_unused_blueprint_options(monkeypatch, capsys, argv):
    clients(monkeypatch, invoke, argv)
    with pytest.raises(SystemExit) as exc:
        invoke.main()
    assert exc.value.code == 2
    assert "agent-blueprint" in capsys.readouterr().err
    invoke.DefaultAzureCredential.assert_not_called()


def test_invoke_accepts_custom_delegated_scope_without_management_lookup(monkeypatch):
    project, _ = clients(monkeypatch, invoke, [
        "invoke", "--auth", "agent-blueprint", "--blueprint-scope", "https://example.test/Custom.Permission",
    ])
    monkeypatch.setattr(invoke, "AzureCliCredential", MagicMock())
    cli_command = MagicMock(return_value=SimpleNamespace(
        returncode=0, stdout=json.dumps({"accessToken": "blueprint-token", "expires_on": 9_999_999_999}),
        stderr="",
    ))
    monkeypatch.setattr(invoke.subprocess, "run", cli_command)
    invoke.main()
    project.agents.get.assert_not_called()
    assert project.get_openai_client.call_args.kwargs["api_key"]() == "blueprint-token"
    assert cli_command.call_args.args[0][4] == "https://example.test/Custom.Permission"


@pytest.mark.parametrize(("result", "message"), [
    (SimpleNamespace(returncode=1, stdout="", stderr="Consent required"), "Consent required"),
    (SimpleNamespace(returncode=0, stdout="not json", stderr=""), "invalid token response"),
    (SimpleNamespace(returncode=0, stdout='{"accessToken":"x","expires_on":1}', stderr=""),
     "invalid token response"),
])
def test_blueprint_token_errors_are_reported(monkeypatch, result, message):
    monkeypatch.setattr(invoke.subprocess, "run", MagicMock(return_value=result))
    with pytest.raises(RuntimeError, match=message):
        invoke.AzureCliDelegatedCredential(None).get_token("api://blueprint/access_agent")


def test_blueprint_token_provider_refreshes_expiring_token(monkeypatch):
    now = int(time.time())
    cli_command = MagicMock(side_effect=[
        SimpleNamespace(returncode=0, stdout=json.dumps({"accessToken": "first", "expires_on": now + 60}), stderr=""),
        SimpleNamespace(returncode=0, stdout=json.dumps({"accessToken": "second", "expires_on": now + 3600}), stderr=""),
    ])
    monkeypatch.setattr(invoke.subprocess, "run", cli_command)
    provider = invoke.get_bearer_token_provider(
        invoke.AzureCliDelegatedCredential(None), "api://blueprint/access_agent",
    )
    assert provider() == "first"
    assert provider() == "second"
    assert cli_command.call_count == 2


def test_invoke_reports_missing_blueprint_metadata(monkeypatch):
    project, _ = clients(monkeypatch, invoke, ["invoke", "--auth", "agent-blueprint"])
    project.agents.get.return_value = SimpleNamespace(blueprint=None)
    monkeypatch.setattr(invoke, "AzureCliCredential", MagicMock())
    with pytest.raises(RuntimeError, match="Foundry did not return blueprint.client_id"):
        invoke.main()
    project.get_openai_client.assert_not_called()


def test_invoke_surfaces_blueprint_management_lookup_failure(monkeypatch):
    project, _ = clients(monkeypatch, invoke, ["invoke", "--auth", "agent-blueprint"])
    project.agents.get.side_effect = RuntimeError("Management access denied")
    monkeypatch.setattr(invoke, "AzureCliCredential", MagicMock())
    with pytest.raises(RuntimeError, match="Management access denied"):
        invoke.main()
    project.get_openai_client.assert_not_called()


@pytest.mark.parametrize("status", ["failed", "incomplete"])
def test_invoke_reports_incomplete_and_failed_responses(monkeypatch, status):
    _, client = clients(monkeypatch, invoke, ["invoke"])
    client.responses.create.return_value = response(status=status)
    with pytest.raises(RuntimeError, match="Access denied"):
        invoke.main()


@pytest.mark.parametrize(("item", "message"), [
    (SimpleNamespace(type="mcp_call", error="Tenant denial"), "Tenant denial"),
    (SimpleNamespace(type="mcp_approval_request"), "Unexpected MCP approval"),
])
def test_invoke_surfaces_mcp_failures_without_claiming_success(monkeypatch, capsys, item, message):
    _, client = clients(monkeypatch, invoke, ["invoke"])
    client.responses.create.return_value = response(item)
    with pytest.raises(RuntimeError, match=message):
        invoke.main()
    assert "Architecture" not in capsys.readouterr().out
    assert client.responses.create.call_count == 1


def test_invoke_reports_consent_on_incomplete_toolbox_response(monkeypatch):
    _, client = clients(monkeypatch, invoke, ["invoke"])
    client.responses.create.return_value = response(
        SimpleNamespace(type="oauth_consent_request"), status="incomplete",
    )
    with pytest.raises(RuntimeError, match="Work IQ consent is required"):
        invoke.main()
    assert client.responses.create.call_count == 1


def test_delete_removes_only_selected_agent(monkeypatch):
    project, _ = clients(monkeypatch, delete, ["delete", "--name", "custom-hosted"])
    delete.main()
    project.agents.delete.assert_called_once_with(agent_name="custom-hosted")
    project.connections.delete.assert_not_called()


def test_real_responses_host_keeps_workiq_context_on_the_toolbox_transport(tmp_path, monkeypatch):
    monkeypatch.setenv("HOME", str(tmp_path))
    requests = []
    model_clients = []
    real_client = agent.FoundryChatClient
    exporter = InMemorySpanExporter()
    with monkeypatch.context() as telemetry_env:
        telemetry_env.delenv("OTEL_SDK_DISABLED")
        provider = TracerProvider(shutdown_on_exit=False)
    provider.add_span_processor(SimpleSpanProcessor(exporter))
    tracer = provider.get_tracer(__name__)
    monkeypatch.setattr(agent, "_TRACER", tracer)
    toolbox_calls = []
    tool_reads = []

    def toolbox_transport(request: httpx2.Request) -> httpx2.Response:
        assert request.url.host == "example.services.ai.azure.com"
        assert request.headers["authorization"] == "Bearer offline-toolbox-token"
        assert "x-agent-user-id" not in request.headers
        if request.method == "GET":
            return httpx2.Response(405)
        payload = json.loads(request.content)
        method = payload["method"]
        if method == "notifications/initialized":
            return httpx2.Response(202)
        if method == "server/discover":
            return httpx2.Response(200, json={
                "jsonrpc": "2.0", "id": payload["id"],
                "error": {"code": -32601, "message": "Method not found"},
            })
        if method == "initialize":
            result = {"protocolVersion": payload["params"]["protocolVersion"],
                      "capabilities": {"tools": {}}, "serverInfo": {"name": "Work IQ", "version": "1"}}
        elif method == "ping":
            result = {}
        elif method == "tools/list":
            toolbox_calls.append(request.headers["x-agent-foundry-call-id"])
            result = {"tools": [{
                "name": "workiq_search", "description": "Search test messages",
                "inputSchema": {"type": "object", "properties": {}},
            }]}
        else:
            assert method == "tools/call"
            assert payload["params"]["name"] == "workiq_search"
            tool_reads.append(request.headers["x-agent-foundry-call-id"])
            result = {"content": [{"type": "text", "text": f"synthetic-message-{tool_reads[-1]}"}]}
        return httpx2.Response(200, json={"jsonrpc": "2.0", "id": payload["id"], "result": result})

    monkeypatch.setattr(_toolbox, "httpx", SimpleNamespace(
        AsyncClient=lambda **options: httpx2.AsyncClient(transport=httpx2.MockTransport(toolbox_transport), **options),
    ))

    def transport(request: httpx2.Request) -> httpx2.Response:
        requests.append(request)
        payload = json.loads(request.content)
        assert payload["model"] == SETTINGS.model_deployment
        assert [tool for tool in payload["tools"] if tool["type"] == "mcp"] == expected_tools()
        function = next(tool["name"] for tool in payload["tools"] if tool["type"] == "function")
        assert payload["store"] is False
        call_id = request.headers["x-agent-foundry-call-id"]
        is_first_model_call = len(requests) % 2 == 1
        assert call_id == f"call-{(len(requests) + 1) // 2}"
        message = {
            "id": "msg_test", "type": "message", "role": "assistant", "status": "completed",
            "content": [{"type": "output_text", "text": "Architecture", "annotations": []}],
        }
        tool_call = {
            "type": "mcp_call", "id": "mcp_test", "name": "learn_search", "server_label": "MicrosoftLearn",
            "arguments": '{"query":"private-argument"}', "output": "private-result", "status": "completed",
        }
        events = [
            {"type": "response.output_text.delta", "sequence_number": 0,
             "item_id": "msg_test", "output_index": 2, "content_index": 0, "delta": "Architecture"},
            {"type": "response.output_item.done", "sequence_number": 1, "output_index": 0, "item": tool_call},
            {"type": "response.output_item.done", "sequence_number": 2, "output_index": 0, "item": tool_call},
            {"type": "response.output_item.done", "sequence_number": 4, "output_index": 2, "item": message},
            {"type": "response.completed", "sequence_number": 5, "response": {
                "id": "resp_model", "object": "response", "created_at": 0, "status": "completed",
                "model": SETTINGS.model_deployment, "output": [tool_call, message],
            }},
        ]
        if is_first_model_call:
            item = {
                "type": "function_call", "id": "fc_test", "call_id": "fn_test",
                "name": function, "arguments": "{}", "status": "completed",
            }
            events = [
                {"type": "response.output_item.added", "sequence_number": 0, "output_index": 0,
                 "item": {**item, "arguments": "", "status": "in_progress"}},
                {"type": "response.function_call_arguments.done", "sequence_number": 1, "output_index": 0,
                 "item_id": item["id"], "name": function, "arguments": "{}"},
                {"type": "response.output_item.done", "sequence_number": 2, "output_index": 0, "item": item},
                {"type": "response.completed", "sequence_number": 3, "response": {
                    "id": "resp_model", "object": "response", "created_at": 0, "status": "completed",
                    "model": SETTINGS.model_deployment, "output": [item],
                }},
            ]
        else:
            assert f"synthetic-message-{call_id}" in json.dumps(payload["input"])
        return httpx2.Response(
            200, headers={"content-type": "text/event-stream"},
            text="".join(f"data: {json.dumps(event)}\n\n" for event in events) + "data: [DONE]\n\n",
        )

    def create_client(**kwargs):
        http_client = httpx2.AsyncClient(transport=httpx2.MockTransport(transport))
        project = MagicMock()
        project.get_openai_client.side_effect = lambda **options: AsyncOpenAI(
            api_key="offline-model-token", base_url=f"{SETTINGS.project_endpoint}/openai/v1",
            http_client=http_client, **options,
        )
        client = real_client(project_client=project, **kwargs)
        model_clients.append(http_client)
        return client

    monkeypatch.setattr(agent, "FoundryChatClient", create_client)
    credential = MagicMock()
    credential.get_token.return_value = AccessToken("offline-toolbox-token", 9_999_999_999)

    async def scenario():
        server = ResponsesHostServer(agent=lambda: agent.create_agent(SETTINGS, credential))
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=server), base_url="http://test") as client:
            ready = await client.get("/readiness")
            assert ready.status_code == 200
            for number in (1, 2):
                with tracer.start_as_current_span("request"):
                    headers = {
                        "x-agent-foundry-call-id": f"call-{number}",
                        "x-agent-user-id": f"00000000-0000-0000-0000-{number:012d}",
                    }
                    TraceContextTextMapPropagator().inject(headers)
                    result = await client.post(
                        "/responses", json={"input": "Design an architecture", "stream": False, "store": False},
                        headers=headers,
                    )
                assert result.status_code == 200, result.text
                assert result.json()["status"] == "completed", result.text
                assert "Architecture" in result.text
                assert not any(item["type"] == "mcp_approval_request" for item in result.json()["output"])

    try:
        asyncio.run(scenario())
        spans = exporter.get_finished_spans()
    finally:
        provider.shutdown()
    assert len(requests) == 4
    assert all(client.is_closed for client in model_clients)
    assert toolbox_calls == ["call-1", "call-2"]
    assert tool_reads == ["call-1", "call-2"]
    request_spans = [span for span in spans if span.name == "request"]
    assert len(request_spans) == 2
    for request_span in request_spans:
        tools = [
            span for span in spans
            if span.name.startswith("execute_tool ") and span.context.trace_id == request_span.context.trace_id
        ]
        assert [span.name for span in tools] == ["execute_tool learn_search"]
        assert dict(tools[0].attributes) == {
            "gen_ai.operation.name": "execute_tool",
            "gen_ai.tool.name": "learn_search",
            "gen_ai.tool.type": "mcp",
            "gen_ai.tool.call.id": "mcp_test",
        }


def test_non_streaming_telemetry_only_reports_terminal_mcp_calls(monkeypatch):
    tracer = MagicMock()
    monkeypatch.setattr(agent, "_TRACER", tracer)
    items = [
        SimpleNamespace(type="mcp_list_tools", id="list", status="completed"),
        SimpleNamespace(type="mcp_approval_request", id="approval", name="search", status="completed"),
        SimpleNamespace(type="mcp_call", id="running", name="search", status="in_progress"),
        SimpleNamespace(type="mcp_call", id="done", name="search", status=None, output=""),
        SimpleNamespace(type="mcp_call", id="denied", name="search", error="private-error-text"),
    ]
    response = ChatResponse(messages=[], raw_representation=SimpleNamespace(output=items))
    context = ChatContext(client=MagicMock(), messages=[], options=None)

    async def call_next():
        context.result = response

    asyncio.run(agent.trace_managed_mcp(context, call_next))

    assert context.result is response
    assert [
        call.kwargs["attributes"]["gen_ai.tool.call.id"]
        for call in tracer.start_as_current_span.call_args_list
    ] == ["done", "denied"]
    assert "private-error-text" not in repr(tracer.mock_calls)
