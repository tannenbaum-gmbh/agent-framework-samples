# Microsoft Enterprise Architect Hosted

A separate **Foundry hosted agent** with the same sources as
[`microsoft-enterprise-architect-prompt`](../microsoft-enterprise-architect-prompt):
**Work IQ MCP provides all Microsoft 365 tools**, including SharePoint and
OneDrive documents, mail, Teams, calendars, and available agents.
**Microsoft Learn MCP** verifies Azure guidance against official documentation.
There is no toolbox, separate SharePoint MCP, or web-search tool.

Unlike the prompt sample, **your Python code owns the Agent Framework agent**.
Foundry builds the uploaded source ZIP and runs the Responses host on managed
compute. No Docker, container registry, custom bot host, or prompt-agent
deployment is required. The existing prompt agent is not changed or invoked.
The default resource name is `mea-hosted-agent`; the display name for publishing
is **Microsoft Enterprise Architect Hosted**.

```text
CLI / Foundry playground / published Teams personal chat
                         |
          Foundry hosted Python Responses server
                         |
           Agent Framework + FoundryChatClient
                         |
    Microsoft Learn MCP + Foundry Toolbox -> Work IQ MCP
                         |
    SharePoint / OneDrive / Mail / Teams / Calendar / Agents
```

Microsoft Learn is a public, model-side `MCPTool`. Work IQ is exposed to the host
through a dedicated Foundry Toolbox, backed by an existing delegated connection
to `https://workiq.svc.cloud.microsoft/mcp`. Both are configured with
`require_approval="never"` and no `allowed_tools` restrictions. The full live catalogs are exposed;
no client-side allowlist freezes the available tools. Use live schemas rather
than assuming resource paths or supported operations.

Explicitly requested, authorized writes and actions can execute without confirmation prompts.
Work IQ is required; there is no private-tools opt-out. Use only a disposable
tenant and synthetic data. OAuth consent, source permissions, administrator
consent, and tenant policy still apply. Work IQ blocks mutations by default;
exposing a tool does not prove that the tenant allows it.

**Why the hosted path differs:** the prompt agent's tool is executed as part of
a Foundry invocation that already has the signed-in caller. The old hosted
sample put Work IQ on a separate model call authenticated as the host. Passing a
project connection ID (or forwarding the call ID only to the model endpoint)
did not establish caller-bound Work IQ authorization at that boundary.

The hosting SDK's `FoundryToolbox` forwards the current opaque call ID on
toolbox MCP requests. The host credential authenticates to Foundry; the
toolbox resolves the signed-in caller and applies the downstream delegated
connection. The runtime rejects turns missing the platform user ID or call ID.
It never retries Work IQ as the host or another user. No user token or OAuth
client secret is packaged, and model response storage remains disabled.

## Prerequisites and connections

- Python 3.10+ locally; the managed source deployment uses `python_3_14`.
- A Foundry project and a model deployment supporting MCP. Use the actual
  deployment name; the default is `gpt-5.3-codex-2`. The shared
  [`infra/`](../../infra) supplies the project/model, not hosted-agent
  deployment permissions.
- `az login`; **Foundry Project Manager** at project scope for deployment and
  ARM read access to the Work IQ project connection for deployment. Check
  current invocation roles and availability in
  the [hosted-agent source deployment guide](https://learn.microsoft.com/azure/foundry/agents/how-to/deploy-hosted-agent-code).
- Outbound access from the hosted runtime to Foundry and the MCP services.
- A disposable Microsoft 365 workshop tenant, synthetic data, two users, and an
  administrator for consent, source permissions, billing, policy, and Teams
  distribution.

Reuse the prompt sample's setup in the **same Foundry project**:

1. [Connect Work IQ](../microsoft-enterprise-architect-prompt/README.md#connect-work-iq-once)
   targeting `https://workiq.svc.cloud.microsoft/mcp`, not preview A2A.
   For native Teams publishing and a first-use Work IQ consent screen, use
   the `OAuth2` connection setup in that guide. This is per-user OAuth
   passthrough, not Entra's `AgentOnBehalfOfUser` token exchange.
   For literal Entra OBO, use a separate `AgentOnBehalfOfUser` connection
   with `api://workiq.svc.cloud.microsoft/WorkIQAgent.Ask`, configure the
   [agent blueprint endpoint and delegated consent](https://learn.microsoft.com/azure/foundry/agents/how-to/configure-user-delegation),
   and invoke with a blueprint-audience user token. See the
   [Bicep connection setup](#work-iq-agentonbehalfofuser-connection-preview)
   below. Teams publishing's Bot
   Service authorization alone does not establish blueprint access. Use
   `OAuth2` for the Teams pilot unless blueprint delegation is verified on
   that surface. Entra consent may already have been granted by an admin.
2. Verify the full Work IQ catalog, including SharePoint retrieval. Configure
   only the supported mutation exercises needed in the disposable tenant
   using [Work IQ policy governance](https://learn.microsoft.com/microsoft-365/copilot/extensibility/work-iq/mcp/policy-governance-mcp).
   Do not broadly enable writes or bypass tenant-policy denials.
3. [Upload the fictional guidelines](../microsoft-enterprise-architect-prompt/README.md#upload-the-internal-guidelines)
   from [`../enterprise-architect-prompt-agent/internal-guidelines/`](../enterprise-architect-prompt-agent/internal-guidelines/)
   to your disposable SharePoint site. Preserve filenames and SEC/REL/GOV/COST
   IDs; give participants read access and use a controlled output folder.
   Deployment does not upload documents or create a vector store.

Deployment creates the Work IQ toolbox; no separate SharePoint connection is needed. A connection configured
only in Copilot Studio is not automatically a Foundry connection. Missing
consent, permissions, billing, or unsupported schemas must be resolved at the
source; the code never substitutes fixtures, another user, or another server.

## Configure and deploy

Run from this directory:

```bash
cd samples/microsoft-enterprise-architect-hosted
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Edit the endpoint, model deployment, and Work IQ connection name.
set -a
source .env
set +a
az login

python -m app.deploy
python -m app.invoke
```

Environment files are not loaded automatically; source only trusted shell values.
No tokens or secrets belong in `.env`.

Deployment requires `WORKIQ_CONNECTION_NAME`. Before uploading, it verifies the
connection's MCP target and reads its ARM auth type (not its credentials).
Anything other than `OAuth2` or `AgentOnBehalfOfUser` is rejected. It creates a
version of `<agent-name>-workiq` with that connection and pins the hosted
runtime to that version. Microsoft Learn needs no connection.

Only `main.py`, `requirements.txt`, `app/__init__.py`, `app/agent.py`,
`app/config.py`, and `app/host.py` are packaged. Foundry installs dependencies
remotely, creates a **hosted** version advertising Responses **2.0.0**, and runs
`python main.py`. The deployer waits up to ten minutes for `active`, then routes
100% of the named endpoint to that version. Existing protocol settings and
authorization schemes, including Teams publishing, are preserved. No routing
change happens on provisioning failure. Failed versions remain for
troubleshooting; the temporary local ZIP is always removed.
`--enable-agent-blueprint` additionally opts in to the endpoint authorization
change described below.

The runtime receives only non-secret endpoint/model values and
`WORKIQ_TOOLBOX_NAME` and `WORKIQ_TOOLBOX_VERSION`. A bare local Responses
request does not have Foundry's signed-in caller context; use a deployed
endpoint to exercise Work IQ. Model selection
prefers `FOUNDRY_MODEL_DEPLOYMENT`, then `AZURE_AI_MODEL_DEPLOYMENT_NAME`, then
the sample default.

For migration, remove any old `WORKIQ_CONNECTION_ID`, set
`WORKIQ_CONNECTION_NAME`, and redeploy. If anyone may have received another
user's data, disable the affected Teams distribution now and follow your
incident-response process. Use a separate agent name for a synthetic-data
pilot rather than immediately routing the existing Teams endpoint to the fix.

Rerunning deployment creates another version and switches endpoint traffic.
Use `--name custom-mea-hosted` on **deploy, invoke, and delete** to isolate
another deployment. Invocation uses the named hosted endpoint, not
`agent_reference` or the prompt sample's `--version` option.

### Work IQ AgentOnBehalfOfUser connection (preview)

[`workiq-agent-obo.bicep`](workiq-agent-obo.bicep) creates a separate project
connection with the [documented Work IQ delegated scope and properties](https://learn.microsoft.com/azure/foundry/agents/how-to/configure-user-delegation#configure-agentonbehalfofuser-preview).
It targets an **existing** project; it does not create an account or project,
configure the agent endpoint, or grant consent.

The connection uses ARM API `2025-04-01-preview` as an **unverified version
assumption**. The published Bicep schema doesn't list this preview auth type
or `scopes`, so the template uses `any()` to bypass Bicep's type checking.
That does not guarantee that the Azure resource provider accepts or persists
the properties. A successful compilation is not a successful live deployment.

Configure the existing agent endpoint with `AgentBlueprint` first, as described
in [Agent blueprint authentication](#agent-blueprint-authentication-preview).
Use the same agent's blueprint when granting Work IQ delegated permission and
consent. A separate agent name has its own blueprint and may need separate
consent. Keep the existing OAuth connection for rollback.

The following **Bash** example reads the existing connection's ARM ID from the
project endpoint in the trusted `.env`, rather than deriving account or project
names from the hostname. It requires `az login`, Foundry connection-read access,
and permission to deploy project connections. Run it from this directory after
editing `.env` to name an existing project connection:

```bash
(
  set -euo pipefail
  set -a
  source .env
  set +a
  : "${FOUNDRY_PROJECT_ENDPOINT:?Set the project endpoint in .env}"
  : "${WORKIQ_CONNECTION_NAME:?Set an existing connection name in .env}"

  encoded_name=$(python -c 'import sys; from urllib.parse import quote; print(quote(sys.argv[1], safe=""))' "$WORKIQ_CONNECTION_NAME")
  connection_id=$(az rest --method get --resource https://ai.azure.com \
    --url "${FOUNDRY_PROJECT_ENDPOINT%/}/connections/${encoded_name}?api-version=v1" \
    --query id -o tsv)
  IFS=/ read -r -a id <<< "$connection_id"
  if [[ ${#id[@]} -ne 13 || -n ${id[0]} ||
        ${id[1],,} != subscriptions || ${id[3],,} != resourcegroups ||
        ${id[5],,} != providers || ${id[6],,} != microsoft.cognitiveservices ||
        ${id[7],,} != accounts || ${id[9],,} != projects ||
        ${id[11],,} != connections ]]; then
    echo "Expected an ARM project connection ID; resolve the project ARM ID manually instead." >&2
    exit 1
  fi
  for index in 2 4 8 10 12; do
    if [[ -z ${id[$index]} || ${id[$index]} == . || ${id[$index]} == .. ]]; then
      echo "Invalid project connection ID." >&2
      exit 1
    fi
  done

  # Choose a name not already used by any connection in this project.
  new_connection=WorkIQAgentOBO
  az deployment group what-if \
    --subscription "${id[2]}" --resource-group "${id[4]}" \
    --template-file workiq-agent-obo.bicep \
    --parameters foundryAccountName="${id[8]}" foundryProjectName="${id[10]}" \
                 connectionName="$new_connection"
)
```

Inspect the what-if result: it must target the intended project and **create** a
new connection. Stop if it would modify an existing one; ARM deployment can
overwrite a connection with the same name. After review, rerun the block with
`what-if` replaced by `create`. If the existing connection lookup or ARM ID
validation fails, obtain the project's subscription, resource group, account
and project names from an administrator and supply them directly to the same
deployment command. Do not guess from the endpoint hostname.

After creation, read the connection's non-secret ARM metadata and check the
returned target, `authType`, and scopes. For example, copy the deployment's
`connectionResourceId` output and run:

```bash
CONNECTION_ARM_ID='<connectionResourceId from deployment output>'
az rest --method get \
  --url "https://management.azure.com${CONNECTION_ARM_ID}?api-version=2025-06-01" \
  --query '{target:properties.target,authType:properties.authType,scopes:properties.scopes,metadata:properties.metadata}' \
  -o json
```

A missing or altered property, or an unsupported API error, requires
investigation with Foundry; do not assume OBO works. Once verified, set
`WORKIQ_CONNECTION_NAME=WorkIQAgentOBO` in `.env` (or use your chosen new
name), source it again, and deploy a new hosted version with
`python -m app.deploy --enable-agent-blueprint`. This routes 100% of the named
endpoint to the new version. Invoke with
`python -m app.invoke --auth agent-blueprint` and test a Work IQ call as a
signed-in user. Blueprint-audience tokens are not themselves Work IQ tokens:
Foundry must obtain a delegated downstream token, subject to Work IQ consent
and tenant policy. Retain the old OAuth connection to roll back.

### Agent blueprint authentication (preview)

By default, `app.invoke` uses `DefaultAzureCredential` to request a Foundry
token and requires the endpoint's `AzureRbac` (or `Entra`) scheme and an
appropriate Azure role. To opt in to delegated Agent Blueprint access:

```bash
# Sign in as the intended user, not a service principal.
az login --tenant "<tenant-id>"
python -m app.deploy --enable-agent-blueprint
```

This creates and routes a new hosted version. After it becomes active, deployment
reads the endpoint, preserves its existing schemes and protocols, adds
`AgentBlueprint` with Entra isolation and an Azure CLI-only `allowed_clients`
list if absent, and reads it back. If the endpoint or its scheme array is absent,
it explicitly retains the default `AzureRbac` scheme. The update replaces the
whole array; avoid concurrent endpoint changes. Check the returned configuration
after deployment. If verification fails, the update may already have taken effect.

If `AgentBlueprint` already exists, deployment **does not change** its rules:
an omitted client list remains unrestricted for delegated clients, while a
list excluding Azure CLI or header-based isolation causes an error before
routing. An empty `allowed_clients` list blocks all requests. Review existing
audience, tenant, principal, and required-scope restrictions too; allowing
Azure CLI alone doesn't guarantee access. See
[token-validation rules](https://learn.microsoft.com/azure/foundry/agents/how-to/configure-agent-endpoint-authorization#token-validation-rules).

To inspect the blueprint ID and all endpoint schemes with management access:

```bash
az rest --method get --resource https://ai.azure.com \
  --url "${FOUNDRY_PROJECT_ENDPOINT%/}/agents/mea-hosted-agent?api-version=v1" \
  --query '{blueprint:blueprint.client_id,schemes:agent_endpoint.authorization_schemes}' -o json
```

Replace the agent name for a custom deployment. If an existing nonempty
`allowed_clients` list must also allow Azure CLI, have an authorized endpoint
administrator add `04b07795-8ddb-461a-bbee-02f9e1bf7b46` to that list using
the documented endpoint PATCH. Retain the other client IDs, validation rules,
and **all** other authorization schemes; the PATCH replaces the entire array.
Read it back before rerunning deployment. Do not convert an omitted list to a
restricted list or change header isolation without reviewing existing clients.

For normal Azure CLI user login, the caller application ID is
`04b07795-8ddb-461a-bbee-02f9e1bf7b46`, **not** the blueprint ID. The
endpoint's `allowed_clients` rule controls endpoint acceptance; it does not
grant the Azure CLI application permission to obtain a token. An administrator
or blueprint owner must separately preauthorize Azure CLI for the blueprint's
delegated permission (normally `access_agent`), or arrange appropriate user or
admin consent as described in
[agent blueprint access](https://learn.microsoft.com/azure/foundry/agents/how-to/configure-agent-endpoint-authorization#authorize-the-client-to-request-an-agent-blueprint-token).
This can require tenant administrator action. Allowlisting a client also affects
app-only endpoint authorization; don't add other client IDs without reviewing
their access. The sample does not modify Entra registrations or grant consent.

Once configured:

```bash
python -m app.invoke --auth agent-blueprint "What can you do?"
```

The invocation reuses the Azure CLI session and requests the delegated scope
`api://<blueprint-client-id>/access_agent`; it does not exchange a Foundry
token. It uses `az account get-access-token --scope` because the Python
`AzureCliCredential` converts its input to a resource rather than requesting
the explicit delegated scope. The token provider caches and refreshes the
result. A new sign-in or consent may still be required by tenant policy.
The script queries the named agent's `blueprint.client_id` with
`AzureCliCredential` using Foundry management access. This lookup needs a
Foundry role. The CLI client ID identifies the caller and cannot be inferred
from the agent's blueprint ID.

If the resource URI is customized, the metadata is unavailable, or the caller
has endpoint access but no management access, supply the actual resource URI
and skip the lookup:

```bash
python -m app.invoke --auth agent-blueprint \
  --blueprint-resource "api://<actual-blueprint-resource>" \
  --tenant-id "<tenant-id>" "What can you do?"
```

This option appends `/access_agent`. If the delegated permission name is also
customized, supply the complete permission instead:

```bash
python -m app.invoke --auth agent-blueprint \
  --blueprint-scope "api://<actual-blueprint-resource>/<delegated-permission>" \
  --tenant-id "<tenant-id>" "What can you do?"
```

Use the configured resource and permission, not an `allowed_audiences`
override. The invocation uses the same named endpoint as the default path.
Test allowed and denied users and clients against the deployed endpoint.

For `AgentOnBehalfOfUser`, also configure the Work IQ connection and downstream
delegated permissions/consent as described in
[user delegation](https://learn.microsoft.com/azure/foundry/agents/how-to/configure-user-delegation).
Blueprint endpoint access alone does not grant Work IQ access. This CLI option
is intended for delegated user authentication, not app-only tokens: the hosted
agent requires a signed-in user and call ID for Work IQ. Live endpoint acceptance,
delegation, and caller isolation must be verified in the target tenant.

## Invoke

```bash
python -m app.invoke \
  "Use the guidelines in <guideline-folder-link> on <site-url> to design supplier invoice automation. Cite internal requirement IDs and Microsoft documentation."
python -m app.invoke \
  "Read the requirements from my test Teams chat <chat-id>, message <message-id>, and propose an architecture."
python -m app.invoke \
  "Read my workshop architecture review meeting agenda. Do not modify my calendar."
python -m app.invoke \
  "In <site-url>, library <library-id>, folder <folder-id>, check that architecture-review-unique.md does not exist. Create that NEW Markdown file with this synthetic content: Invoice automation review; owner Workshop Team. Read it back. Never overwrite."
```

### Verify Agent 365 tool telemetry

The sample uses the Foundry host's existing OpenTelemetry configuration. It
adds an `execute_tool` span when the model response reports a completed or
failed Microsoft Learn MCP call. Work IQ calls now execute as Agent Framework
tools through the toolbox, not as model-side `mcp_call` items. The Microsoft
Learn span includes the tool name, type, and call ID,
not the tool arguments, results, or error text. Its duration is not the remote
tool's execution time. Work IQ execution and delegated OAuth stay with Foundry.

With [Agent 365 observability configured](https://learn.microsoft.com/azure/foundry/agents/how-to/grant-agent-365-permissions),
deploy the updated version and ask the published agent to verify a public Azure
fact using Microsoft Learn MCP. First check the Foundry trace for `execute_tool`,
then check the agent's Activity and Single Agent Map in the Microsoft 365 admin
center. If the span exists but Activity is missing, check the hosted runtime's
Agent 365 exporter logs before changing tool instrumentation.

Calls use existing credentials and do not require tool-use approval. Azure CLI
may require a prior interactive sign-in. Unexpected
MCP approval requests fail with a redeployment instruction rather than being
silently approved. Failed/incomplete responses, MCP errors, and OAuth consent
requests are reported explicitly. Complete consent in the trusted Foundry
playground as the intended participant and retry; verify private reads from
the hosted endpoint before claiming Microsoft 365 connectivity.

Each CLI invocation starts a **fresh response chain** using `store:true` for
host-managed state. Response and session state can persist under Foundry's
retention settings; this is not the prompt sample's create/delete-conversation
lifecycle. Never share response IDs or user sessions. `--debug` exposes full
responses and potentially private tool data.

Use exact live schemas for entities, actions, functions, and binary reads.
Do not claim to parse PDF/DOCX content without readable evidence. For new
files, conflict checks and no-overwrite rules are model instructions, not
atomic create-only enforcement. A partial folder listing is not proof of no
conflict. Use a verified new filename in a controlled folder and read it back.

## Workshop, safety, and Teams

Reuse the prompt sample's [facilitator guide](../microsoft-enterprise-architect-prompt/WORKSHOP.md)
and [synthetic fixtures](../microsoft-enterprise-architect-prompt/fixtures).
Run retrieval, requested changes, tenant-policy denial, confidentiality, and
prompt-injection exercises against `mea-hosted-agent`. Replace prompt creation
commands with `app.deploy` and omit `--version` from CLI invocations. Record
the **hosted version**, user, surface, source permissions, and actual tool
traces. The prompt agent does not need to be deployed.

For Teams, follow the current
[Foundry native publishing guide](https://learn.microsoft.com/azure/foundry/agents/how-to/publish-copilot):
open **mea-hosted-agent**, select the tested active version, and choose
**Publish > Teams and Microsoft Copilot**. Use **Microsoft Enterprise Architect
Hosted** and a description stating full Microsoft 365 work-context access and
explicitly requested actions without per-call approvals. Start with **Just
you**, then obtain tenant approval before organization-wide distribution.
Foundry handles bot registration; adding the agent to Teams grants no mailbox
or SharePoint access. For private-network projects, use the publishing guide's
REST path without opening account-wide public access.

**Release gate:** In two Teams personal chats, use fresh synthetic accounts A
and B. Give each an exclusive test message. Have A consent and retrieve A's
message. Before B consents, confirm B gets a consent prompt or a denial, not
A's data. After B consents, verify each can retrieve only their own message and
that explicit cross-user reads fail in both directions. Repeat in existing
chats and after reconnecting. If consent or caller isolation fails, do not
distribute. Keep private data in personal chats, not groups/channels.

Confidentiality, injection resistance, and no-overwrite rules are model
instructions, **not DLP or authorization enforcement**. Rely on source
permissions, tenant policy, consent, and real protections. Never send private
content to public tools. Use synthetic data only. A refusal is not proof of
source enforcement; record unavailable live checks as **not verified**.

## Cleanup

Remove published Teams distribution first, then delete this sample's agent
**and all its versions**, including failed builds and endpoint routing:

```bash
python -m app.delete
# For a custom deployment:
python -m app.delete --name custom-mea-hosted
```

This leaves shared project/model resources, connections, toolbox versions,
the prompt agent, and SharePoint content intact. Manually remove only
workshop-created files. Hosted compute, builds, model calls, and M365 tools may
incur charges.

## Offline checks

```bash
pip install -r requirements-dev.txt
pytest
```

Tests cover direct MCP payloads with full catalogs and no per-call approvals,
connection resolution/validation, ZIP contents, hosted deployment/routing and
failure handling, published protocol preservation, resource cleanup, CLI
blueprint token selection and
error reporting, and the real Responses host and Foundry chat client's
MCP serialization, caller-context forwarding, and connection cleanup using
mocked HTTP. They do **not** verify live provisioning, consent/billing, source
permissions, model safety, MCP availability, or Teams publishing. Those require
the live workshop checks above.
