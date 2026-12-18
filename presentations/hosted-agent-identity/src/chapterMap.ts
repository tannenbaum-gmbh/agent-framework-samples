import { nodes } from './content.ts';
import type { NodeId } from './content';
import type { EndpointMapModel, MapNode, MapNodeId } from './endpointMap';
import { evaluateDelegation, evaluateTelemetry, resources } from './scenarios.ts';
import type { Connection, Scheme, TelemetryFault } from './scenarios';

export interface ChapterMapInput {
  toolMode: 'toolbox' | 'learn' | 'direct';
  resource: keyof typeof resources;
  unrelatedIdentity: boolean;
  scheme: Scheme;
  connection: Connection;
  hasUser: boolean;
  hasCallId: boolean;
  consent: boolean;
  telemetryFault: TelemetryFault;
  exercise: 'workiq' | 'arm' | 'activity';
}

interface StoryStep {
  title: string;
  message: string;
  route?: [NodeId, NodeId];
  node: NodeId;
  packet?: { kind: 'request' | 'token' | 'context' | 'event'; label: string; detail: string; color: string };
  blocked?: boolean;
  blockedNode?: NodeId;
}

const defaultPacket = { kind: 'request' as const, label: 'Request', detail: 'ILLUSTRATIVE TRANSITION', color: '#b7c8ff' };

function stepsForChapter(index: number, input: ChapterMapInput): StoryStep[] {
  switch (index) {
    case 0:
      return [
        { title: 'Caller requests', message: 'A human or workload starts at the stable Foundry endpoint. The caller is not yet the agent runtime identity.', node: 'caller', route: ['caller', 'endpoint'], packet: defaultPacket },
        { title: 'Gateway authorizes', message: 'Endpoint authorization decides whether the represented principal may interact. This boundary does not grant tool access.', node: 'endpoint', route: ['caller', 'endpoint'], packet: { ...defaultPacket, label: 'Invocation request' } },
        { title: 'Session starts', message: 'Foundry creates a VM-isolated session for the agent code. The incoming bearer ends before this runtime.', node: 'sandbox', route: ['endpoint', 'sandbox'], packet: { kind: 'context', label: 'Platform context', detail: 'NO CALLER BEARER', color: '#86ddd3' } },
        { title: 'Tool boundary', message: 'The runtime asks a platform tool path. The toolbox receives the agent credential and current call context, then applies the connection identity.', node: 'toolbox', route: ['sandbox', 'toolbox'], packet: { kind: 'context', label: 'Agent + call context', detail: 'DOWNSTREAM AUTH NEXT', color: '#86ddd3' } },
        { title: 'Source authorizes', message: 'Work IQ checks delegated user authorization and source permissions. Endpoint access alone says nothing about this result.', node: 'data', route: ['toolbox', 'data'], packet: { kind: 'context', label: 'User-scoped tool call', detail: 'SOURCE POLICY APPLIES', color: '#86ddd3' } },
      ];
    case 2:
      return [
        { title: 'Caller bearer arrives', message: 'The original Authorization bearer reaches the Foundry gateway, where signature, audience, issuer, and authorization are evaluated.', node: 'caller', route: ['caller', 'endpoint'], packet: { kind: 'token', label: 'Caller bearer', detail: 'AUTHORIZED BY GATEWAY', color: '#edc58e' } },
        { title: 'Gateway strips token', message: 'The gateway stops the caller credential here. Containers do not receive the arbitrary incoming Authorization header.', node: 'endpoint', route: ['caller', 'endpoint'], packet: { kind: 'token', label: 'Caller bearer', detail: 'ENDS AT GATEWAY', color: '#f0a282' }, blocked: true, blockedNode: 'endpoint' },
        { title: 'Context is injected', message: 'Only the allowlisted platform request context crosses: the resolved user identifier and current opaque call ID.', node: 'sandbox', route: ['endpoint', 'sandbox'], packet: { kind: 'context', label: 'Platform context', detail: 'x-agent-user-id + call-id', color: '#86ddd3' } },
        { title: 'Agent correlates request', message: 'Forward the current call ID unchanged to Foundry services. It is correlation context, not a token.', node: 'sandbox', route: ['endpoint', 'sandbox'], packet: { kind: 'context', label: 'Opaque call ID', detail: 'FORWARD UNCHANGED', color: '#86ddd3' } },
      ];
    case 3:
      return [
        { title: 'Agent requests token', message: 'ManagedIdentityCredential asks the platform-injected endpoint for the selected resource.', node: 'sandbox', route: ['sandbox', 'token'], packet: { kind: 'request', label: 'Token request', detail: resources[input.resource].scope, color: '#b7c8ff' } },
        { title: 'Identity is selected', message: input.unrelatedIdentity ? 'The token service rejects an unrelated identity client ID. No fallback credential is issued.' : 'Omitting client ID selects the current agent instance. The token service rejects arbitrary identity selection.', node: 'token', route: ['sandbox', 'token'], packet: { kind: 'event', label: input.unrelatedIdentity ? 'Identity rejected' : 'Instance identity', detail: input.unrelatedIdentity ? 'NO TOKEN ISSUED' : 'CURRENT HOSTED INSTANCE', color: input.unrelatedIdentity ? '#f0a282' : '#b9f08a' }, blocked: input.unrelatedIdentity, blockedNode: 'token' },
        { title: 'Resource token returns', message: `The platform returns an app-only token for ${resources[input.resource].target}. It is not the incoming caller token.`, node: 'token', route: ['token', 'sandbox'], packet: { kind: 'token', label: resources[input.resource].label + ' token', detail: 'APP-ONLY / RESOURCE-SPECIFIC', color: '#edc58e' }, blocked: input.unrelatedIdentity, blockedNode: 'token' },
        { title: 'Agent calls resource', message: 'The SDK refreshes through the injected service. Resource RBAC or downstream authorization still decides the operation.', node: 'sandbox', route: ['token', 'sandbox'], packet: { kind: 'token', label: resources[input.resource].label + ' token', detail: 'AUTHORITY, NOT PERMISSION', color: '#edc58e' }, blocked: input.unrelatedIdentity, blockedNode: 'token' },
      ];
    case 4:
      return input.toolMode === 'learn'
        ? [
          { title: 'Model selects tool', message: 'The Foundry model service chooses a public Microsoft Learn MCP tool.', node: 'sandbox', route: ['sandbox', 'learn'], packet: { kind: 'request', label: 'Public tool call', detail: 'MODEL-SIDE MCP', color: '#edc58e' } },
          { title: 'Public MCP executes', message: 'No private user credential belongs on this route. The remote MCP execution occurs outside the local agent runtime.', node: 'learn', route: ['sandbox', 'learn'], packet: { kind: 'event', label: 'Public result', detail: 'NO USER TOKEN', color: '#edc58e' } },
        ]
        : input.toolMode === 'direct'
          ? [
            { title: 'ACA owns client', message: 'The separate ACA sample owns its MCP client. Do not copy its credential lifecycle into the hosted sandbox contract.', node: 'sandbox', route: ['sandbox', 'data'], packet: { kind: 'request', label: 'Direct MCP call', detail: 'SEPARATE ACA HOST', color: '#b7c8ff' } },
            { title: 'OBO reaches Work IQ', message: 'ACA child-agent OBO and token caching are launcher-managed in that sample, not automatically injected by Foundry hosted agents.', node: 'data', route: ['sandbox', 'data'], packet: { kind: 'token', label: 'Child-agent token', detail: 'ACA-SPECIFIC OBO', color: '#86ddd3' } },
          ]
          : [
            { title: 'Agent calls toolbox', message: 'The agent supplies its Foundry credential and current opaque call ID to the hosted toolbox.', node: 'sandbox', route: ['sandbox', 'toolbox'], packet: { kind: 'context', label: 'Agent + call context', detail: 'HOSTED TOOLBOX', color: '#86ddd3' } },
            { title: 'Connection resolves user', message: 'The project connection governs OAuth sign-in, refresh, and downstream token injection for that user.', node: 'toolbox', route: ['sandbox', 'toolbox'], packet: { kind: 'event', label: 'Connection session', detail: 'PER-USER CREDENTIALS', color: '#86ddd3' } },
            { title: 'Work IQ executes', message: 'Work IQ receives its authorized tool call; consent, source permissions, billing, and policy still apply.', node: 'data', route: ['toolbox', 'data'], packet: { kind: 'token', label: 'User-scoped Work IQ', detail: 'SOURCE ACCESS APPLIES', color: '#86ddd3' } },
          ];
    case 5: {
      const result = evaluateDelegation({ scheme: input.scheme, connection: input.connection, hasUser: input.hasUser, hasCallId: input.hasCallId, consent: input.consent });
      const blocked = result.status === 'blocked';
      const blockedNode = input.connection === 'AgentOnBehalfOfUser' && input.scheme !== 'AgentBlueprint' || !input.hasUser || !input.hasCallId ? 'endpoint' : 'data';
      return [
        { title: 'Endpoint establishes caller', message: `The ${input.scheme} route must first establish a valid caller. AgentOnBehalfOfUser additionally requires AgentBlueprint.`, node: 'endpoint', route: ['caller', 'endpoint'], packet: { kind: 'token', label: input.scheme + ' request', detail: input.connection.toUpperCase(), color: blocked ? '#f0a282' : '#edc58e' } },
        { title: 'Resolve user + call', message: blockedNode === 'endpoint' && blocked ? result.body : 'The hosted sample requires a resolved user and the current opaque call ID; app-only endpoint access is not a substitute.', node: 'sandbox', route: ['endpoint', 'sandbox'], packet: { kind: 'context', label: 'Caller context', detail: 'USER + CURRENT CALL ID', color: blockedNode === 'endpoint' && blocked ? '#f0a282' : '#86ddd3' }, blocked: blocked && blockedNode === 'endpoint', blockedNode },
        { title: 'Connection delegates', message: input.connection === 'OAuth2' ? 'A separate provider session authorizes the user connection.' : 'Agent OBO uses the blueprint-authorized incoming user for the explicit downstream scope.', node: 'toolbox', route: ['sandbox', 'toolbox'], packet: { kind: 'context', label: input.connection, detail: 'CONSENT + CONNECTION', color: blocked ? '#f0a282' : '#86ddd3' } },
        { title: 'Work IQ authorizes', message: result.body, node: 'data', route: ['toolbox', 'data'], packet: { kind: 'token', label: 'WorkIQ tool call', detail: blocked ? 'DENIED' : 'SOURCE PERMISSIONS APPLY', color: blocked ? '#f0a282' : '#86ddd3' }, blocked, blockedNode },
      ];
    }
    case 6: {
      const result = evaluateTelemetry(input.telemetryFault);
      const faultStages: Record<TelemetryFault, number> = { none: 4, permission: 1, identity: 1, root: 2, conversation: 3, license: 4, payload: 4 };
      const blockedStep = faultStages[input.telemetryFault];
      return [
        { title: 'Runtime creates spans', message: 'The hosted agent begins one invocation and propagates trace and conversation context.', node: 'sandbox', route: ['sandbox', 'telemetry'], packet: { kind: 'event', label: 'invoke_agent', detail: 'ROOT SPAN', color: '#d3b1fa' } },
        { title: 'Agent identity signs', message: blockedStep === 1 ? result.body : 'A fresh app-only Observability token identifies the exporting runtime instance, not the blueprint.', node: 'sandbox', route: ['sandbox', 'telemetry'], packet: { kind: 'token', label: 'A365 S2S token', detail: 'RUNTIME INSTANCE', color: blockedStep === 1 ? '#f0a282' : '#d3b1fa' }, blocked: blockedStep === 1, blockedNode: 'sandbox' },
        { title: 'Span tree completes', message: blockedStep === 2 ? result.body : 'A complete run includes invoke_agent, chat, execute_tool, and output_messages where needed.', node: 'telemetry', route: ['sandbox', 'telemetry'], packet: { kind: 'event', label: 'Chat + tool spans', detail: 'ONE RUN / ONE ROOT', color: blockedStep === 2 ? '#f0a282' : '#d3b1fa' }, blocked: blockedStep === 2, blockedNode: 'telemetry' },
        { title: 'Correlate conversation', message: blockedStep === 3 ? result.body : 'Stable conversation, caller, channel, trace, and parent IDs keep every child attached to the visible run.', node: 'telemetry', route: ['sandbox', 'telemetry'], packet: { kind: 'event', label: 'Correlated run', detail: 'TRACE + CONVERSATION', color: blockedStep === 3 ? '#f0a282' : '#d3b1fa' }, blocked: blockedStep === 3, blockedNode: 'telemetry' },
        { title: 'Verify ingestion', message: result.body, node: 'telemetry', route: ['sandbox', 'telemetry'], packet: { kind: 'event', label: 'A365 Activity', detail: input.telemetryFault === 'none' ? 'VERIFY, DO NOT ASSUME' : 'CHECK INGESTION RESULT', color: input.telemetryFault === 'none' ? '#d3b1fa' : '#f0a282' }, blocked: result.status === 'blocked', blockedNode: 'telemetry' },
      ];
    }
    case 7:
      return [
        { title: 'Deploy + identify', message: 'Deploy the hosted source, then record agent, blueprint, instance, and principal IDs separately.', node: 'endpoint', packet: { kind: 'event', label: 'Deployment complete', detail: 'IDENTITIES RECORDED', color: '#b7c8ff' } },
        { title: 'Authorize endpoint', message: 'Configure the chosen endpoint scheme and preserve the complete schemes array on updates.', node: 'endpoint', route: ['caller', 'endpoint'], packet: { kind: 'token', label: 'Endpoint access', detail: 'SCHEME + CONSENT + ROLE', color: '#b7c8ff' } },
        { title: 'Connect user tools', message: 'Configure the Work IQ project connection, toolbox, consent, source permissions, and tenant policy.', node: 'toolbox', route: ['sandbox', 'toolbox'], packet: { kind: 'context', label: 'Tool connection', detail: 'USER-SCOPED AUTH', color: '#86ddd3' } },
        { title: 'Verify source access', message: 'Test deliberately different users so successful deployment is not mistaken for effective source authorization.', node: 'data', route: ['toolbox', 'data'], packet: { kind: 'token', label: 'Two-user test', detail: 'DIFFERENT SOURCE RIGHTS', color: '#86ddd3' } },
        { title: 'Grant telemetry', message: 'Assign OtelWrite to this Foundry runtime agent, then acquire a fresh S2S token and initialize one exporter pipeline.', node: 'telemetry', route: ['sandbox', 'telemetry'], packet: { kind: 'token', label: 'OtelWrite grant', detail: 'RUNTIME AGENT SP', color: '#d3b1fa' } },
        { title: 'Prove full run', message: 'Inspect accepted ingestion and Activity with complete identity, roots, correlation, and required attributes.', node: 'telemetry', route: ['sandbox', 'telemetry'], packet: { kind: 'event', label: 'Evidence captured', detail: 'END-TO-END VERIFICATION', color: '#d3b1fa' } },
      ];
    case 8:
      return input.exercise === 'arm'
        ? [
          { title: 'Runtime asks for ARM', message: 'The agent requests an app-only ARM token through the hosted token service.', node: 'token', route: ['sandbox', 'token'], packet: { kind: 'request', label: 'ARM token request', detail: 'HOSTED IDENTITY ENDPOINT', color: '#b7c8ff' } },
          { title: 'ARM token succeeds', message: 'Token issuance proves agent identity, not authorization for the requested Azure action.', node: 'sandbox', route: ['token', 'sandbox'], packet: { kind: 'token', label: 'ARM token', detail: 'VALID IDENTITY', color: '#edc58e' } },
          { title: 'Resource denies', message: 'ARM RBAC or Azure Policy rejects the operation. Fix the agent principal’s least-privilege role, not the endpoint caller.', node: 'data', route: ['sandbox', 'data'], packet: { kind: 'request', label: 'Azure operation', detail: 'RBAC / POLICY DENIED', color: '#f0a282' }, blocked: true, blockedNode: 'data' },
        ]
        : input.exercise === 'activity'
          ? [
            { title: 'Spans export', message: 'The exporter can receive HTTP success even while a span result or tenant prerequisite fails.', node: 'sandbox', route: ['sandbox', 'telemetry'], packet: { kind: 'event', label: 'OTel export', detail: 'HTTP IS NOT PROOF', color: '#d3b1fa' } },
            { title: 'Check grant + identity', message: 'Verify OtelWrite, the runtime instance’s token identity, and the S2S route.', node: 'telemetry', route: ['sandbox', 'telemetry'], packet: { kind: 'token', label: 'A365 token', detail: 'MATCH EXPORTING INSTANCE', color: '#d3b1fa' } },
            { title: 'Find missing root', message: 'Without invoke_agent, tool children may exist in hunting while MAC Activity has no visible agent run.', node: 'telemetry', route: ['sandbox', 'telemetry'], packet: { kind: 'event', label: 'Orphan child spans', detail: 'ACTIVITY EMPTY', color: '#f0a282' }, blocked: true, blockedNode: 'telemetry' },
          ]
          : [
            { title: 'Endpoint admits caller', message: 'The endpoint can succeed while Work IQ remains independently unauthorized.', node: 'endpoint', route: ['caller', 'endpoint'], packet: { kind: 'token', label: 'Caller admitted', detail: 'TOOL AUTH NOT YET PROVEN', color: '#edc58e' } },
            { title: 'Context reaches toolbox', message: 'The request carries the resolved user and current call ID into the connection path.', node: 'toolbox', route: ['sandbox', 'toolbox'], packet: { kind: 'context', label: 'User + call context', detail: 'CONNECTION LOOKUP', color: '#86ddd3' } },
            { title: 'Work IQ denies', message: 'Inspect downstream consent, source access, connection type, and tenant policy. Broader Azure RBAC does not repair this boundary.', node: 'data', route: ['toolbox', 'data'], packet: { kind: 'request', label: 'Work IQ request', detail: 'DELEGATED ACCESS DENIED', color: '#f0a282' }, blocked: true, blockedNode: 'data' },
          ];
    default:
      return [];
  }
}

export function chapterMapStepCount(index: number, input: ChapterMapInput) {
  return stepsForChapter(index, input).length;
}

export function buildChapterMap(index: number, input: ChapterMapInput, requestedStep: number): EndpointMapModel {
  const steps = stepsForChapter(index, input);
  const step = Math.max(0, Math.min(requestedStep, steps.length - 1));
  const story = steps[step];
  const activeIds = story.route ?? [story.node];
  const visible = new Set<NodeId>();
  for (const candidate of steps) {
    candidate.route?.forEach((id) => visible.add(id));
    visible.add(candidate.node);
  }
  if (index === 0) nodes.forEach((node) => visible.add(node.id));
  const mapNodes: MapNode[] = nodes.filter((node) => visible.has(node.id)).map((node) => ({
    ...node,
    kind: node.id,
    flatPosition: [25 + (visibleNodesOrder(node.id, [...visible]) % 3) * 25, 18 + Math.floor(visibleNodesOrder(node.id, [...visible]) / 3) * 27],
    step: steps.findIndex((candidate) => candidate.node === node.id),
    active: activeIds.includes(node.id) || story.node === node.id,
    blocked: Boolean(story.blocked && story.blockedNode === node.id),
    badge: story.node === node.id ? story.blocked ? 'REQUEST STOPPED' : story.title.toUpperCase() : undefined,
  }));
  const allEdges = steps.flatMap((candidate) => candidate.route ? [candidate.route] : []);
  const uniqueEdges = [...new Map(allEdges.map((edge) => [`${edge[0]}-${edge[1]}`, edge])).values()];
  const route = story.route ?? [];
  const packet = story.packet ?? defaultPacket;
  return {
    nodes: mapNodes,
    edges: uniqueEdges.map(([from, to]) => ({
      from,
      to,
      color: route[0] === from && route[1] === to ? packet.color : '#425b51',
      highlighted: route[0] === from && route[1] === to,
    })),
    route,
    packet: { ...packet, stopped: Boolean(story.blocked) },
    title: story.title,
    message: story.message,
    blocked: Boolean(story.blocked),
    step,
  };
}

function visibleNodesOrder(id: MapNodeId, ordered: NodeId[]) {
  const index = ordered.indexOf(id as NodeId);
  return index < 0 ? 0 : index;
}

export function chapterMapStages(index: number, input: ChapterMapInput) {
  return stepsForChapter(index, input).map(({ title }) => title);
}
