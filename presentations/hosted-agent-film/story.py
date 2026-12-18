"""Original voiceover and animation direction for the standalone explainer."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Scene:
    chapter: str
    title: str
    subtitle: str
    visual: str
    narration: tuple[str, ...]
    source: str
    variant: str = ""


SCENES = [
    Scene("THE QUESTION", "One request.\nWhose authority?", "Inside a Foundry hosted agent", "opening", (
        "Imagine asking an architect agent to find an internal design document.",
        "One friendly question launches several identity checks. The surprising part? They do not all use your identity.",
        "Let's follow the request, and watch what changes each time it crosses a boundary.",
    ), "Sample: microsoft-enterprise-architect-hosted"),
    Scene("THE QUESTION", "The door is not\nthe destination.", "CALLER  /  RUNTIME  /  DATA", "overview", (
        "Foundry first asks whether you may call the agent. The sandbox then runs code as an agent instance.",
        "Further along, Work IQ checks user access to information.",
        "Being allowed through the first door does not unlock the last one.",
    ), "Microsoft Learn: agent identity; hosted agents"),
    Scene("THE FRONT DOOR", "Same address.\nTwo different gates.", "AzureRbac  vs  AgentBlueprint", "gates", (
        "Both endpoint schemes authenticate with Microsoft Entra. The choice is not Entra versus some other identity provider.",
        "What changes is the token's target resource, and the rule that authorizes the caller.",
        "We'll test each gate separately.",
    ), "Microsoft Learn: agent endpoint authorization"),
    Scene("THE FRONT DOOR", "A token for Foundry.", "https://ai.azure.com/.default", "issuance", (
        "Start with Azure role based access.",
        "A delegated client requests a Foundry token. Its calling application needs the delegated permission and appropriate consent.",
        "Consent enables token acquisition. It does not assign an Azure role.",
    ), "Microsoft Learn: configure endpoint authorization", "rbac"),
    Scene("THE FRONT DOOR", "Identity is not\npermission.", "Foundry Agent Consumer  /  endpoints/interact/action", "gate_check", (
        "The endpoint checks the token audience, then the represented principal's interaction permission.",
        "Foundry Agent Consumer is the least privilege built in role for this interaction, at agent or project scope.",
        "A valid token without that permission still stops here.",
    ), "Microsoft Learn: configure endpoint authorization", "rbac"),
    Scene("THE FRONT DOOR", "Change the token.\nKeep the endpoint.", "AgentBlueprint  /  PREVIEW", "issuance", (
        "Now switch to Agent Blueprint, currently preview.",
        "The separate calling application requests the blueprint's exposed permission, normally access agent. Preauthorization or consent must allow it.",
        "The target is the blueprint resource, not the shared Foundry resource.",
    ), "Microsoft Learn: configure endpoint authorization", "blueprint"),
    Scene("THE FRONT DOOR", "Rules, not an\ninteraction role.", "Audience  +  tenant  +  client  +  scope", "gate_check", (
        "This gate applies blueprint token validation rules. Our example explicitly allows the calling client.",
        "No Foundry interaction role is required at this direct endpoint boundary.",
        "That does not make the entire application role free. Management and toolbox requirements remain separate.",
    ), "Microsoft Learn: endpoint authorization; toolbox authentication", "blueprint"),
    Scene("BREAK THE ASSUMPTION", "Denied before\narrival.", "MISSING CONSENT  /  NO TOKEN ISSUED", "failure", (
        "Remove delegated consent, and the first failure happens at Entra. There is no bearer token to deliver.",
        "An endpoint allowlist cannot repair this.",
        "Allowlisting a client and consenting to a delegated permission are separate decisions.",
    ), "Microsoft Learn: configure endpoint authorization", "consent"),
    Scene("BREAK THE ASSUMPTION", "Right person.\nWrong destination.", "WRONG AUDIENCE  /  STOP AT GATEWAY", "failure", (
        "Restore consent, but request a token for the other resource. The gateway rejects the audience.",
        "Adding Azure roles cannot change what that token targets.",
        "With the audience corrected, a missing interaction role or rejected blueprint client can still block authorization.",
    ), "Microsoft Learn: configure endpoint authorization", "audience"),
    Scene("THE SANDBOX", "The bearer\nstays outside.", "Authorization header  !=  sandbox credential", "boundary", (
        "After admission, the caller's original bearer does not automatically enter the hosted container.",
        "Watch it stop at the gateway while the request continues.",
        "This is a credential boundary, not a failed invocation.",
    ), "Microsoft Learn: hosted-agent runtime contract", "bearer"),
    Scene("THE SANDBOX", "Context crosses.\nCredentials do not.", "x-agent-user-id  +  x-agent-foundry-call-id", "boundary", (
        "With container protocol two, Foundry supplies a resolved user identifier and an opaque call identifier.",
        "Neither is a bearer token.",
        "Forward the current call identifier unchanged. Never invent one, hard code one, or reuse another user's context.",
    ), "Microsoft Learn: hosted-agent runtime contract", "context"),
    Scene("THE SANDBOX", "A workload is\nnot a person.", "APP-ONLY ENTRY  /  NO SIGNED-IN USER", "app_only", (
        "A workload can also invoke an authorized endpoint.",
        "Blueprint application access requires an explicit matching client allowlist. But its application token supplies no signed in user.",
        "Our sample's user dependent Work IQ turn can still fail after endpoint admission succeeds.",
    ), "Microsoft Learn: endpoint authorization; sample agent.py"),
    Scene("THE TOKEN WINDOW", "The agent gets\nits own credential.", "ManagedIdentityCredential  ->  platform token service", "token_service", (
        "So how does sandbox code authenticate? Azure Identity talks to the platform injected identity endpoint outside the sandbox.",
        "Despite the managed identity credential name, this is not access to the project managed identity.",
        "No general blueprint secret lives inside the container.",
    ), "Microsoft Learn: hosted-agent token service", "request"),
    Scene("THE TOKEN WINDOW", "One instance.\nDifferent destinations.", "Foundry  /  Azure Resource Manager  /  Observability", "resource_tokens", (
        "The token service issues resource specific, application only tokens as the permitted agent instance.",
        "A Foundry token, an Azure Resource Manager token, and an Observability token are not interchangeable.",
        "Trying an unrelated client identity is rejected, rather than silently borrowing another credential.",
    ), "Microsoft Learn: hosted-agent token service"),
    Scene("THE TOKEN WINDOW", "Do not mix\nthe identifiers.", "Agent ID  /  blueprint ID  /  instance ID  /  principal ID", "identities", (
        "Record the identifiers separately.",
        "The stable Foundry agent identifier names the agent. The blueprint client identifier describes its blueprint.",
        "Runtime instance client identity matters for tokens and telemetry, while the service principal object identifier is used in role assignments.",
    ), "Microsoft Learn: agent identity; token service"),
    Scene("THREE TOOL ROUTES", "Same protocol.\nDifferent plumbing.", "PUBLIC MODEL-SIDE MCP", "tools", (
        "An MCP tool name does not tell you who runs it or whose credentials apply.",
        "For public Microsoft Learn, the model side executes the call. No private Work IQ credential belongs on that route.",
        "A local completion event is not a remote execution timer.",
    ), "Sample agent.py; Microsoft Learn: toolbox integration", "public"),
    Scene("THREE TOOL ROUTES", "Let the connection\nresolve user access.", "HOSTED WORK IQ TOOLBOX", "tools", (
        "For the hosted toolbox, the agent supplies its Foundry credential plus current call context.",
        "The project connection governs downstream user authorization, including sign in and refresh where applicable.",
        "A connection identifier alone is not proof this caller may access the data.",
    ), "Microsoft Learn: toolbox authentication; hosted integration", "toolbox"),
    Scene("THREE TOOL ROUTES", "Direct means\nyou own the lifecycle.", "SEPARATE AZURE CONTAINER APPS SAMPLE", "tools", (
        "The separate Container Apps sample owns its direct MCP client and child agent delegation.",
        "Its launcher manages the credential lifecycle and token cache.",
        "That architecture is not evidence that the general Foundry sandbox automatically receives downstream user tokens.",
    ), "Sample: agent365-enterprise-architect-workiq", "direct"),
    Scene("WHOSE PERMISSIONS?", "A separate session.\nOr delegated authority.", "OAuth2  vs  AgentOnBehalfOfUser", "delegation", (
        "OAuth uses a separate provider session authorized by the user.",
        "The preview agent on behalf of connection instead requires an Agent Blueprint authorized request, explicit downstream scopes, and consent.",
        "Azure role based endpoint access does not support that agent delegation route.",
    ), "Microsoft Learn: configure user delegation", "compare"),
    Scene("WHOSE PERMISSIONS?", "Fail closed.\nNever guess the user.", "USER  +  CURRENT CALL  +  CONSENT  +  SOURCE ACCESS", "delegation", (
        "Remove the resolved user or current call identifier, and this sample stops.",
        "Restore both but remove downstream consent, and tool authorization still fails.",
        "Do not retry as the operator or another user. Source access and tenant policy remain the final checks.",
    ), "Sample agent.py; Microsoft Learn: user delegation", "failure"),
    Scene("AN INDEPENDENT LANE", "Exported is not\nthe same as visible.", "AGENT 365 OBSERVABILITY", "telemetry", (
        "Telemetry is another independent authorization path.",
        "The exporting runtime instance uses an application only Observability token and the server to server endpoint.",
        "The token identity, tenant, route, and recorded agent identity must agree. The blueprint is not a substitute exporter identity.",
    ), "Microsoft Learn: observability authentication setup", "identity"),
    Scene("AN INDEPENDENT LANE", "This Foundry path\nneeds the grant.", "Agent365.Observability.OtelWrite", "telemetry", (
        "For this Foundry deployment, explicitly grant the Observability write role to the runtime agent service principal.",
        "Missing permission was observed to reject ingestion.",
        "General Agent 365 guidance describes a registered instance exception; do not assume it applies to this Foundry setup.",
    ), "Microsoft Learn: grant Agent 365 permissions; user observation", "grant"),
    Scene("AN INDEPENDENT LANE", "Build a run.\nNot a pile of events.", "invoke_agent  ->  chat  +  execute_tool", "spans", (
        "A visible run needs an invocation root with properly related model and tool spans.",
        "Add asynchronous output spans where required, and preserve conversation, trace, and parent context.",
        "Without the root, child spans may reach hunting while Activity stays empty.",
    ), "Microsoft Learn: attribute reference; observability troubleshooting"),
    Scene("AN INDEPENDENT LANE", "Read the result.\nNot just the status.", "HTTP 200  !=  ACCEPTED INGESTION", "telemetry", (
        "An HTTP success code can still hide a per span rejection, including tenant licensing problems.",
        "Check activation, qualifying licensing, consent, accepted ingestion, and actual Activity.",
        "Also reconcile payload privacy with required attributes. Metadata only export is not proven fully conformant.",
    ), "Microsoft Learn: troubleshooting; attribute reference", "ingestion"),
    Scene("MAKE IT REAL", "Configure in order.\nVerify at each boundary.", "DEPLOY  ->  ENDPOINT  ->  TOOLS  ->  TELEMETRY", "setup", (
        "Deploy, identify the principals, then configure the endpoint and calling client.",
        "Preserve existing schemes when updating the complete authorization array.",
        "Next configure tools and consent. Test two users with deliberately different source rights, then verify the independent telemetry pipeline.",
    ), "Microsoft Learn: source deployment; configure endpoint; tool auth"),
    Scene("READ THE FAILURE", "Endpoint works.\nWork IQ denies.", "REPAIR THE DELEGATED BOUNDARY", "diagnosis", (
        "When endpoint access succeeds but Work IQ fails, follow the user and call context into the connection.",
        "Check consent, source access, and policy.",
        "Broader Azure role assignments are not a repair for a missing downstream delegated grant.",
    ), "Microsoft Learn: user delegation; toolbox authentication", "workiq"),
    Scene("READ THE FAILURE", "Token works.\nARM denies.", "REPAIR RESOURCE AUTHORIZATION", "diagnosis", (
        "When an ARM token is valid but the operation fails, authentication has already succeeded.",
        "Inspect the agent principal's effective Azure roles and Azure Policy at the target.",
        "Grant only the intended action at a narrow scope, never an operator credential fallback.",
    ), "Azure architect sample; Microsoft Learn: token service", "arm"),
    Scene("READ THE FAILURE", "Export succeeds.\nActivity is empty.", "INSPECT IDENTITY  /  INGESTION  /  ROOT  /  CORRELATION", "diagnosis", (
        "When export looks successful but Activity is empty, do not change unrelated endpoint or tool permissions.",
        "Check the exporting identity and write grant, then the ingestion result, invocation root, and conversation correlation.",
        "Find the failed boundary before broadening access.",
    ), "Microsoft Learn: direct OpenTelemetry troubleshooting", "activity"),
    Scene("THE PRINCIPLE", "Access to the agent\nis not access as the user.", "WHO CALLS?  /  WHO RUNS?  /  WHOSE AUTHORITY?", "closing", (
        "Every boundary asks its own question.",
        "The caller opens a conversation. The runtime has its own identity. Connections and resources decide what that identity may actually do.",
        "Follow the request, keep credentials and context distinct, and fix the permission that really failed.",
    ), "Based on the architect samples and Microsoft Learn"),
    Scene("SOURCES & SCOPE", "An architectural model.\nNot a live tenant test.", "Microsoft Learn + pinned repository evidence / 18 DEC 2026", "credits", (
        "This film is an independent technical explanation based on the repository and Microsoft Learn, reviewed December eighteenth, twenty twenty six.",
        "Preview features can change. Diagrams are illustrative, and the reported ingestion failure was not independently reproduced.",
        "Source references and the full transcript accompany the video.",
    ), "Original animation and script / locally synthesized narration"),
]
