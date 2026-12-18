import { buildChapterMap, chapterMapStepCount } from './chapterMap.ts';
import type { ChapterMapInput } from './chapterMap.ts';
import { buildEndpointMap } from './endpointMap.ts';
import { endpointStepLimit } from './scenarios.ts';
import type { Connection, EndpointInput, Scheme, TelemetryFault } from './scenarios.ts';

export interface TourPreset extends ChapterMapInput {
  endpoint: EndpointInput;
}

export interface TourCue {
  id: string;
  chapter: number;
  step: number;
  path: string;
  title: string;
  narration: string;
  state: TourPreset;
}

const base: TourPreset = {
  toolMode: 'toolbox',
  resource: 'foundry',
  unrelatedIdentity: false,
  scheme: 'AgentBlueprint',
  connection: 'OAuth2',
  hasUser: true,
  hasCallId: true,
  consent: true,
  telemetryFault: 'none',
  exercise: 'workiq',
  endpoint: {
    scheme: 'AzureRbac',
    audienceMatches: true,
    clientAllowed: true,
    consent: true,
    hasRole: true,
    appOnly: false,
  },
};

function genericPath(chapter: number, state: TourPreset, path: string, narration: string[], steps?: number[]) {
  const count = chapterMapStepCount(chapter, state);
  const stepList = steps ?? Array.from({ length: count }, (_, index) => index);
  if (narration.length !== stepList.length) throw new Error(`Narration for "${path}" must cover each of its ${stepList.length} map steps.`);
  return stepList.map((step, index): TourCue => {
    const current = buildChapterMap(chapter, state, step);
    return {
      id: `${chapter}-${path}-${step}`,
      chapter,
      step,
      path,
      title: current.title,
      narration: narration[index],
      state: { ...state },
    };
  });
}

function endpointPath(name: string, input: EndpointInput, narration: string[], requestedSteps?: number[]) {
  const limit = endpointStepLimit(input);
  const steps = requestedSteps ?? Array.from({ length: limit + 1 }, (_, index) => index);
  if (narration.length !== steps.length) throw new Error(`Narration for "${name}" must cover each of its ${steps.length} map steps.`);
  return steps.map((step, index): TourCue => {
    const model = buildEndpointMap(input, step);
    return {
      id: `1-${name}-${step}`,
      chapter: 1,
      step,
      path: name,
      title: model.title,
      narration: narration[index],
      state: { ...base, scheme: input.scheme, endpoint: { ...input } },
    };
  });
}

export function buildTourCues(): TourCue[] {
  const cues: TourCue[] = [];
  cues.push(...genericPath(0, base, 'Complete hosted-agent overview', [
    "Imagine asking this architect agent to find an internal design document. Let's follow that request and watch whose identity is used along the way.",
    "First, Foundry checks whether you're allowed to call the agent. Passing this gate opens the conversation; it doesn't open your company's data.",
    'Your request now reaches an isolated session running the Python agent. Notice the change: the code runs as an agent instance, not as you.',
    'To search internal information, the agent turns to the toolbox. This introduces another authorization boundary, with a connection that determines downstream user access.',
    'Finally, Work IQ applies that user access and the source permissions. Keep these three questions in mind: who can call, who is running, and whose data can they reach?',
  ]));

  cues.push(...endpointPath('AzureRbac delegated request', base.endpoint, [
    "Let's zoom into the front door. We'll try Azure role-based access first, using a separate client application configured to request Foundry's delegated permission.",
    'The client asks Microsoft Entra for a Foundry token. Consent allows this token request; an Azure role assignment does not replace that consent.',
    'Watch the token reach the endpoint. Its audience must identify the Foundry resource. A token intended for a different API cannot pass this check.',
    'Now comes the role check. The represented user needs the interaction permission, typically through Foundry Agent Consumer at the intended agent or project scope.',
    "With those checks aligned, the request enters the sandbox. The original bearer stays behind; platform context continues with the call. We'll examine that handoff shortly.",
  ]));
  cues.push(...endpointPath('AgentBlueprint delegated request', { ...base.endpoint, scheme: 'AgentBlueprint' }, [
    "Now keep the endpoint URL, but switch gates. Agent Blueprint is a preview alternative that targets the blueprint's exposed API instead of the shared Foundry resource.",
    'This time, the client requests the blueprint permission, normally called access agent. Preauthorization or consent must allow that request before any token reaches Foundry.',
    'The gateway checks the new audience against the blueprint configuration. Same address, different token target. The scope requested and the audience claim are related, but not identical strings.',
    'Instead of requiring a Foundry interaction role here, this gate applies blueprint token rules. Our example explicitly allows this client; tenant, scope, and other restrictions must also match.',
    'The sandbox receives the same kind of platform context as before. This different entrance has not granted Work IQ access or permission to export telemetry.',
  ]));
  cues.push(...endpointPath('Entra consent failure', { ...base.endpoint, consent: false }, [
    'What happens if we remove consent? The request stops at Entra, before a token is issued. Changing an endpoint allowlist cannot repair a missing delegated permission grant.',
  ], [1]));
  cues.push(...endpointPath('AzureRbac audience failure', { ...base.endpoint, audienceMatches: false }, [
    "Restore consent, but request the other resource's token. Now we reach the gateway and stop there. Extra Azure roles cannot turn a blueprint token into a Foundry token.",
  ], [2]));
  cues.push(...endpointPath('AzureRbac role failure', { ...base.endpoint, hasRole: false }, [
    "Let's fix the audience and remove the interaction role instead. Authentication succeeds, but authorization fails. The missing piece is this principal's endpoint permission, not another round of consent.",
  ], [3]));
  cues.push(...endpointPath('AgentBlueprint client failure', { ...base.endpoint, scheme: 'AgentBlueprint', clientAllowed: false }, [
    'Over at the blueprint gate, exclude the calling app from the configured allowlist. Even a consented, correctly targeted token is rejected. Consent and endpoint restrictions answer different questions.',
  ], [3]));
  cues.push(...endpointPath('AgentBlueprint app-only edge', { ...base.endpoint, scheme: 'AgentBlueprint', appOnly: true }, [
    "One last variation: replace the signed-in person with a workload. It requests an application token, and blueprint app-only access requires an explicit matching client allowlist.",
    "That workload may enter, but no signed-in user comes with it. Our architect sample still cannot complete its user-dependent Work IQ path. Endpoint success isn't user delegation.",
  ], [0, 4]));

  cues.push(...genericPath(2, base, 'Incoming bearer to platform context', [
    "Let's return to a signed-in user and slow down the sandbox handoff. The amber bearer belongs to the caller, and it arrives at Foundry's gateway.",
    "Here is where it ends. The red stop marks the credential boundary, not a failed invocation. Your container does not automatically receive the caller's Authorization header.",
    'Watch the marker change. The sandbox receives a resolved user identifier and an opaque Foundry call identifier. Neither of those is a bearer token.',
    "The agent forwards the current call identifier unchanged when it uses Foundry services. Never invent one or reuse another request's context; the connection needs the right caller for this turn.",
  ]));

  const runtimeNarration: Record<TourPreset['resource'], string[]> = {
    foundry: [
      'So how does the agent authenticate its own requests? The Azure Identity library asks the platform-provided token endpoint for a token targeting Foundry.',
      'The platform selects the current agent instance. Despite the managed identity credential name, this does not give the sandbox the project managed identity or a blueprint secret.',
      'A fresh, application-only Foundry token returns. This credential belongs to the running agent; it is not a copy of the user token that stopped at the gateway.',
      'The library can refresh it through the same endpoint. For toolbox calls, this agent credential still needs the current request context to reach the correct user connection.',
    ],
    arm: [
      "Now change only the requested resource to Azure Resource Manager. We're using the same token service, but asking for a token with a different destination.",
      "The selected identity hasn't changed: it's still the agent instance. The caller's document permissions do not define this agent's Azure privileges.",
      'An ARM token comes back, carrying application identity rather than delegated user authority. Receiving it proves identity, not permission to change Azure resources.',
      "ARM will apply that agent principal's role assignments and Azure Policy to the actual operation. Keep those permissions narrow; the user's Microsoft 365 consent is not a safety boundary here.",
    ],
    a365: [
      'For observability, we select a third destination: Agent 365. The request now targets the Observability API, not Foundry or Azure Resource Manager.',
      'Again, choose the exporting runtime instance. Using the blueprint identity here would break the required alignment between the token and the recorded agent.',
      'The returned token is application-only and intended for server-to-server export. It cannot be substituted with either of the resource tokens we just saw.',
      "For this Foundry deployment, also verify the explicit telemetry write grant. We'll follow that separate ingestion path after looking at tools and user delegation.",
    ],
  };
  for (const resource of ['foundry', 'arm', 'a365'] as const) {
    cues.push(...genericPath(3, { ...base, resource }, `${resource.toUpperCase()} runtime token path`, runtimeNarration[resource]));
  }
  cues.push(...genericPath(3, { ...base, unrelatedIdentity: true }, 'Rejected unrelated runtime identity', [
    "Try selecting an unrelated client identity, and the platform refuses. No token is issued. Knowing another application's identifier does not let sandbox code borrow its authority.",
  ], [1]));

  const toolNarration: Record<TourPreset['toolMode'], string[]> = {
    toolbox: [
      "Let's put that runtime credential to work. In the main hosted sample, the agent calls a Foundry toolbox with its Foundry token and the current call context.",
      'The project connection handles the downstream user authorization, including sign-in and refresh where applicable. A connection name alone does not establish access for this caller.',
      "Work IQ can now evaluate the tool request under the connection's user authorization. Source access, consent, billing, and tenant policy still apply at the far end.",
    ],
    learn: [
      "Compare that with a public documentation lookup. The model-side Microsoft Learn tool takes a different route, without a private user connection.",
      "Foundry executes this public MCP call outside the local agent runtime. No Work IQ token belongs here, and a local completion event doesn't measure the remote tool's execution time.",
    ],
    direct: [
      'Our third route belongs to the separate Azure Container Apps sample. Here the application owns its MCP client instead of using the hosted toolbox integration.',
      "Its launcher manages child-agent delegation and token caching. That's a different hosting architecture, not evidence that Foundry injects downstream user tokens into the general sandbox.",
    ],
  };
  for (const toolMode of ['toolbox', 'learn', 'direct'] as const) {
    const state = { ...base, toolMode };
    cues.push(...genericPath(4, state, toolMode === 'toolbox' ? 'Hosted Work IQ toolbox' : toolMode === 'learn' ? 'Public model-side Learn MCP' : 'Separate ACA direct MCP', toolNarration[toolMode]));
  }

  cues.push(...genericPath(5, { ...base, connection: 'OAuth2' }, 'OAuth2 user connection', [
    "Back in the hosted toolbox, whose permissions does the connection use? Start with OAuth: the user authorizes a separate provider session. That's distinct from signing in to the agent.",
    "The request must still identify the user and carry this turn's call context. The sample fails closed if either is missing.",
    'The connection can then resolve its stored user credentials and manage refresh. The agent does not need to manufacture a user token inside the sandbox.',
    'Even with that session aligned, verify source access for the intended user. Current toolbox passthrough guidance also calls for project-level Foundry Agent Consumer; endpoint access alone does not cover it.',
  ]));
  cues.push(...genericPath(5, { ...base, connection: 'AgentOnBehalfOfUser' }, 'AgentBlueprint on-behalf-of', [
    "Now switch to the preview agent on-behalf-of connection. Unlike a separate OAuth session, this route depends on an incoming request authorized through Agent Blueprint.",
    "It needs a real signed-in user as well as current call context. A successful application-only invocation cannot supply the person this flow requires.",
    'The connection requests the explicit Work IQ delegated scope for that user. The blueprint-authorized entrance enables this route; it does not remove downstream consent.',
    "With consent in place, Work IQ still applies source permissions and policy. Verify the effective downstream identity in your actual client and channel before treating the flow as proven.",
  ]));
  const delegationFailures: { connection: Connection; scheme: Scheme; hasUser: boolean; hasCallId: boolean; consent: boolean; name: string; step: number; narration: string }[] = [
    { connection: 'AgentOnBehalfOfUser', scheme: 'AzureRbac', hasUser: true, hasCallId: true, consent: true, name: 'Unsupported AzureRbac OBO', step: 1, narration: 'Change the entrance back to Azure role-based access while keeping agent on-behalf-of, and this combination is unsupported. Broader role assignments cannot enable a flow that requires Agent Blueprint.' },
    { connection: 'OAuth2', scheme: 'AgentBlueprint', hasUser: false, hasCallId: true, consent: true, name: 'Missing resolved user', step: 1, narration: 'Return to the OAuth connection, but remove the resolved user. The sample stops rather than guessing whose credentials to use. Never fall back to another user or a shared privileged identity.' },
    { connection: 'OAuth2', scheme: 'AgentBlueprint', hasUser: true, hasCallId: false, consent: true, name: 'Missing current call ID', step: 1, narration: 'Restore the user and remove the call identifier instead. We still stop: this user must be tied to the current request, not a remembered identifier from an earlier conversation.' },
    { connection: 'OAuth2', scheme: 'AgentBlueprint', hasUser: true, hasCallId: true, consent: false, name: 'Missing downstream consent', step: 3, narration: 'Finally, restore the context but remove downstream consent. The request can travel further, yet Work IQ remains unauthorized. Repair the connection grant, not the unrelated endpoint role.' },
  ];
  for (const failure of delegationFailures) {
    cues.push(...genericPath(5, { ...base, ...failure }, failure.name, [failure.narration], [failure.step]));
  }

  const telemetryNarration: Record<TelemetryFault, string> = {
    none: "Let's follow a separate path: telemetry from the runtime to Agent 365. Aligned credentials and spans are only the starting point. Check accepted ingestion and an actual Activity run before declaring success.",
    permission: "First, remove the telemetry write permission. In this Foundry setup, ingestion was observed to reject that omission. Grant OtelWrite to the runtime agent; don't assume the general registered-instance exception applies here.",
    identity: "Restore the grant, but export as the blueprint. That is the wrong identity. The token, tenant, server-to-server route, and span's agent identity must all describe the exporting runtime instance.",
    root: "Next, keep the correct identity but omit the invocation root. Child tool spans may appear in hunting while Activity stays empty. A collection of exported events is not necessarily a visible agent run.",
    conversation: 'Restore the root and break conversation correlation. The children can become detached again. Preserve conversation identifiers along with trace and parent relationships throughout the run.',
    license: "Now consider tenant eligibility. An HTTP success response can still contain a per-span licensing rejection. Read the ingestion result, and check qualifying licensing, activation, and consent instead of trusting the status code.",
    payload: "There's also a deliberate privacy trade-off in this sample: sensitive payload capture is disabled, while the canonical schema requires some message and tool content. Resolve that policy gap explicitly; metadata-only export isn't proven fully conformant.",
  };
  for (const fault of ['none', 'permission', 'identity', 'root', 'conversation', 'license', 'payload'] as TelemetryFault[]) {
    const step = fault === 'permission' || fault === 'identity' ? 1 : fault === 'root' ? 2 : fault === 'conversation' ? 3 : 4;
    cues.push(...genericPath(6, { ...base, telemetryFault: fault }, fault === 'none' ? 'Aligned telemetry pipeline' : `Telemetry fault: ${fault}`, [telemetryNarration[fault]], [step]));
  }

  cues.push(...genericPath(7, base, 'Dependency-ordered setup', [
    "Let's turn those boundaries into a deployment sequence. Deploy first, then record the stable agent identifier, blueprint client identifier, runtime instance identifier, and principal object identifier separately.",
    'Next, configure the caller entrance: resource token, consent, and the chosen authorization gate. When updating endpoint schemes, preserve the complete array so other clients and channels keep working.',
    'Then connect the tools. Choose the connection type deliberately and configure its delegated scopes, consent, source access, and tenant settings.',
    "Test with two users who have deliberately different permissions. Their results should reflect those differences; one successful administrator test doesn't prove isolation.",
    'Set up telemetry independently. For this Foundry path, verify the runtime agent write grant, acquire a fresh token, and choose one owner for initializing the exporter pipeline.',
    'Finish by proving a complete run in the receiving system. Check identity, root and child spans, correlation, ingestion, and visibility. Deployment success alone cannot establish any of those outcomes.',
  ]));
  const diagnosisNarration: Record<TourPreset['exercise'], string[]> = {
    workiq: [
      "Let's close with three troubleshooting situations. First, the endpoint works but Work IQ fails. We already know the front door opened, so don't start by broadening that permission.",
      "Follow the current user and call context into the connection. Confirm the connection type, its consent, and the identity that will reach the source.",
      "At the denial, check source access and policy for that user. Fix the delegated boundary that failed; giving the agent more Azure authority isn't the answer.",
    ],
    arm: [
      'Second situation: the runtime requests an ARM token and gets one. Start by confirming which agent instance requested it, rather than assuming it represents the caller.',
      "The valid token tells Azure who the agent is. It does not say that the requested operation is allowed. Authentication has succeeded; resource authorization is still ahead.",
      "Inspect the agent principal's effective role assignments and Azure Policy at the target. Grant only the intended action at a narrow scope, and never retry using the operator's identity.",
    ],
    activity: [
      'Last situation: export reports success, but Activity is empty. Follow the telemetry path rather than changing tool consent or endpoint roles.',
      'Verify the runtime write grant, token identity, and server-to-server route. Then inspect the ingestion response itself, not just the exporter log.',
      "Look for the missing invocation root and broken correlation. That's the central lesson: follow the request, identify the authority at each boundary, and repair the check that actually failed.",
    ],
  };
  for (const exercise of ['workiq', 'arm', 'activity'] as const) {
    cues.push(...genericPath(8, { ...base, exercise }, `Diagnosis: ${exercise === 'workiq' ? 'Work IQ denied' : exercise === 'arm' ? 'ARM denied' : 'Activity empty'}`, diagnosisNarration[exercise]));
  }
  return cues;
}

export const fullTourCues = buildTourCues();
