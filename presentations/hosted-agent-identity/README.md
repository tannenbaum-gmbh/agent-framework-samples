# Inside the Hosted Agent

An interactive, nine-chapter architecture field guide based on
[`microsoft-enterprise-architect-hosted`](../../samples/microsoft-enterprise-architect-hosted).
It explains AzureRbac versus AgentBlueprint endpoint authorization, the Foundry
hosted sandbox and token service, toolbox versus direct MCP execution, user
delegation, and Agent 365 observability.

## Run

Use Node.js 22.12+ (or a newer supported Node.js release) and npm:

```bash
cd presentations/hosted-agent-identity
npm ci
npm run dev
```

Open the localhost URL printed by Vite (normally `http://localhost:5173`).
In a remote development environment, forward that port first.

```bash
npm run build
npm run preview
```

The production output is a static site in `dist/`. Relative asset paths support
hosting under a subdirectory. Navigation uses URL fragments, so static hosting
does not require route rewrites.

If a trusted port-forwarding proxy uses a custom hostname, allow that exact host
without disabling Vite's host checks:

```bash
__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=<your-exact-preview-hostname> npm run preview
```

## Present and explore

- Select a chapter or use Next/Previous. Left/Right and Home/End work when focus
  is not inside an interactive control. Fragment URLs support deep links and
  browser Back/Forward.
- **Run narrated tour** performs the full automatic route: every chapter, both
  endpoint schemes and representative failures, every token resource and tool
  topology, delegation failures, all A365 fault types, and all diagnosis paths.
  The tour drives the same visible map state as the manual controls.
- The tour uses the browser's Web Speech API to generate an English narration
  overlay and keeps synchronized captions visible. The voiceover follows a
  continuous, authored story: transitions introduce each topic or scenario once,
  then explain what changes at the next boundary instead of reading map headings
  and path labels aloud. Audio depends on a system
  speech voice; unsupported or disabled voices leave the run in caption-only
  mode. Pause, previous/next, mute, and close controls remain available. No
  recording, analytics, network TTS service, or credentialed tenant call is used.
- Every chapter has an interactive **system map** with numbered steps, a current
  request or identity artifact, and a boundary-specific explanation. Select a
  component to inspect it and jump to its step. Scenario controls change the
  route, active service, token/event type, and stop point directly in that map.
- A compact chapter header keeps the map prominent: titles and descriptions sit
  side by side on larger screens, while the map height scales with the viewport.
  Small screens stack the full text above the readable 2D diagram.
- Use **Explore 3D** to orbit/zoom and **Reset architecture view** to restore the
  view. **Trace flow** animates the current edge; it is off by default and
  disabled for reduced-motion preferences. Rendering is demand-driven and flow
  animation pauses when the document is hidden.
- **2D view** offers the same component explanations. A WebGL failure also shows
  this fallback. Narrow screens start in 2D, with 3D available on request. All
  chapter content and controls are semantic HTML. The 2D maps retain chapter
  routes, moving-artifact labels, stop markers, and the full step console.
- **Sources & evidence** links each chapter to Microsoft Learn and to the
  repository revision researched. The source drawer includes documentation
  differences and sample-specific caveats.
- Chapter **Two ways in** includes **Compare**, **Configure**, and **Python**
  views with simultaneous AzureRbac/AgentBlueprint columns. Select either column
  to synchronize the existing simulator; its consent and authorization checks
  remain independent. On mobile, comparison values stack together per row.
- Chapter two's **system map is the simulator**: Entra issues a visible resource
  token, one endpoint branches into AzureRbac and AgentBlueprint gates, and a
  red stop marker identifies the service rejecting a request. Select a service,
  gate, or numbered map step to follow the request without scrolling to a guide.
  At sandbox entry the packet changes to platform call context; the caller
  bearer stops at the selected gate. Tokens and identities are illustrative.
- Use the map's **Inject an experiment** menu and **Repair on map** to see a
  failure and its repair at the actual boundary. **Trace flow** animates the
  3D packet only on request; reduced motion uses static markers. The mobile/2D
  and WebGL-fallback diagrams retain both gates, connecting arrows, failure
  markers, context boundaries, and all map controls. The map evaluates one gate
  at a time; it does not claim another configured scheme cannot authorize.
- The chapter's guided walkthrough follows five checks: prepare the client,
  acquire a token, validate it, authorize the caller, then enter the sandbox.
  Longer explanations are available under **Detailed step explanations**.
  **Next step** advances the explanation and highlights the corresponding system
  map boundary. Both columns explain the same step, using the same switches but
  alternative scheme-specific requests, not a single token accepted twice.
- Expand **Try a failure or app-only request** for isolated fault presets. A
  failure stops later checks; **Apply simulated fix** repairs only that
  prerequisite and leaves you at the same check. **Reset walkthrough** restores
  aligned delegated switches without changing the selected scheme. Changing
  switches re-evaluates the trace; token acquisition precedes gateway checks.
  Each trace evaluates one gate in isolation; with both schemes enabled, another
  scheme can independently authorize a valid token targeting its own resource.
- Matching comparison rows are highlighted as you advance. **Show only this
  step's comparison rows** filters the reference material to the current check.
  Client configuration and unmodeled token checks are explicitly assumed, not
  verified; endpoint admission never claims Work IQ or A365 access.
- The configuration view separates Foundry, Azure role, blueprint, and client-app
  settings, with illustrative scheme entries and omitted/null versus empty-list
  rules. Entries are not complete PATCH payloads: updates replace the entire
  schemes array, so preserve existing channel schemes and restrictions.
- Python examples are copyable, not executable in the site. Delegated examples
  use a registered local browser client and refreshable bearer-token providers.
  Supply the same agent OpenAI-compatible base URL for both schemes; use the
  actual configured blueprint scope. Read-only management inspection is separate
  from runtime invocation. Advanced certificate examples demonstrate app-only
  endpoint access, not user delegation or compatibility with this user-dependent
  Work IQ sample. The examples never print bearer tokens.

The read-only operator snippet uses the sample's `azure-ai-projects>=2.6.1,<3`
range. Version 2.6.1 requires `openai>=3.0.0`, whereas Learn's standalone runtime
examples list OpenAI 2.46.0. Use separate environments or resolve compatible SDK
versions together; do not combine those incompatible exact pins.

The site bundles its dependencies and uses no CDN fonts, external assets,
analytics, backend, sign-in, credentials, or live Azure/M365 requests. External
references open only when selected. The comparison controls are deterministic
educational simulations, not tenant configuration checks.

## Evidence and scope

Microsoft Learn was cross-checked on **18 December 2026**. Repository references
are pinned to `45984170f1432d6d8edb6432da1c9a8a69fc4508`. Current product details,
especially preview features, can change.

For **this Foundry walkthrough**, the setup explicitly requires
`Agent365.Observability.OtelWrite` on the runtime agent identity, following the
[Foundry permission guide](https://learn.microsoft.com/azure/foundry/agents/how-to/grant-agent-365-permissions)
and the user's observation that ingestion was rejected without it. General
A365 documentation describes a registered-instance S2S exception; the presentation
does not assume that exception works for this deployment. The reported failure
has not been reproduced by this educational site.

Other distinctions are intentional:

- The stable Foundry agent ID, blueprint client ID, runtime instance client ID,
  and service-principal object ID are not assumed interchangeable.
- The caller's incoming Authorization header is not automatically forwarded.
  Per-request user/call context, on-demand app-only tokens, and toolbox-managed
  downstream token injection are different mechanisms.
- Foundry-managed versus application-owned observability initialization are
  separate modes. Explicit application SDK configuration can override the
  Foundry resource's logging disablement; review that governance choice.
- The sample disables sensitive payload capture. The current A365 attribute
  reference requires some message/tool payloads. Complete conformance is not
  claimed, and collection is not silently enabled.
- The direct-OBO ACA sample has a different hosting model. Selecting that
  contrast changes the illustrated MCP execution lane; it is not a claim that
  ACA and Foundry share the same token service.

## Checks

```bash
npm test
npm run build
npm exec playwright install chromium  # once, if the browser is not installed
npm run test:browser
npm audit
```

Scenario tests cover endpoint audience/roles/consent, blueprint client
restrictions, chapter topology, map stop locations, agent OBO compatibility,
missing user/call context, and telemetry failure modes. Browser tests cover the
full chapter sequence and every chapter's on-map console, history, comparators,
sources, keyboard navigation, small screens, reduced motion, and WebGL fallback.
Browser checks do not prove live consent, identity, permissions, or telemetry
ingestion.

`src/content.ts` owns the sourced chapter content and architecture components.
`src/scenarios.ts` owns the illustrative decision rules. `src/Architecture.tsx`
renders the shared 3D/2D model; `src/App.tsx` provides navigation and controls.
`src/AccessComparison.tsx` renders the chapter-two comparison and accessible
copy controls; `src/accessExamples.ts` supplies the displayed Python examples.
`src/EndpointWalkthrough.tsx` renders the shared guided simulator, with ordered
checks in `src/scenarios.ts` and sourced explanations in `src/content.ts`.
`src/endpointMap.ts` derives the on-map nodes, selected branch, and artifact
type from those checks; `src/EndpointMapControls.tsx` provides its in-map console.
`src/chapterMap.ts` supplies the chapter-specific topologies and synchronized
artifacts for the rest of the presentation; `src/ChapterMapControls.tsx`
provides their shared numbered simulator console.
`src/tour.ts` defines the complete ordered path/branch sequence and narration;
`src/TourOverlay.tsx` provides its autoplay, captions, and audio controls.
