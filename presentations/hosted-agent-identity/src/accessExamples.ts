import type { Scheme } from './scenarios';

function callerExample(scope: string) {
  return `import os

from azure.identity import InteractiveBrowserCredential, get_bearer_token_provider
from openai import OpenAI

scope = ${scope}

with InteractiveBrowserCredential(
    tenant_id=os.environ["TENANT_ID"],
    client_id=os.environ["CLIENT_APP_ID"],
    redirect_uri="http://localhost",
) as credential:
    token_provider = get_bearer_token_provider(credential, scope)
    with OpenAI(
        base_url=os.environ["AGENT_OPENAI_BASE_URL"],
        api_key=token_provider,
    ) as client:
        response = client.responses.create(input="Hello! What do you do?")

for item in response.output:
    if item.type == "oauth_consent_request":
        raise RuntimeError("Tool consent needs a consent-capable client.")
    if item.type == "mcp_call" and item.error:
        raise RuntimeError("A downstream MCP tool call failed.")
    if item.type == "mcp_approval_request":
        raise RuntimeError("A tool call needs approval in a capable client.")
if response.status != "completed":
    raise RuntimeError(f"Agent response did not complete: {response.status}")
print(response.output_text)`;
}

export const accessPythonExamples: Record<Scheme, string> = {
  AzureRbac: callerExample('"https://ai.azure.com/.default"'),
  AgentBlueprint: callerExample('os.environ["AGENT_BLUEPRINT_SCOPE"]'),
};

export const inspectEndpointExample = `import json
import os

from azure.ai.projects import AIProjectClient
from azure.identity import DefaultAzureCredential

# Operator management access: uses a Foundry token and requires read permission.
with DefaultAzureCredential() as credential:
    with AIProjectClient(
        endpoint=os.environ["PROJECT_ENDPOINT"],
        credential=credential,
    ) as project:
        agent = project.agents.get(agent_name=os.environ["AGENT_NAME"])
        endpoint = agent.agent_endpoint
        if endpoint is None:
            raise RuntimeError("Agent has no endpoint configuration.")
        if endpoint.authorization_schemes is None:
            raise RuntimeError("Authorization schemes were not returned.")
        print(json.dumps({
            "blueprint_client_id": (agent.blueprint or {}).get("client_id"),
            "authorization_schemes": [
                scheme.as_dict() for scheme in endpoint.authorization_schemes
            ],
        }, indent=2))`;

function workloadExample(scope: string) {
  return `import os

from azure.identity import CertificateCredential, get_bearer_token_provider
from openai import OpenAI

scope = ${scope}

# Keep the certificate/private key outside source control.
with CertificateCredential(
    tenant_id=os.environ["TENANT_ID"],
    client_id=os.environ["CLIENT_APP_ID"],
    certificate_path=os.environ["CLIENT_CERTIFICATE_PATH"],
) as credential:
    token_provider = get_bearer_token_provider(credential, scope)
    with OpenAI(
        base_url=os.environ["AGENT_OPENAI_BASE_URL"],
        api_key=token_provider,
    ) as client:
        response = client.responses.create(
            input="Describe your public capabilities without using user tools."
        )

if any(item.type == "oauth_consent_request" for item in response.output):
    raise RuntimeError("App-only access cannot complete delegated user consent.")
for item in response.output:
    if item.type == "mcp_call" and item.error:
        raise RuntimeError("A downstream MCP tool call failed.")
    if item.type == "mcp_approval_request":
        raise RuntimeError("A tool call needs approval in a capable client.")
if response.status != "completed":
    raise RuntimeError(f"Agent response did not complete: {response.status}")
print(response.output_text)`;
}

export const workloadPythonExamples: Record<Scheme, string> = {
  AzureRbac: workloadExample('"https://ai.azure.com/.default"'),
  AgentBlueprint: workloadExample('os.environ["AGENT_BLUEPRINT_RESOURCE"].rstrip("/") + "/.default"'),
};
