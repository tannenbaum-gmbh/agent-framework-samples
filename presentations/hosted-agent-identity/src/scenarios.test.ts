import { test } from 'node:test';
import assert from 'node:assert/strict';
import { endpointExperiment, endpointRepair, endpointStepLimit, evaluateDelegation, evaluateEndpoint, evaluateTelemetry, getEndpointSteps, requestedEndpointScope } from './scenarios.ts';
import { buildEndpointMap } from './endpointMap.ts';
import { buildChapterMap, chapterMapStepCount } from './chapterMap.ts';
import type { ChapterMapInput } from './chapterMap.ts';
import { fullTourCues } from './tour.ts';

const endpoint = { scheme: 'AzureRbac' as const, audienceMatches: true, clientAllowed: true, consent: true, hasRole: true, appOnly: false };
const delegation = { scheme: 'AgentBlueprint' as const, connection: 'AgentOnBehalfOfUser' as const, hasUser: true, hasCallId: true, consent: true };
const chapterInput: ChapterMapInput = {
  toolMode: 'toolbox', resource: 'foundry', unrelatedIdentity: false, scheme: 'AgentBlueprint',
  connection: 'OAuth2', hasUser: true, hasCallId: true, consent: true, telemetryFault: 'none', exercise: 'workiq',
};

test('a valid token still needs the selected audience and the Azure interaction role', () => {
  assert.equal(evaluateEndpoint(endpoint).status, 'ready');
  assert.equal(evaluateEndpoint({ ...endpoint, audienceMatches: false }).title, 'Wrong audience');
  assert.equal(evaluateEndpoint({ ...endpoint, hasRole: false }).title, 'Interaction role missing');
});

test('blueprint endpoint access does not require the Azure role, but consent and client rules remain independent', () => {
  const blueprint = { ...endpoint, scheme: 'AgentBlueprint' as const, hasRole: false };
  assert.equal(evaluateEndpoint(blueprint).status, 'ready');
  assert.equal(evaluateEndpoint({ ...blueprint, clientAllowed: false }).title, 'Client rejected');
  assert.equal(evaluateEndpoint({ ...blueprint, consent: false }).title, 'Token acquisition blocked');
});

test('app-only entry does not imply user context and blueprint clients still need allowlisting', () => {
  const blueprint = { ...endpoint, scheme: 'AgentBlueprint' as const, appOnly: true, consent: false };
  assert.equal(evaluateEndpoint(blueprint).status, 'caveat');
  assert.equal(evaluateEndpoint({ ...blueprint, clientAllowed: false }).status, 'blocked');
  assert.equal(evaluateEndpoint({ ...endpoint, appOnly: true, hasRole: false }).status, 'blocked');
});

test('generic chapter maps show chapter-specific artifacts and real stop locations', () => {
  const sandbox = buildChapterMap(2, chapterInput, 1);
  assert.equal(sandbox.packet.label, 'Caller bearer');
  assert.equal(sandbox.nodes.find((node) => node.id === 'endpoint')?.blocked, true);

  const wrongIdentity = buildChapterMap(3, { ...chapterInput, unrelatedIdentity: true }, 1);
  assert.equal(wrongIdentity.packet.label, 'Identity rejected');
  assert.equal(wrongIdentity.packet.stopped, true);
  assert.equal(wrongIdentity.nodes.find((node) => node.id === 'token')?.blocked, true);

  const deniedTool = buildChapterMap(8, chapterInput, 2);
  assert.equal(deniedTool.packet.label, 'Work IQ request');
  assert.deepEqual(deniedTool.route, ['toolbox', 'data']);
  assert.equal(deniedTool.nodes.find((node) => node.id === 'data')?.blocked, true);
});

test('chapter maps switch topology for tool modes and A365 fault types', () => {
  const learn = buildChapterMap(4, { ...chapterInput, toolMode: 'learn' }, 0);
  assert.deepEqual(learn.route, ['sandbox', 'learn']);
  assert.equal(learn.nodes.some((node) => node.id === 'toolbox'), false);

  const direct = buildChapterMap(4, { ...chapterInput, toolMode: 'direct' }, 1);
  assert.deepEqual(direct.route, ['sandbox', 'data']);
  assert.match(direct.message, /ACA/);

  const permission = buildChapterMap(6, { ...chapterInput, telemetryFault: 'permission' }, 1);
  assert.equal(permission.packet.label, 'A365 S2S token');
  assert.equal(permission.blocked, true);
  assert.match(permission.message, /OtelWrite/);
});

test('full narrated tour covers all chapters and every meaningful branch', () => {
  assert.equal(new Set(fullTourCues.map((cue) => cue.chapter)).size, 9);
  assert.ok(fullTourCues.length >= 50);
  assert.ok(fullTourCues.some((cue) => cue.path === 'AzureRbac delegated request'));
  assert.ok(fullTourCues.some((cue) => cue.path === 'AgentBlueprint client failure'));
  assert.ok(fullTourCues.some((cue) => cue.path === 'Public model-side Learn MCP'));
  assert.ok(fullTourCues.some((cue) => cue.path === 'Separate ACA direct MCP'));
  assert.ok(fullTourCues.some((cue) => cue.path === 'Telemetry fault: permission'));
  assert.ok(fullTourCues.some((cue) => cue.path.startsWith('Diagnosis: ')));
  assert.ok(fullTourCues.every((cue) => cue.narration.length > 80));
});

test('spoken narration is authored prose rather than repeated chapter or path labels', () => {
  assert.equal(new Set(fullTourCues.map((cue) => cue.narration)).size, fullTourCues.length);
  for (const cue of fullTourCues) {
    assert.ok(!cue.narration.startsWith(`${cue.path}.`), cue.id);
    assert.doesNotMatch(cue.narration, /\bStep \d+\./, cue.id);
    const map = cue.chapter === 1
      ? buildEndpointMap(cue.state.endpoint, cue.step)
      : buildChapterMap(cue.chapter, cue.state, cue.step);
    assert.notEqual(cue.narration, map.message, cue.id);
    assert.equal(cue.step, map.step, cue.id);
  }
});

test('narration includes consecutive steps even when a service handles more than one', () => {
  const paths = ['Complete hosted-agent overview', 'Incoming bearer to platform context', 'FOUNDRY runtime token path', 'ARM runtime token path', 'A365 runtime token path', 'Dependency-ordered setup'];
  for (const path of paths) {
    const cues = fullTourCues.filter((cue) => cue.path === path);
    assert.ok(cues.length > 0, path);
    assert.deepEqual(cues.map((cue) => cue.step), Array.from({ length: chapterMapStepCount(cues[0].chapter, cues[0].state) }, (_, index) => index), path);
  }
});

test('guided checks stop at the earliest unmet prerequisite and resume only after its repair', () => {
  const missing = { ...endpoint, consent: false, audienceMatches: false, hasRole: false };
  assert.equal(evaluateEndpoint(missing).title, 'Token acquisition blocked');
  assert.deepEqual(getEndpointSteps(missing).map((step) => step.status), ['ready', 'blocked', 'pending', 'pending', 'pending']);
  const consentFixed = { ...missing, consent: true };
  assert.equal(evaluateEndpoint(consentFixed).title, 'Wrong audience');
  assert.equal(endpointStepLimit(consentFixed), 2);
  assert.equal(getEndpointSteps(consentFixed)[3].status, 'pending');
  const audienceFixed = { ...consentFixed, audienceMatches: true };
  assert.equal(getEndpointSteps(audienceFixed)[3].failure?.title, 'Interaction role missing');
  const roleFixed = { ...audienceFixed, hasRole: true };
  assert.equal(getEndpointSteps(roleFixed)[4].status, 'caveat');
  assert.equal(evaluateEndpoint(roleFixed).status, 'ready');
});

test('paired checks use each scheme authorization, without confusing app-only with user consent', () => {
  const missingRole = { ...endpoint, hasRole: false };
  assert.equal(getEndpointSteps(missingRole)[3].status, 'blocked');
  assert.equal(getEndpointSteps({ ...missingRole, scheme: 'AgentBlueprint' })[3].status, 'ready');
  const workload = { ...endpoint, scheme: 'AgentBlueprint' as const, appOnly: true, consent: false, clientAllowed: false };
  assert.equal(getEndpointSteps(workload)[1].status, 'ready');
  assert.equal(getEndpointSteps(workload)[3].failure?.title, 'Client rejected');
  assert.equal(getEndpointSteps(workload)[4].status, 'pending');
  assert.equal(getEndpointSteps({ ...workload, clientAllowed: true })[4].status, 'caveat');
});

test('wrong-audience experiments show the actual other-resource request and preserve app-only scope shape', () => {
  assert.equal(requestedEndpointScope(endpoint), 'https://ai.azure.com/.default');
  assert.equal(requestedEndpointScope({ ...endpoint, audienceMatches: false }), 'api://<blueprint-client-id>/access_agent');
  assert.equal(requestedEndpointScope({ ...endpoint, appOnly: true, audienceMatches: false }), 'api://<blueprint-client-id>/.default');
  assert.equal(requestedEndpointScope({ ...endpoint, scheme: 'AgentBlueprint', audienceMatches: false }), 'https://ai.azure.com/.default');
});

test('map token issuance stops at Entra without inventing a bearer when consent is missing', () => {
  const missing = endpointExperiment(endpoint, 'consent');
  const model = buildEndpointMap(missing.input, 4);
  assert.equal(model.step, 1);
  assert.equal(model.packet.kind, 'request');
  assert.equal(model.packet.stopped, true);
  assert.deepEqual(model.route, ['caller', 'entra']);
  assert.equal(model.nodes.find((node) => node.blocked)?.id, 'entra');
  const repaired = { ...missing.input, ...endpointRepair(missing.input) };
  const issued = buildEndpointMap(repaired, 1);
  assert.equal(issued.packet.kind, 'token');
  assert.deepEqual(issued.route, ['entra', 'caller']);
  assert.equal(issued.blocked, false);
});

test('map branches select the matching gate and a missing role does not become a blueprint denial', () => {
  for (const scheme of ['AzureRbac', 'AgentBlueprint'] as const) {
    const fault = endpointExperiment({ ...endpoint, scheme }, 'authorization');
    const model = buildEndpointMap(fault.input, fault.step);
    const gate = scheme === 'AzureRbac' ? 'rbac' : 'blueprint';
    assert.deepEqual(model.route, ['endpoint', gate]);
    assert.equal(model.nodes.find((node) => node.blocked)?.id, gate);
    assert.equal(model.edges.filter((edge) => edge.highlighted).length, 1);
    const repaired = { ...fault.input, ...endpointRepair(fault.input) };
    assert.equal(buildEndpointMap(repaired, 3).blocked, false);
    assert.equal(buildEndpointMap(repaired, 3).nodes.filter((node) => node.blocked).length, 0);
  }
});

test('only context, never a caller bearer, travels from either gate into the sandbox', () => {
  for (const scheme of ['AzureRbac', 'AgentBlueprint'] as const) {
    for (const appOnly of [false, true]) {
      const model = buildEndpointMap({ ...endpoint, scheme, appOnly }, 4);
      assert.equal(model.packet.kind, 'context');
      assert.equal(model.packet.detail, 'NO CALLER BEARER');
      assert.deepEqual(model.route, [scheme === 'AzureRbac' ? 'rbac' : 'blueprint', 'sandbox']);
      assert.match(model.nodes.find((node) => node.id === 'sandbox')!.badge!, appOnly ? /NO SIGNED-IN USER/ : /PLATFORM CONTEXT ONLY/);
    }
  }
});

test('agent OBO cannot be used with an AzureRbac-authorized incoming request', () => {
  assert.equal(evaluateDelegation({ ...delegation, scheme: 'AzureRbac' }).title, 'Unsupported combination');
  assert.equal(evaluateDelegation(delegation).status, 'caveat');
  assert.equal(evaluateDelegation({ ...delegation, scheme: 'AzureRbac', connection: 'OAuth2' }).status, 'caveat');
});

test('neither missing request context nor missing downstream consent permits delegation', () => {
  assert.equal(evaluateDelegation({ ...delegation, hasUser: false }).title, 'Caller context missing');
  assert.equal(evaluateDelegation({ ...delegation, hasCallId: false }).title, 'Caller context missing');
  assert.equal(evaluateDelegation({ ...delegation, consent: false }).title, 'Downstream consent missing');
});

test('Foundry permission, identity, root span, correlation, and eligibility failures are distinct', () => {
  const titles = new Set(['permission', 'identity', 'root', 'conversation', 'license'].map((fault) => {
    const result = evaluateTelemetry(fault as 'permission' | 'identity' | 'root' | 'conversation' | 'license');
    assert.equal(result.status, 'blocked');
    return result.title;
  }));
  assert.equal(titles.size, 5);
  assert.match(evaluateTelemetry('permission').body, /Do not assume.*exception/);
  assert.match(evaluateTelemetry('license').body, /HTTP 200/);
});

test('metadata-only tracing is a conformance caveat, and aligned simulation never claims live proof', () => {
  assert.equal(evaluateTelemetry('payload').status, 'caveat');
  assert.equal(evaluateTelemetry('none').title, 'Ready to verify, not proven live');
});
