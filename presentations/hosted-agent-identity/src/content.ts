import type { EndpointStageId, Scheme } from './scenarios';

export type NodeId = 'caller' | 'endpoint' | 'sandbox' | 'token' | 'toolbox' | 'data' | 'learn' | 'telemetry';
export type Evidence = 'Microsoft Learn' | 'Sample implementation' | 'Observed + documented' | 'Documentation caveat';
export type SourceId = keyof typeof sources;

const learn = 'https://learn.microsoft.com/en-us/';
const repo = 'https://github.com/tannenbaum-gmbh/agent-framework-samples/blob/45984170f1432d6d8edb6432da1c9a8a69fc4508/';

export const sources = {
  endpoint: { title: 'Agent endpoint authorization', url: `${learn}azure/foundry/agents/concepts/agent-endpoint-authorization`, kind: 'Microsoft Learn' },
  configure: { title: 'Configure endpoint authorization', url: `${learn}azure/foundry/agents/how-to/configure-agent-endpoint-authorization`, kind: 'Microsoft Learn' },
  contract: { title: 'Hosted-agent runtime contract', url: `${learn}azure/foundry/agents/concepts/hosted-agent-contract`, kind: 'Microsoft Learn' },
  tokens: { title: 'Hosted-agent token service', url: `${learn}azure/foundry/agents/concepts/hosted-agent-token-service`, kind: 'Microsoft Learn' },
  identity: { title: 'Agent identity concepts', url: `${learn}azure/foundry/agents/concepts/agent-identity`, kind: 'Microsoft Learn' },
  toolbox: { title: 'Toolbox authentication', url: `${learn}azure/foundry/agents/how-to/tools/tool-authentication`, kind: 'Microsoft Learn' },
  integration: { title: 'Use a toolbox with a hosted agent', url: `${learn}azure/foundry/agents/how-to/tools/use-toolbox-hosted-agent`, kind: 'Microsoft Learn' },
  delegation: { title: 'Configure user delegation', url: `${learn}azure/foundry/agents/how-to/configure-user-delegation`, kind: 'Microsoft Learn' },
  distro: { title: 'Microsoft OpenTelemetry Distro', url: `${learn}microsoft-agent-365/developer/microsoft-opentelemetry`, kind: 'Microsoft Learn' },
  obsAuth: { title: 'Observability authentication setup', url: `${learn}microsoft-agent-365/developer/observability-authentication-setup`, kind: 'Microsoft Learn' },
  attributes: { title: 'Observability attribute reference', url: `${learn}microsoft-agent-365/developer/observability-attribute-reference`, kind: 'Microsoft Learn' },
  obsConcepts: { title: 'Observability concepts and limits', url: `${learn}microsoft-agent-365/developer/observability-concepts`, kind: 'Microsoft Learn' },
  collection: { title: 'Configure Foundry A365 data collection', url: `${learn}azure/foundry/agents/how-to/configure-agent-365-data-collection`, kind: 'Microsoft Learn' },
  grant: { title: 'Grant Foundry A365 observability permissions', url: `${learn}azure/foundry/agents/how-to/grant-agent-365-permissions`, kind: 'Microsoft Learn' },
  forwarding: { title: 'Forward application-acquired user tokens', url: `${learn}azure/foundry/agents/how-to/use-on-behalf-of-flow`, kind: 'Microsoft Learn' },
  troubleshooting: { title: 'Troubleshoot observability integration', url: `${learn}microsoft-agent-365/developer/direct-open-telemetry-troubleshooting`, kind: 'Microsoft Learn' },
  hosted: { title: 'Hosted agents and isolation', url: `${learn}azure/foundry/agents/concepts/hosted-agents`, kind: 'Microsoft Learn' },
  sourceDeploy: { title: 'Deploy from source code', url: `${learn}azure/foundry/agents/how-to/deploy-hosted-agent-code`, kind: 'Microsoft Learn' },
  agentCode: { title: 'Architect: agent.py', url: `${repo}samples/microsoft-enterprise-architect-hosted/app/agent.py`, kind: 'Repository' },
  hostCode: { title: 'Architect: host.py', url: `${repo}samples/microsoft-enterprise-architect-hosted/app/host.py`, kind: 'Repository' },
  deployCode: { title: 'Architect: deploy.py', url: `${repo}samples/microsoft-enterprise-architect-hosted/app/deploy.py`, kind: 'Repository' },
  invokeCode: { title: 'Architect: invoke.py', url: `${repo}samples/microsoft-enterprise-architect-hosted/app/invoke.py`, kind: 'Repository' },
  azureCode: { title: 'Azure architect: app-only ARM access', url: `${repo}samples/microsoft-enterprise-architect-azure-hosted/README.md`, kind: 'Repository' },
  directCode: { title: 'ACA architect: direct OBO + Work IQ', url: `${repo}samples/agent365-enterprise-architect-workiq/README.md`, kind: 'Repository' },
};

export interface AccessComparisonRow {
  label: string;
  stage: EndpointStageId;
  AzureRbac: string;
  AgentBlueprint: string;
  source: SourceId;
}

export const accessComparison: AccessComparisonRow[] = [
  { label: 'Identity provider', stage: 'client', AzureRbac: 'Microsoft Entra authenticates the user or workload.', AgentBlueprint: 'Microsoft Entra authenticates the user or workload. This is not a different identity provider.', source: 'endpoint' },
  { label: 'Target resource / delegated scope', stage: 'token', AzureRbac: 'Foundry resource: https://ai.azure.com/.default', AgentBlueprint: 'Blueprint resource: normally api://<blueprint-client-id>/access_agent. Use its actual configured URI and scope.', source: 'configure' },
  { label: 'Foundry endpoint setting', stage: 'audience', AzureRbac: 'AzureRbac with Entra isolation. Entra is a compatibility alias; never configure both aliases.', AgentBlueprint: 'AgentBlueprint with Entra isolation and optional token-validation restrictions. Currently preview.', source: 'configure' },
  { label: 'Caller authorization', stage: 'authorization', AzureRbac: 'The represented user or service principal needs Microsoft.CognitiveServices/accounts/AIServices/endpoints/interact/action. Foundry Agent Consumer is the least-privilege built-in role at agent or project scope.', AgentBlueprint: 'The token must satisfy endpoint validation rules. No Foundry role is required at this direct endpoint boundary; management and toolbox access remain separate.', source: 'configure' },
  { label: 'Entra client permission', stage: 'client', AzureRbac: 'Configure the calling client application with the Foundry resource’s delegated user_impersonation permission.', AgentBlueprint: 'Configure the separate calling application with the blueprint’s exposed delegated access_agent permission, or its configured equivalent.', source: 'configure' },
  { label: 'Consent / preauthorization', stage: 'token', AzureRbac: 'Complete delegated permission consent as tenant policy requires. Consent does not grant the Azure role.', AgentBlueprint: 'Use blueprint client preauthorization, permitted user consent, or admin consent. Endpoint allowlisting does not establish consent.', source: 'configure' },
  { label: 'Endpoint and runtime identity', stage: 'downstream', AzureRbac: 'Same agent endpoint and hosted runtime identity. Changing the caller’s token does not change who runs inside the sandbox.', AgentBlueprint: 'Same agent endpoint and hosted runtime identity. Blueprint access does not inject a user bearer token into the sandbox.', source: 'contract' },
  { label: 'AgentOnBehalfOfUser tools', stage: 'downstream', AzureRbac: 'Not supported through AzureRbac or its Entra alias.', AgentBlueprint: 'Supported preview route with a resolved user, current call context, explicit downstream scopes, and consent.', source: 'delegation' },
  { label: 'OAuth2 toolbox passthrough', stage: 'downstream', AzureRbac: 'Separate provider authorization. Current guidance also requires project-level Foundry Agent Consumer for passthrough consumers.', AgentBlueprint: 'Still separate provider authorization, source access, and the documented project-level consumer role. Not an entirely RBAC-free application.', source: 'toolbox' },
  { label: 'A365 observability', stage: 'downstream', AzureRbac: 'Independent runtime app-only S2S lane. This Foundry setup explicitly grants Agent365.Observability.OtelWrite.', AgentBlueprint: 'Same independent setup and explicit Foundry grant. Endpoint scope/consent does not authorize telemetry ingestion.', source: 'grant' },
];

export const endpointStageNotes: Record<EndpointStageId, {
  actor: string;
  source: SourceId;
  AzureRbac: { why: string; settings: string };
  AgentBlueprint: { why: string; settings: string };
}> = {
  client: {
    actor: 'Operator / Entra + Foundry', source: 'configure',
    AzureRbac: { why: 'Prepare a calling client, not the hosted agent’s runtime identity. Delegated clients configure the Foundry user_impersonation permission and the appropriate redirect URI.', settings: 'Client app registration + AzureRbac endpoint scheme. Client configuration is assumed here, not inspected.' },
    AgentBlueprint: { why: 'Use two distinct objects: the calling client app and the agent blueprint exposing access_agent. Record their client IDs separately.', settings: 'Blueprint exposed API + calling app API permissions + AgentBlueprint endpoint scheme. Configuration is assumed here.' },
  },
  token: {
    actor: 'Caller → Microsoft Entra', source: 'configure',
    AzureRbac: { why: 'The client requests a Foundry token. For a delegated call, consent must permit user_impersonation before the request can reach the agent.', settings: 'Grant permitted user/admin consent on the calling app. Azure role assignments do not replace consent.' },
    AgentBlueprint: { why: 'The client requests the blueprint permission. Client preauthorization or consent permits this token request; an endpoint allowlist alone does not.', settings: 'Preauthorize the calling client on the blueprint, or complete permitted user/admin consent.' },
  },
  audience: {
    actor: 'Caller → Foundry endpoint gateway', source: 'configure',
    AzureRbac: { why: 'The endpoint accepts a token for the shared Foundry resource. A token for the blueprint resource does not become a Foundry token when you add a role.', settings: 'Acquire the correct resource token and retain AzureRbac/Entra. Signature, issuer, expiry, and other checks are assumed aligned.' },
    AgentBlueprint: { why: 'The endpoint accepts a token for its blueprint resource. The requested scope is not the resulting aud claim; allowed_audiences restricts validation, not acquisition.', settings: 'Match the backing blueprint audience and tenant, or the deliberately configured rules. Other token checks are assumed aligned.' },
  },
  authorization: {
    actor: 'Foundry endpoint / authorization', source: 'configure',
    AzureRbac: { why: 'A valid token identifies the principal. Azure RBAC must also grant endpoints/interact/action to that user or workload.', settings: 'Assign Foundry Agent Consumer at the intended agent or project scope. Consent alone does not grant interaction.' },
    AgentBlueprint: { why: 'The token must satisfy the blueprint endpoint rules. This experiment uses an explicit client allowlist; other scopes, tenant, and principal restrictions are assumed aligned.', settings: 'Include the calling app ID in allowed_clients. Delegated defaults can omit this list; app-only access requires a nonempty matching list. No Foundry role is needed at this boundary.' },
  },
  downstream: {
    actor: 'Gateway → hosted sandbox / next boundary', source: 'contract',
    AzureRbac: { why: 'Endpoint admission is not a downstream authorization grant. Hosted code receives platform context, not the original caller’s Authorization bearer token.', settings: 'Tool consent, source access, current call context, and A365’s explicit Foundry OtelWrite grant remain separate.' },
    AgentBlueprint: { why: 'The same sandbox boundary applies. Blueprint endpoint access enables the preview agent OBO route only with its additional user, scope, connection, and consent requirements.', settings: 'Forward the current platform call context through the hosting integration. Do not copy the incoming bearer token or assume Work IQ or telemetry is authorized.' },
  },
};

interface AccessSettings {
  owner: string;
  steps: string[];
  source: SourceId;
}

export const accessSettings: Record<Scheme, AccessSettings[]> = {
  AzureRbac: [
    { owner: 'Foundry service', steps: ['Retain or add AzureRbac with isolation_key_source.kind = Entra.', 'Enable the Responses protocol and record the agent’s OpenAI-compatible base URL. Read back the endpoint after any change.'], source: 'configure' },
    { owner: 'Azure role assignment', steps: ['Assign Foundry Agent Consumer to the represented user or service principal at agent or project scope.', 'The operator assigning roles needs role-assignment permission. End users do not need agent-management privileges just to invoke.'], source: 'configure' },
    { owner: 'Entra / calling client app', steps: ['Create or select the client app registration; record tenant ID and client app ID.', 'For these local browser examples, configure a public/native client with the matching http://localhost redirect URI and appropriate supported account types.', 'Add the Foundry resource’s delegated user_impersonation API permission; complete consent according to tenant policy.'], source: 'configure' },
  ],
  AgentBlueprint: [
    { owner: 'Foundry service', steps: ['Add AgentBlueprint with Entra isolation; retain existing AzureRbac/Entra and Bot Service schemes needed by other clients.', 'Inspect blueprint.client_id and the effective token-validation rules. Enable Responses and record the same OpenAI-compatible base URL.'], source: 'configure' },
    { owner: 'Entra / agent blueprint', steps: ['Locate the backing blueprint using blueprint.client_id. Verify its actual exposed resource URI and delegated scope; generated defaults use api://<blueprint-client-id>/access_agent.', 'Configure client preauthorization on the blueprint, permitted user consent, or administrator consent. Blueprint ownership and calling-app ownership are separate.'], source: 'configure' },
    { owner: 'Entra / calling client app', steps: ['Use a separate calling application ID, not the blueprint client ID. Configure its account type and the matching public/native http://localhost redirect URI.', 'Add the blueprint’s delegated permission to this client’s API permissions and complete the chosen consent path.', 'If allowed_clients is configured, include this calling application ID. Allowlisting alone does not grant delegated consent.'], source: 'configure' },
  ],
};

export const accessSchemeEntries: Record<Scheme, string> = {
  AzureRbac: JSON.stringify({ type: 'AzureRbac', isolation_key_source: { kind: 'Entra' } }, null, 2),
  AgentBlueprint: JSON.stringify({
    type: 'AgentBlueprint',
    isolation_key_source: { kind: 'Entra' },
    token_validation_rules: { allowed_clients: ['<client-application-id>'], required_scopes: ['access_agent'] },
  }, null, 2),
};

export const endpointRules = [
  { name: 'allowed_audiences', purpose: 'Accepted token audiences; this does not define the requested OAuth resource.', omitted: 'Backing blueprint audience.', empty: 'Blocks all requests.' },
  { name: 'allowed_tenants', purpose: 'Accepted tenants and issuers.', omitted: 'Backing blueprint tenant.', empty: 'Blocks all requests.' },
  { name: 'allowed_clients', purpose: 'Calling application IDs, not blueprint IDs.', omitted: 'No extra delegated-client restriction. App-only access is denied.', empty: 'Blocks all requests.' },
  { name: 'allowed_principals', purpose: 'Accepted user or service-principal IDs.', omitted: 'No principal restriction.', empty: 'Blocks all requests.' },
  { name: 'required_scopes', purpose: 'Delegated permission names such as access_agent, not full scope URIs.', omitted: 'Requires access_agent.', empty: 'Invalid configuration.' },
];

export interface Chapter {
  slug: string;
  short: string;
  eyebrow: string;
  title: string;
  accent: string;
  description: string;
  takeaway: string;
  points: { title: string; body: string }[];
  evidence: Evidence;
  sources: SourceId[];
  active: NodeId[];
  path: NodeId[];
  note: string;
}

export const chapters: Chapter[] = [
  {
    slug: 'the-big-picture', short: 'The big picture', eyebrow: 'Start with the boundaries',
    title: 'One agent.', accent: 'Several identities.',
    description: 'Follow a request through the Microsoft Enterprise Architect Hosted sample. The identity that opens the door is not necessarily the identity that accesses the data.',
    takeaway: 'Access to the agent is not access as the user.',
    points: [
      { title: '01 / The caller', body: 'A human or workload calls a stable Foundry endpoint. The endpoint decides whether that caller may interact.' },
      { title: '02 / The runtime', body: 'Your Python code runs in a per-session VM-isolated sandbox and obtains resource tokens as the agent instance.' },
      { title: '03 / The data', body: 'Work IQ uses separately authorized user access; ARM can use the agent’s app-only authority. A365 export is another independent lane.' },
    ],
    evidence: 'Sample implementation', sources: ['agentCode', 'identity', 'hosted', 'azureCode'],
    active: ['caller', 'endpoint', 'sandbox', 'token', 'toolbox', 'data', 'learn', 'telemetry'],
    path: ['caller', 'endpoint', 'sandbox', 'toolbox', 'data'],
    note: 'Architecture model, not a live tenant. All identities and token cards are illustrative.',
  },
  {
    slug: 'two-ways-in', short: 'Two ways in', eyebrow: 'Boundary 01 / Endpoint authorization',
    title: 'Same endpoint.', accent: 'Different gates.',
    description: 'AzureRbac and AgentBlueprint both authenticate with Microsoft Entra. What changes is the token audience and the rule that authorizes the caller.',
    takeaway: 'Token audience selects the gate. It does not grant downstream access.',
    points: [
      { title: 'AzureRbac', body: 'Requests a Foundry token using https://ai.azure.com/.default. The represented principal needs endpoints/interact/action; Foundry Agent Consumer is the least-privilege built-in role.' },
      { title: 'AgentBlueprint / preview', body: 'A delegated client normally requests api://<blueprint-client-id>/access_agent. Consent or preauthorization permits token acquisition; endpoint validation rules permit invocation.' },
      { title: 'Keep the boundaries separate', body: 'Blueprint access needs no Foundry role at the direct endpoint boundary. Toolbox OAuth passthrough separately documents a project-level consumer role. Teams uses Bot Service channel authorization, not this toggle.' },
    ],
    evidence: 'Microsoft Learn', sources: ['endpoint', 'configure', 'contract', 'delegation', 'toolbox', 'grant', 'invokeCode'],
    active: ['caller', 'endpoint', 'sandbox'], path: ['caller', 'endpoint', 'sandbox'],
    note: 'Entra is an alias of AzureRbac. Both direct schemes can coexist; do not configure both AzureRbac aliases.',
  },
  {
    slug: 'inside-the-sandbox', short: 'Inside the sandbox', eyebrow: 'Boundary 02 / Platform context',
    title: 'Context comes in.', accent: 'Not the caller’s token.',
    description: 'The platform authorizes the incoming request before it reaches your code. It does not automatically forward the caller’s Authorization bearer token.',
    takeaway: 'An injected user ID is an identifier. A call ID is context. Neither is a user token.',
    points: [
      { title: 'Stopped at the gateway', body: 'The caller’s Authorization header, cookies, and other non-allowlisted headers are not forwarded into the hosted container.' },
      { title: 'Injected for the request', body: 'On container protocol 2.0.0, x-agent-user-id identifies the resolved end user; x-agent-foundry-call-id carries opaque context. Forward the current call ID unchanged to Foundry services.' },
      { title: 'Fail closed, per request', body: 'The architect sample refuses Work IQ turns missing user or call context. Never hard-code a call ID, reuse another user’s context, or treat x-client-* values as authorization.' },
    ],
    evidence: 'Microsoft Learn', sources: ['contract', 'agentCode', 'forwarding'],
    active: ['caller', 'endpoint', 'sandbox'], path: ['endpoint', 'sandbox'],
    note: 'Advanced exception: a trusted backend may explicitly forward an application-acquired downstream token via x-client-*. That is application-managed token handling, not automatic injection.',
  },
  {
    slug: 'the-token-window', short: 'The token window', eyebrow: 'Boundary 02 / Runtime credentials',
    title: 'The agent asks.', accent: 'The platform issues.',
    description: 'ManagedIdentityCredential talks to the hosted-agent token service outside the sandbox. Despite its name, it does not expose the project managed identity.',
    takeaway: 'A resource-specific agent token is not the incoming user token.',
    points: [
      { title: 'Injected configuration, not a static token', body: 'The runtime supplies IDENTITY_ENDPOINT and IDENTITY_HEADER. Azure Identity obtains and refreshes access tokens through that endpoint. Never log the header or returned token.' },
      { title: 'Bound to the session identity', body: 'No client ID selects the current instance; allowed explicit selection can include its default instance. Arbitrary identity selection is rejected. WorkloadIdentityCredential does not use this token service.' },
      { title: 'Use the right identifier', body: 'Instance client ID is for token selection and A365 identity. Service-principal object ID is for Azure role assignment. The stable Foundry agent GUID and blueprint client ID are distinct concepts.' },
    ],
    evidence: 'Microsoft Learn', sources: ['tokens', 'identity', 'contract', 'azureCode'],
    active: ['sandbox', 'token'], path: ['sandbox', 'token', 'sandbox'],
    note: 'No blueprint secret lives in the sandbox. Autopilot blueprint exchange is a specialized flow, not required for general hosted resource-token requests.',
  },
  {
    slug: 'tools-and-toolboxes', short: 'Tools & toolboxes', eyebrow: 'Boundary 03 / Tool execution',
    title: 'Same protocol.', accent: 'Different plumbing.',
    description: '“MCP tool” does not tell you where a tool runs, who obtains its token, or whose permissions apply. Trace the execution path, not just the tool name.',
    takeaway: 'A connection ID alone does not establish caller-bound authorization.',
    points: [
      { title: 'Public, model-side MCP', body: 'The sample declares Microsoft Learn as an MCPTool. Foundry executes it on the model side; no user credential or private Work IQ data belongs on that public route.' },
      { title: 'Hosted Work IQ toolbox', body: 'FoundryToolbox authenticates with the agent’s Foundry token and forwards the current call ID. The project connection governs downstream user auth, consent, refresh, and token injection.' },
      { title: 'Direct runtime MCP', body: 'The separate ACA sandbox sample owns its MCP client, child-agent OBO, and token lifecycle. That is not Foundry’s hosted sandbox contract and should not be copied as its token-injection model.' },
    ],
    evidence: 'Sample implementation', sources: ['agentCode', 'deployCode', 'integration', 'toolbox', 'directCode'],
    active: ['sandbox', 'learn', 'toolbox', 'data'], path: ['sandbox', 'toolbox', 'data'],
    note: 'This sample pins a toolbox version. Current Learn guidance favors the consumer endpoint to follow default_version; versioned endpoints allow immutable pre-promotion testing.',
  },
  {
    slug: 'whose-permissions', short: 'Whose permissions?', eyebrow: 'Boundary 03 / User delegation',
    title: 'User access.', accent: 'Not user impersonation by default.',
    description: 'OAuth2 user sign-in and AgentOnBehalfOfUser are different connection types. Endpoint access, consent, and downstream source permissions must all line up.',
    takeaway: 'OAuth consent, endpoint authorization, and source access are separate checks.',
    points: [
      { title: 'OAuth2 / separate session', body: 'The user completes a provider authorization flow. Foundry stores and refreshes that user’s connection credentials. This is the sample’s recommended Teams pilot path.' },
      { title: 'AgentOnBehalfOfUser / preview', body: 'The agent identity acts for the signed-in user. Requires an AgentBlueprint-authorized incoming request, explicit downstream scopes, and consent. Work IQ MCP uses WorkIQAgent.Ask and does not support UserEntraToken.' },
      { title: 'Do not manufacture user context', body: 'An app-only endpoint token is not a user assertion. This sample requires a resolved user and call ID. A privileged backend delegation pattern has additional permissions and is a separate architecture.' },
    ],
    evidence: 'Microsoft Learn', sources: ['delegation', 'toolbox', 'configure', 'agentCode'],
    active: ['caller', 'endpoint', 'sandbox', 'toolbox', 'data'], path: ['caller', 'endpoint', 'sandbox', 'toolbox', 'data'],
    note: 'Tool approval is not OAuth consent. require_approval="never" skips a tool-use prompt; it does not bypass source permissions, admin consent, or tenant mutation policy.',
  },
  {
    slug: 'seeing-the-agent', short: 'Seeing the agent', eyebrow: 'Independent lane / A365 observability',
    title: 'Exported is not', accent: 'the same as visible.',
    description: 'For this Foundry sample, explicitly grant Agent365.Observability.OtelWrite to the runtime agent identity. Missing permission was observed to reject ingestion.',
    takeaway: 'Use the Foundry app-role setup. Then prove ingestion and Activity separately.',
    points: [
      { title: 'Authenticate the exporting instance', body: 'Use an app-only token for api://9b975845-388f-4429-889e-eab1ef63949c/.default, a custom resolver, and the S2S endpoint. Token app ID, tenant, route, and span identity must match.' },
      { title: 'Build a complete run', body: 'One invoke_agent root; chat and execute_tool children; output_messages for asynchronous output not captured on the invocation. Propagate trace/parent IDs, conversation, caller, channel, and required attributes.' },
      { title: 'Inspect the actual outcome', body: 'Tenant activation, assigned licensing, and consent matter. HTTP 200 is not proof: per-span results may reject data. Child spans may reach Defender hunting while MAC Activity stays empty without the invocation root.' },
    ],
    evidence: 'Observed + documented', sources: ['grant', 'hostCode', 'obsAuth', 'attributes', 'troubleshooting', 'collection'],
    active: ['sandbox', 'telemetry'], path: ['sandbox', 'telemetry'],
    note: 'Documentation caveat: A365-specific guidance describes a role-free S2S exception for registered instances. Do not assume it applies to this Foundry deployment; the observed permission rejection and Foundry role-grant guidance take precedence for this walkthrough.',
  },
  {
    slug: 'make-it-real', short: 'Make it real', eyebrow: 'Implementation / Dependency-ordered setup',
    title: 'Configure each layer.', accent: 'Verify each boundary.',
    description: 'A deployed agent is not proof of working delegation or telemetry. Separate the operator, Entra, M365, and application responsibilities.',
    takeaway: 'Provisioning creates identities. It does not prove effective permissions.',
    points: [
      { title: '01 / Platform and endpoint', body: 'Deploy the source ZIP using supported runtime/SDK versions. Keep platform-reserved environment names platform-owned. Read back endpoint schemes; preserve the complete array when updating.' },
      { title: '02 / Tools and consent', body: 'Configure the Work IQ project connection and toolbox, endpoint/client consent, downstream delegated scopes, and source access. Verify with two users who have deliberately different permissions.' },
      { title: '03 / Observability and evidence', body: 'Verify tenant A365 enablement and the runtime agent’s OtelWrite grant. Choose platform-managed or application-owned initialization; preserve Azure Monitor if needed. Inspect a complete run in downstream views.' },
    ],
    evidence: 'Microsoft Learn', sources: ['sourceDeploy', 'contract', 'configure', 'integration', 'grant', 'collection', 'attributes'],
    active: ['endpoint', 'sandbox', 'token', 'toolbox', 'data', 'telemetry'], path: ['endpoint', 'sandbox', 'toolbox', 'data'],
    note: 'The sample disables sensitive payload capture. Current A365 attributes mark some messages and tool payloads mandatory. Resolve that privacy/conformance gap deliberately; do not silently enable collection or call metadata-only traces fully conformant.',
  },
  {
    slug: 'read-the-failure', short: 'Read the failure', eyebrow: 'Field exercise / Follow the evidence',
    title: 'Find the boundary.', accent: 'Then fix the cause.',
    description: 'A successful request at one layer says nothing about authorization at the next. Use these simulated cases to practice the distinction.',
    takeaway: 'Do not fix a downstream denial by broadening unrelated permissions.',
    points: [
      { title: 'Endpoint works, Work IQ fails', body: 'Check the connection type, live caller context, downstream consent, source permissions, and tenant policy. More Azure RBAC does not fix a missing Work IQ delegated grant.' },
      { title: 'Token works, ARM denies', body: 'Token acquisition establishes identity, not resource permission. Assign the least-privilege role to the agent principal object ID and check Azure Policy; never fall back to the operator’s identity.' },
      { title: 'HTTP 200, no Activity', body: 'Check the ingestion result, tenant eligibility, required attributes, invocation root, and conversation correlation. An exporter log or a lone tool span does not prove a visible agent run.' },
    ],
    evidence: 'Microsoft Learn', sources: ['troubleshooting', 'tokens', 'delegation', 'azureCode', 'attributes'],
    active: ['caller', 'endpoint', 'sandbox', 'token', 'toolbox', 'data', 'telemetry'], path: ['sandbox', 'telemetry'],
    note: 'This is a deterministic learning model, not a tenant diagnostic. A green simulation never claims your real agent is configured correctly.',
  },
];

export const nodes: { id: NodeId; name: string; role: string; color: string; position: [number, number, number]; detail: string; source: SourceId }[] = [
  { id: 'caller', name: 'Caller', role: 'HUMAN + CLIENT APP', color: '#b7c8ff', position: [-5.1, 0, 0.6], detail: 'The human and client app are distinct actors. The token represents a user or workload and identifies the client. A permitted caller can invoke the agent but has not automatically authorized its tools.', source: 'endpoint' },
  { id: 'endpoint', name: 'Foundry gateway', role: 'INBOUND AUTHORIZATION', color: '#b7c8ff', position: [-2.9, 0, 0.6], detail: 'AzureRbac or AgentBlueprint authorizes direct requests. The gateway does not forward the caller’s Authorization header; it supplies platform request context. Teams has separate Bot Service schemes.', source: 'contract' },
  { id: 'sandbox', name: 'Hosted agent', role: 'VM-ISOLATED SESSION', color: '#b9f08a', position: [-0.2, 0, 0.6], detail: 'Your Agent Framework code runs here. It contains no blueprint credential and does not receive the project managed identity. This sample requires a current user and call ID for Work IQ.', source: 'identity' },
  { id: 'token', name: 'Token service', role: 'OUTSIDE THE SANDBOX', color: '#b9f08a', position: [-1.4, 0, -2.7], detail: 'The platform uses blueprint trust outside the sandbox. ManagedIdentityCredential obtains audience-specific tokens as the allowed agent instance. The blueprint app ID, instance client ID, and SP object ID are not interchangeable.', source: 'tokens' },
  { id: 'toolbox', name: 'Foundry toolbox', role: 'AGENT AUTH + CALL CONTEXT', color: '#86ddd3', position: [2.4, 0, -0.5], detail: 'The agent’s credential authorizes the toolbox boundary. FoundryToolbox forwards the current opaque call ID; the connection determines downstream identity and manages per-user credentials.', source: 'toolbox' },
  { id: 'data', name: 'Work IQ', role: 'DELEGATED USER ACCESS', color: '#86ddd3', position: [5, 0, -0.5], detail: 'The unified Work IQ MCP endpoint exposes organizational tools. Consent, source access, billing, and tenant policy still apply. The model’s knowledge of a tool name is not permission to use it.', source: 'delegation' },
  { id: 'learn', name: 'Microsoft Learn', role: 'PUBLIC MODEL-SIDE MCP', color: '#edc58e', position: [-1.9, 0, 3.4], detail: 'A public MCPTool executed on the Foundry model side. This route needs no private user token. Locally emitted completion spans do not measure actual remote MCP execution duration.', source: 'agentCode' },
  { id: 'telemetry', name: 'Agent 365', role: 'APP-ONLY S2S EXPORT', color: '#d3b1fa', position: [2.5, 0, 3.1], detail: 'An independent observability destination. For this Foundry sample, grant the runtime agent OtelWrite explicitly, select S2S, and match the exporting instance identity. Verify root spans and downstream visibility, not just HTTP status.', source: 'grant' },
];

export const setupSteps = [
  { owner: 'Platform operator', title: 'Deploy, then identify', body: 'Deploy the hosted source and record the stable agent ID, blueprint client ID, instance client ID, and principal object ID separately. Read platform-injected values; do not set reserved FOUNDRY_* or AGENT_* names.', source: 'sourceDeploy' as SourceId },
  { owner: 'Endpoint + Entra administrator', title: 'Authorize the client', body: 'For AzureRbac, assign the interaction role. For AgentBlueprint, configure client consent/preauthorization and token-validation rules. Keep required existing schemes; a PATCH replaces the schemes array.', source: 'configure' as SourceId },
  { owner: 'M365 + tool administrator', title: 'Connect the user’s tools', body: 'Use the Work IQ MCP connection and a toolbox. Choose OAuth2 or preview AgentOnBehalfOfUser intentionally; configure source permissions, billing, policy, and required consent. Test two users concurrently.', source: 'delegation' as SourceId },
  { owner: 'Entra + M365 administrator', title: 'Grant A365 telemetry access', body: 'For this Foundry path, assign Agent365.Observability.OtelWrite on the Observability resource to the runtime agent principal. Verify the grant and use a fresh token. Also confirm tenant activation and assigned licensing.', source: 'grant' as SourceId },
  { owner: 'Application developer', title: 'Own one telemetry pipeline', body: 'The sample initializes the distro and disables host auto-initialization. Configure S2S and a matching app-only resolver. Explicit SDK configuration can override the Foundry resource logging opt-out; review this with administrators.', source: 'collection' as SourceId },
  { owner: 'Verifier', title: 'Prove the whole run', body: 'Check root/child spans, attributes, identity, and correlation; then verify ingestion and Activity. Keep consent errors, policy denials, and missing caller context visible. No credential fallback to another user or operator.', source: 'troubleshooting' as SourceId },
];
