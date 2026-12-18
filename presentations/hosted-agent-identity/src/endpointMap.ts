import type { NodeId } from './content';
import { endpointStepLimit, getEndpointSteps, requestedEndpointScope } from './scenarios.ts';
import type { EndpointInput } from './scenarios';

export type MapNodeId = NodeId | 'entra' | 'rbac' | 'blueprint';
export interface MapNode {
  id: MapNodeId;
  kind: NodeId;
  name: string;
  role: string;
  color: string;
  position: [number, number, number];
  flatPosition: [number, number];
  step: number;
  active: boolean;
  blocked: boolean;
  badge?: string;
}
export interface MapEdge { from: MapNodeId; to: MapNodeId; color: string; highlighted: boolean }
export interface EndpointMapModel {
  nodes: MapNode[];
  edges: MapEdge[];
  route: MapNodeId[];
  packet: { kind: 'request' | 'token' | 'context' | 'event'; label: string; detail: string; color: string; stopped: boolean };
  title: string;
  message: string;
  blocked: boolean;
  step: number;
}

export function buildEndpointMap(input: EndpointInput, requestedStep: number): EndpointMapModel {
  const step = Math.max(0, Math.min(requestedStep, endpointStepLimit(input)));
  const check = getEndpointSteps(input)[step];
  const gate = input.scheme === 'AzureRbac' ? 'rbac' : 'blueprint';
  const blocked = check.status === 'blocked';
  const current: MapNodeId = step === 0 ? 'caller' : step === 1 ? 'entra' : step === 2 ? 'endpoint' : step === 3 ? gate : 'sandbox';
  const route: MapNodeId[] = step === 0 ? [] : step === 1 ? blocked ? ['caller', 'entra'] : ['entra', 'caller'] : step === 2 ? ['caller', 'endpoint'] : step === 3 ? ['endpoint', gate] : [gate, 'sandbox'];
  const scope = requestedEndpointScope(input);
  const kind = step === 4 ? 'context' : step === 1 && blocked ? 'request' : 'token';
  const packet = {
    kind,
    label: kind === 'context' ? 'Call context' : kind === 'request' ? 'Token request' : scope.startsWith('https://ai.azure.com') ? 'Foundry token' : 'Blueprint token',
    detail: kind === 'context' ? 'NO CALLER BEARER' : kind === 'request' ? 'NO TOKEN ISSUED' : input.appOnly ? 'APP-ONLY / NO USER' : 'DELEGATED USER',
    color: blocked ? '#f0a282' : kind === 'context' ? '#86ddd3' : kind === 'request' ? '#b7c8ff' : '#edc58e',
    stopped: blocked,
  } satisfies EndpointMapModel['packet'];
  const node = (value: Omit<MapNode, 'active' | 'blocked'>): MapNode => ({
    ...value, active: value.id === current || (step === 4 && value.id === gate),
    blocked: blocked && value.id === current,
  });
  const mapNodes: MapNode[] = [
    node({ id: 'caller', kind: 'caller', name: 'Caller', role: input.appOnly ? 'CLIENT WORKLOAD' : 'USER + CLIENT APP', color: '#b7c8ff', position: [-4.4, 0, 0.6], flatPosition: [23, 14], step: 0, badge: step === 0 ? 'START HERE' : undefined }),
    node({ id: 'entra', kind: 'token', name: 'Microsoft Entra', role: 'TOKEN ISSUER / NOT SANDBOX', color: '#b7c8ff', position: [-3.4, 0, -2.7], flatPosition: [77, 14], step: 1, badge: step === 1 ? blocked ? 'STOP / CONSENT MISSING' : 'RESOURCE TOKEN ISSUED' : undefined }),
    node({ id: 'endpoint', kind: 'endpoint', name: 'Foundry endpoint', role: 'SAME URL / AUDIENCE CHECK', color: '#b7c8ff', position: [-1.5, 0, 0.6], flatPosition: [50, 37], step: 2, badge: step === 2 ? blocked ? 'STOP / WRONG RESOURCE' : 'TOKEN TARGET ALIGNED' : undefined }),
    node({ id: 'rbac', kind: 'endpoint', name: 'AzureRbac gate', role: 'AZURE INTERACTION ROLE', color: '#edc58e', position: [1.2, 0, -1.1], flatPosition: [23, 60], step: 3, badge: gate !== 'rbac' ? 'ALTERNATE GATE' : step === 3 ? blocked ? 'STOP / ROLE MISSING' : 'ROLE CHECK ALIGNED' : step === 4 ? 'CALLER BEARER STOPS' : 'SELECTED GATE' }),
    node({ id: 'blueprint', kind: 'endpoint', name: 'AgentBlueprint gate', role: 'BLUEPRINT TOKEN RULES', color: '#d3b1fa', position: [1.2, 0, 2.4], flatPosition: [77, 60], step: 3, badge: gate !== 'blueprint' ? 'ALTERNATE GATE' : step === 3 ? blocked ? 'STOP / CLIENT REJECTED' : 'CLIENT RULE ALIGNED' : step === 4 ? 'CALLER BEARER STOPS' : 'SELECTED GATE' }),
    node({ id: 'sandbox', kind: 'sandbox', name: 'Hosted sandbox', role: 'AGENT IDENTITY / NOT CALLER', color: '#86ddd3', position: [4.4, 0, 0.6], flatPosition: [50, 85], step: 4, badge: step === 4 ? input.appOnly ? 'NO SIGNED-IN USER' : 'PLATFORM CONTEXT ONLY' : undefined }),
  ];
  const connections: [MapNodeId, MapNodeId][] = [
    step === 1 && blocked ? ['caller', 'entra'] : ['entra', 'caller'],
    ['caller', 'endpoint'], ['endpoint', 'rbac'], ['endpoint', 'blueprint'], ['rbac', 'sandbox'], ['blueprint', 'sandbox'],
  ];
  const edges = connections.map(([from, to]) => {
    const highlighted = route[0] === from && route[1] === to;
    return { from, to, highlighted, color: highlighted ? packet.color : '#425b51' };
  });
  const messages = [
    'Start with the client, not the runtime identity. Select a gate on the map or advance the request.',
    input.appOnly ? 'Entra issues an app-only resource token using the workload credential. It contains no signed-in user.' : 'The client obtains a resource-specific user token from Entra before it calls the Foundry endpoint.',
    'The same endpoint checks the incoming token target. Scope requests and the resulting aud claim are different concepts.',
    input.scheme === 'AzureRbac' ? 'This gate needs the represented principal’s Azure interaction role. Consent does not grant that role.' : 'This gate checks blueprint token rules. The explicit client allowlist is not a consent grant or a Foundry role.',
    input.appOnly ? 'Only platform context crosses this boundary, not the caller bearer. No user is supplied, so this sample’s Work IQ turn can still fail.' : 'The caller bearer ends at the gate. Platform user/call context reaches the sandbox; tool access and A365 permissions remain separate.',
  ];
  return { nodes: mapNodes, edges, route, packet, step, blocked, title: check.failure?.title ?? check.title, message: check.failure?.body ?? messages[step] };
}
