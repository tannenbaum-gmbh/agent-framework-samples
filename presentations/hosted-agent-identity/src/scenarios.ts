export type Scheme = 'AzureRbac' | 'AgentBlueprint';
export type Connection = 'OAuth2' | 'AgentOnBehalfOfUser';
export interface Result { status: 'ready' | 'blocked' | 'caveat'; title: string; body: string }

export interface EndpointInput { scheme: Scheme; audienceMatches: boolean; clientAllowed: boolean; consent: boolean; hasRole: boolean; appOnly: boolean }
export const endpointStages = [
  { id: 'client', title: 'Prepare client' },
  { id: 'token', title: 'Acquire token' },
  { id: 'audience', title: 'Validate token' },
  { id: 'authorization', title: 'Authorize caller' },
  { id: 'downstream', title: 'Enter sandbox' },
] as const;
export type EndpointStageId = typeof endpointStages[number]['id'];
export interface EndpointStep {
  id: EndpointStageId;
  title: string;
  status: Result['status'] | 'pending';
  failure?: Result;
}

function endpointFailure(input: EndpointInput): { stage: EndpointStageId; result: Result } | undefined {
  if (!input.appOnly && !input.consent) return { stage: 'token', result: { status: 'blocked', title: 'Token acquisition blocked', body: 'The delegated client needs consent or preauthorization for the requested permission. Endpoint allowlisting does not grant that consent.' } };
  if (!input.audienceMatches) return { stage: 'audience', result: { status: 'blocked', title: 'Wrong audience', body: 'This token targets the other resource. Request a token for the selected scheme; changing a URL or adding RBAC does not change aud.' } };
  if (input.scheme === 'AgentBlueprint' && !input.clientAllowed) return { stage: 'authorization', result: { status: 'blocked', title: 'Client rejected', body: 'The configured allowed_clients list excludes this client. Consent does not override the endpoint’s token-validation rules.' } };
  if (input.scheme === 'AzureRbac' && !input.hasRole) return { stage: 'authorization', result: { status: 'blocked', title: 'Interaction role missing', body: 'A valid Foundry token is not sufficient. The represented principal needs the endpoint interaction permission at agent or project scope.' } };
}

export function endpointStepLimit(input: EndpointInput) {
  const failure = endpointFailure(input);
  return failure ? endpointStages.findIndex((stage) => stage.id === failure.stage) : endpointStages.length - 1;
}

export function getEndpointSteps(input: EndpointInput): EndpointStep[] {
  const failure = endpointFailure(input);
  const limit = endpointStepLimit(input);
  return endpointStages.map((stage, index) => ({
    ...stage,
    status: index > limit ? 'pending' : stage.id === failure?.stage ? 'blocked' : stage.id === 'downstream' ? 'caveat' : 'ready',
    failure: stage.id === failure?.stage ? failure.result : undefined,
  }));
}

export function requestedEndpointScope(input: Pick<EndpointInput, 'scheme' | 'appOnly' | 'audienceMatches'>) {
  const target = input.audienceMatches ? input.scheme : input.scheme === 'AzureRbac' ? 'AgentBlueprint' : 'AzureRbac';
  return target === 'AzureRbac' ? 'https://ai.azure.com/.default' : `api://<blueprint-client-id>/${input.appOnly ? '.default' : 'access_agent'}`;
}

export type EndpointExperiment = 'reset' | 'consent' | 'audience' | 'authorization' | 'app-only';
export function endpointExperiment(input: EndpointInput, experiment: EndpointExperiment): { input: EndpointInput; step: number } {
  const next = { scheme: input.scheme, audienceMatches: true, clientAllowed: true, consent: true, hasRole: true, appOnly: false };
  switch (experiment) {
    case 'consent': return { input: { ...next, consent: false }, step: 1 };
    case 'audience': return { input: { ...next, audienceMatches: false }, step: 2 };
    case 'authorization': return { input: { ...next, hasRole: input.scheme !== 'AzureRbac', clientAllowed: input.scheme !== 'AgentBlueprint' }, step: 3 };
    case 'app-only': return { input: { ...next, appOnly: true }, step: 4 };
    case 'reset': return { input: next, step: 0 };
  }
}

export function endpointRepair(input: EndpointInput): Partial<EndpointInput> | undefined {
  switch (endpointFailure(input)?.stage) {
    case 'token': return { consent: true };
    case 'audience': return { audienceMatches: true };
    case 'authorization': return input.scheme === 'AzureRbac' ? { hasRole: true } : { clientAllowed: true };
  }
}

export function evaluateEndpoint(input: EndpointInput): Result {
  const failure = endpointFailure(input);
  if (failure) return failure.result;
  if (input.appOnly) return { status: 'caveat', title: 'Endpoint only', body: input.scheme === 'AgentBlueprint' ? 'An app-only blueprint token needs a nonempty allowed_clients list containing the client. It still supplies no end-user context for this sample’s Work IQ path.' : 'An authorized workload may enter through AzureRbac, but its app-only token does not supply end-user context for this sample’s Work IQ path.' };
  return { status: 'ready', title: 'Endpoint checks aligned', body: 'This simulated caller can pass the selected endpoint gate. Tool access, downstream consent, source permissions, and telemetry remain separate.' };
}

export function evaluateDelegation(input: { scheme: Scheme; connection: Connection; hasUser: boolean; hasCallId: boolean; consent: boolean }): Result {
  if (input.connection === 'AgentOnBehalfOfUser' && input.scheme !== 'AgentBlueprint') return { status: 'blocked', title: 'Unsupported combination', body: 'AgentOnBehalfOfUser requires an AgentBlueprint-authorized request. AzureRbac / Entra does not support this connection flow.' };
  if (!input.hasUser || !input.hasCallId) return { status: 'blocked', title: 'Caller context missing', body: 'The architect sample requires both a resolved user and the current opaque call ID. Do not use shared credentials or another user as a fallback.' };
  if (!input.consent) return { status: 'blocked', title: 'Downstream consent missing', body: 'Endpoint access does not authorize Work IQ. Complete the selected connection’s user/admin consent flow; source permissions and tenant policy still apply.' };
  return { status: 'caveat', title: 'Delegation prerequisites aligned', body: input.connection === 'OAuth2' ? 'OAuth2 uses the authorizing user’s separate provider session. Current toolbox docs additionally require project-level Foundry Agent Consumer for passthrough consumers. Verify the deployed two-user flow.' : 'The agent can request WorkIQAgent.Ask for the signed-in user, subject to consent, source permissions, and policy. This is preview; verify downstream identity in the deployed client/channel.' };
}

export type TelemetryFault = 'none' | 'permission' | 'identity' | 'root' | 'conversation' | 'license' | 'payload';
export const telemetryFaults: { value: TelemetryFault; label: string }[] = [
  { value: 'none', label: 'Prerequisites aligned' },
  { value: 'permission', label: 'Remove OtelWrite grant' },
  { value: 'identity', label: 'Export as the blueprint' },
  { value: 'root', label: 'Omit invoke_agent root' },
  { value: 'conversation', label: 'Lose conversation context' },
  { value: 'license', label: 'Tenant not eligible' },
  { value: 'payload', label: 'Metadata-only payloads' },
];
export function evaluateTelemetry(fault: TelemetryFault): Result {
  switch (fault) {
    case 'permission': return { status: 'blocked', title: 'Permission rejection', body: 'Observed in this Foundry setup: ingestion was rejected without the Observability permission. Follow the Foundry guide and grant OtelWrite to the runtime agent. Do not assume the general registered-instance exception applies.' };
    case 'identity': return { status: 'blocked', title: 'Exporting identity mismatch', body: 'The blueprint is not the exporting instance. Token appid/azp, tenant, export route, and gen_ai.agent.id must identify the same runtime agent.' };
    case 'root': return { status: 'blocked', title: 'Child spans, no visible run', body: 'A valid invoke_agent root is required for MAC Activity and Defender agent-run views. Child spans can still appear in advanced hunting; HTTP success does not prove a visible run.' };
    case 'conversation': return { status: 'blocked', title: 'Run correlation broken', body: 'Set gen_ai.conversation.id consistently on every span and preserve traceId and parentSpanId. Missing correlation can hide the run or orphan its children.' };
    case 'license': return { status: 'blocked', title: 'HTTP 200 can still reject', body: 'An ineligible tenant can receive HTTP 200 with per-span rejection tenant_not_licensed. Check assigned qualifying licensing and tenant activation/consent; inspecting the HTTP code alone is insufficient.' };
    case 'payload': return { status: 'caveat', title: 'Privacy / conformance gap', body: 'The sample disables sensitive payload capture, while current canonical requirements mark some messages and tool payloads mandatory. Resolve policy and schema requirements deliberately; metadata-only traces are not proven fully conformant.' };
    case 'none': return { status: 'ready', title: 'Ready to verify, not proven live', body: 'The simulated prerequisites align: runtime app-only S2S token, explicit Foundry grant, eligible tenant, root span, and correlation. Inspect emitted attributes, accepted ingestion, and actual Activity before claiming success.' };
  }
}

export const resources = {
  foundry: { label: 'Foundry', scope: 'https://ai.azure.com/.default', target: 'Foundry resource', text: 'Agent-to-Foundry authentication. This app-only credential alone does not resolve a downstream user; the toolbox also needs the current request context.' },
  arm: { label: 'Azure ARM', scope: 'https://management.azure.com/.default', target: 'Azure Resource Manager', text: 'Application-only agent authority. Azure RBAC and Azure Policy decide the action. The invoking user’s M365 consent does not constrain these shared agent privileges.' },
  a365: { label: 'Agent 365', scope: 'api://9b975845-388f-4429-889e-eab1ef63949c/.default', target: 'A365 Observability', text: 'Application-only token for the exporting agent instance. Use the S2S route and, for this Foundry setup, explicitly verify the OtelWrite app-role grant.' },
};
