import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { chapters, nodes, setupSteps, sources } from './content';
import type { NodeId, SourceId } from './content';
import { endpointStepLimit, evaluateDelegation, evaluateEndpoint, evaluateTelemetry, requestedEndpointScope, resources, telemetryFaults } from './scenarios';
import type { Connection, EndpointInput, Result, Scheme, TelemetryFault } from './scenarios';
import AccessComparison from './AccessComparison';
import EndpointWalkthrough from './EndpointWalkthrough';
import EndpointMapControls from './EndpointMapControls';
import ChapterMapControls from './ChapterMapControls';
import { buildEndpointMap } from './endpointMap';
import { buildChapterMap } from './chapterMap';
import type { ChapterMapInput } from './chapterMap';
import { fullTourCues } from './tour';
import TourOverlay from './TourOverlay';

const Architecture = lazy(() => import('./Architecture'));

function Icon({ name, size = 18 }: { name: 'arrow' | 'back' | 'book' | 'cube' | 'close' | 'play' | 'pause' | 'reset' | 'external' | 'check' | 'layers'; size?: number }) {
  const paths = {
    arrow: <path d="M4 12h16m-6-6 6 6-6 6" />,
    back: <path d="M20 12H4m6-6-6 6 6 6" />,
    book: <><path d="M3 4h6a4 4 0 0 1 3 2 4 4 0 0 1 3-2h6v15h-6a4 4 0 0 0-3 2 4 4 0 0 0-3-2H3Z" /><path d="M12 6v15" /></>,
    cube: <><path d="m12 2 9 5v10l-9 5-9-5V7Z" /><path d="m3 7 9 5 9-5M12 12v10m-5-17 9 5" /></>,
    close: <path d="m6 6 12 12M6 18 18 6" />,
    play: <path d="m8 4 12 8-12 8Z" />,
    pause: <path d="M8 5v14M16 5v14" />,
    reset: <><path d="M3 10a9 9 0 1 1 1 7M3 4v6h6" /></>,
    external: <><path d="M14 3h7v7m0-7L10 14" /><path d="M10 3H3v18h18v-7" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    layers: <><path d="m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5" /></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function useMedia(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    media.addEventListener('change', update);
    update();
    return () => media.removeEventListener('change', update);
  }, [query]);
  return matches;
}

function chapterFromHash() {
  const index = chapters.findIndex((chapter) => `#${chapter.slug}` === window.location.hash);
  return index < 0 ? 0 : index;
}

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void }) {
  return <div className="control-group"><span className="control-label">{label}</span><div className="segmented" role="group" aria-label={label}>{options.map((option) => <button key={option.value} aria-pressed={value === option.value} onClick={() => onChange(option.value)}>{option.label}</button>)}</div></div>;
}

function ResultCard({ result }: { result: Result }) {
  return <div className={`result-card ${result.status}`} role="status" aria-label="Simulation result">
    <span className="result-symbol">{result.status === 'ready' ? <Icon name="check" size={16} /> : result.status === 'blocked' ? '!' : 'i'}</span>
    <div><strong>{result.title}</strong><p>{result.body}</p></div>
  </div>;
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return <label className="toggle"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /><span>{label}</span></label>;
}

function SourceLink({ id }: { id: SourceId }) {
  return <a className="source-link" href={sources[id].url} target="_blank" rel="noreferrer">{sources[id].title}<Icon name="external" size={13} /></a>;
}

function SourceDrawer({ chapterIndex, onClose }: { chapterIndex: number; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const chapter = chapters[chapterIndex];
  const entries = all ? Object.keys(sources) as SourceId[] : chapter.sources;
  return <dialog ref={dialog} className="source-dialog" onClose={onClose} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }} aria-labelledby="sources-title">
    <div className="drawer-inner">
      <div className="drawer-top"><span className="eyebrow">Evidence, not assumptions</span><button className="icon-button" onClick={onClose} aria-label="Close sources"><Icon name="close" /></button></div>
      <h2 id="sources-title">Open the source.</h2>
      <p className="drawer-description">Microsoft Learn cross-checked on <strong>18 December 2026</strong>. Repository links are pinned to the researched revision, not a moving branch.</p>
      <Segmented label="Source collection" value={all ? 'all' : 'chapter'} options={[{ value: 'chapter', label: 'This chapter' }, { value: 'all', label: 'All sources' }]} onChange={(value) => setAll(value === 'all')} />
      <div className="evidence-explainer"><span className="status-dot" /> {chapter.evidence}<p>{chapter.note}</p></div>
      <ol className="source-list">{entries.map((id) => <li key={id}><span>{sources[id].kind}</span><SourceLink id={id} /></li>)}</ol>
      <details className="caveats"><summary>Important research caveats</summary>
        <p><strong>Foundry A365 grant.</strong> The walkthrough follows Foundry’s explicit OtelWrite app-role setup and the user-reported permission rejection. General A365 docs describe a registered-instance S2S exception; its applicability to this Foundry deployment is not established.</p>
        <p><strong>IDs and reserved variables.</strong> Stable Foundry agent IDs are not assumed to be identity client IDs. Current runtime docs reserve FOUNDRY_* and AGENT_* variables, although the researched deploy script supplies FOUNDRY_PROJECT_ENDPOINT.</p>
        <p><strong>SDK and versioning.</strong> The sample imports FoundryToolbox from its pinned hosting package and pins a toolbox version. Current guidance uses agent_framework.foundry and recommends the consumer endpoint to follow promoted defaults.</p>
        <p><strong>Payload privacy.</strong> The sample disables sensitive payload recording; the current canonical table requires some message/tool payloads. Complete conformance is not claimed.</p>
        <p><strong>No live proof.</strong> This presentation makes no tenant calls. The reported permission error is user-provided evidence, not an incident reproduced here.</p>
      </details>
      <div className="drawer-footer">RESEARCH REVISION <code>45984170f143</code><br />Independent sample. Not an official Microsoft presentation.</div>
    </div>
  </dialog>;
}

export default function App() {
  const [chapterIndex, setChapterIndex] = useState(chapterFromHash);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [selected, setSelected] = useState<NodeId | null>(null);
  const [flat, setFlat] = useState(() => window.matchMedia('(max-width: 700px)').matches);
  const [explore, setExplore] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [reset, setReset] = useState(0);
  const [visible, setVisible] = useState(!document.hidden);
  const [scheme, setScheme] = useState<Scheme>('AzureRbac');
  const [audienceMatches, setAudienceMatches] = useState(true);
  const [clientAllowed, setClientAllowed] = useState(true);
  const [consent, setConsent] = useState(true);
  const [hasRole, setHasRole] = useState(true);
  const [appOnly, setAppOnly] = useState(false);
  const [endpointStep, setEndpointStep] = useState(0);
  const [chapterMapStep, setChapterMapStep] = useState(0);
  const [connection, setConnection] = useState<Connection>('OAuth2');
  const [hasUser, setHasUser] = useState(true);
  const [hasCallId, setHasCallId] = useState(true);
  const [toolMode, setToolMode] = useState<'toolbox' | 'learn' | 'direct'>('toolbox');
  const [resource, setResource] = useState<keyof typeof resources>('foundry');
  const [unrelatedIdentity, setUnrelatedIdentity] = useState(false);
  const [fault, setFault] = useState<TelemetryFault>('none');
  const [exercise, setExercise] = useState<'workiq' | 'arm' | 'activity'>('workiq');
  const [tourActive, setTourActive] = useState(false);
  const [tourIndex, setTourIndex] = useState(0);
  const [tourRunning, setTourRunning] = useState(false);
  const [tourAudio, setTourAudio] = useState(() => 'speechSynthesis' in window);
  const reduced = useMedia('(prefers-reduced-motion: reduce)');
  const chapter = chapters[chapterIndex];
  const selectedNode = nodes.find((node) => node.id === selected);
  const heading = useRef<HTMLHeadingElement>(null);
  const tourTimer = useRef<number | undefined>(undefined);

  const navigate = (index: number) => {
    const bounded = Math.max(0, Math.min(chapters.length - 1, index));
    if (bounded !== chapterIndex) window.location.hash = chapters[bounded].slug;
  };
  useEffect(() => {
    const update = () => { setChapterIndex(chapterFromHash()); setSelected(null); setPlaying(false); setChapterMapStep(0); };
    window.addEventListener('hashchange', update);
    const onVisibility = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => { window.removeEventListener('hashchange', update); document.removeEventListener('visibilitychange', onVisibility); };
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (sourceOpen || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if ((event.target as HTMLElement).closest('input, select, textarea, button, a, summary, [contenteditable="true"]')) return;
      if (event.key === 'ArrowRight') { event.preventDefault(); navigate(chapterIndex + 1); }
      if (event.key === 'ArrowLeft') { event.preventDefault(); navigate(chapterIndex - 1); }
      if (event.key === 'Home') { event.preventDefault(); navigate(0); }
      if (event.key === 'End') { event.preventDefault(); navigate(chapters.length - 1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  useEffect(() => {
    document.title = `${chapter.short} | Inside the Hosted Agent`;
    window.scrollTo({ top: 0, behavior: 'instant' });
    heading.current?.focus({ preventScroll: true });
    document.querySelector('[aria-current="step"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  }, [chapter]);
  useEffect(() => {
    if (!tourActive) return;
    const cue = fullTourCues[tourIndex];
    if (chapterIndex !== cue.chapter) {
      window.location.hash = chapters[cue.chapter].slug;
      return;
    }
    const state = cue.state;
    setToolMode(state.toolMode);
    setResource(state.resource);
    setUnrelatedIdentity(state.unrelatedIdentity);
    setScheme(cue.chapter === 1 ? state.endpoint.scheme : state.scheme);
    setConnection(state.connection);
    setHasUser(state.hasUser);
    setHasCallId(state.hasCallId);
    setConsent(cue.chapter === 1 ? state.endpoint.consent : state.consent);
    setFault(state.telemetryFault);
    setExercise(state.exercise);
    setAudienceMatches(state.endpoint.audienceMatches);
    setClientAllowed(state.endpoint.clientAllowed);
    setHasRole(state.endpoint.hasRole);
    setAppOnly(state.endpoint.appOnly);
    setEndpointStep(cue.chapter === 1 ? cue.step : 0);
    setChapterMapStep(cue.chapter === 1 ? 0 : cue.step);
    setSelected(null);
    setPlaying(tourRunning);
  }, [tourActive, tourIndex, chapterIndex, tourRunning]);
  useEffect(() => {
    if (!tourActive || !tourRunning || chapterIndex !== fullTourCues[tourIndex].chapter) return;
    const cue = fullTourCues[tourIndex];
    const speech = 'speechSynthesis' in window ? window.speechSynthesis : undefined;
    let advanced = false;
    let utterance: SpeechSynthesisUtterance | undefined;
    const advance = () => {
      if (advanced) return;
      advanced = true;
      if (tourTimer.current) window.clearTimeout(tourTimer.current);
      setTourIndex((current) => {
        if (current >= fullTourCues.length - 1) {
          setTourRunning(false);
          return current;
        }
        return current + 1;
      });
    };
    const speechDuration = Math.max(12000, Math.ceil(cue.narration.split(/\s+/).length / 2.1 * 1000) + 3500);
    if (tourAudio && speech) {
      speech.cancel();
      utterance = new SpeechSynthesisUtterance(cue.narration);
      const english = speech.getVoices().find((voice) => voice.lang.toLowerCase().startsWith('en') && voice.default)
        ?? speech.getVoices().find((voice) => voice.lang.toLowerCase().startsWith('en'));
      if (english) utterance.voice = english;
      utterance.rate = 0.96;
      utterance.pitch = 1;
      utterance.onend = advance;
      utterance.onerror = (event) => {
        if (event.error === 'canceled' || event.error === 'interrupted') return;
        tourTimer.current = window.setTimeout(advance, 3500);
      };
      speech.speak(utterance);
      tourTimer.current = window.setTimeout(advance, Math.max(60000, speechDuration * 2));
    } else {
      tourTimer.current = window.setTimeout(advance, Math.max(9000, speechDuration));
    }
    return () => {
      if (tourTimer.current) window.clearTimeout(tourTimer.current);
      if (utterance) {
        utterance.onend = null;
        utterance.onerror = null;
      }
      speech?.cancel();
    };
  }, [tourActive, tourRunning, tourAudio, tourIndex, chapterIndex]);

  const endpointInput: EndpointInput = { scheme, audienceMatches, clientAllowed, consent, hasRole, appOnly };
  const currentEndpointStep = Math.min(endpointStep, endpointStepLimit(endpointInput));
  const updateEndpoint = (changes: Partial<EndpointInput>, step = currentEndpointStep) => {
    const next = { ...endpointInput, ...changes };
    setScheme(next.scheme);
    setAudienceMatches(next.audienceMatches);
    setClientAllowed(next.clientAllowed);
    setConsent(next.consent);
    setHasRole(next.hasRole);
    setAppOnly(next.appOnly);
    setPlaying(false);
    setEndpointStep(Math.max(0, Math.min(step, endpointStepLimit(next))));
  };
  const walkthrough = {
    input: endpointInput,
    step: currentEndpointStep,
    onStepChange: (step: number) => { setEndpointStep(Math.max(0, Math.min(step, endpointStepLimit(endpointInput)))); setPlaying(false); },
    onChange: updateEndpoint,
  };
  const endpointMap = buildEndpointMap(endpointInput, currentEndpointStep);
  const chapterMapInput: ChapterMapInput = {
    toolMode, resource, unrelatedIdentity, scheme, connection, hasUser, hasCallId, consent,
    telemetryFault: fault, exercise,
  };
  const chapterMap = chapterIndex === 1 ? endpointMap : buildChapterMap(chapterIndex, chapterMapInput, chapterMapStep);

  let path = chapter.path;
  let active = chapter.active;
  if (chapterIndex === 1) {
    path = currentEndpointStep < 2 ? ['caller'] : currentEndpointStep < 4 ? ['caller', 'endpoint'] : ['endpoint', 'sandbox'];
    active = [...path];
  }
  if (chapterIndex === 4) {
    path = toolMode === 'learn' ? ['sandbox', 'learn'] : toolMode === 'direct' ? ['sandbox', 'data'] : ['sandbox', 'toolbox', 'data'];
    active = [...path];
  }
  if (chapterIndex === 8) {
    path = exercise === 'workiq' ? ['sandbox', 'toolbox', 'data'] : exercise === 'arm' ? ['sandbox', 'token', 'sandbox'] : ['sandbox', 'telemetry'];
    active = [...path];
  }
  const endpointResult = evaluateEndpoint(endpointInput);
  const delegationResult = evaluateDelegation({ scheme, connection, hasUser, hasCallId, consent });
  const telemetryResult = evaluateTelemetry(fault);
  const chapterNumber = String(chapterIndex + 1).padStart(2, '0');
  const startFullTour = () => {
    setTourIndex(0);
    setTourActive(true);
    setTourRunning(true);
  };
  const stopFullTour = () => {
    window.speechSynthesis?.cancel();
    setTourActive(false);
    setTourRunning(false);
    setPlaying(false);
  };

  let interaction: ReactNode;
  if (chapterIndex === 1) {
    interaction = <>
      <div className="controls-row"><Segmented label="Endpoint scheme" value={scheme} onChange={(value) => updateEndpoint({ scheme: value })} options={[{ value: 'AzureRbac', label: 'AzureRbac' }, { value: 'AgentBlueprint', label: 'AgentBlueprint ↗' }]} />
        <div className="token-readout"><span className="control-label">REQUESTED SCOPE</span><code>{requestedEndpointScope(endpointInput)}</code></div></div>
      <div className="checks"><Toggle label="Matching audience" checked={audienceMatches} onChange={(value) => updateEndpoint({ audienceMatches: value })} />
        {scheme === 'AzureRbac' ? <Toggle label="Interaction role" checked={hasRole} onChange={(value) => updateEndpoint({ hasRole: value })} /> : <Toggle label="Client allowlisted" checked={clientAllowed} onChange={(value) => updateEndpoint({ clientAllowed: value })} />}
        <Toggle label="App-only caller" checked={appOnly} onChange={(value) => updateEndpoint({ appOnly: value })} />
        {!appOnly && <Toggle label="Client consent / preauthorization" checked={consent} onChange={(value) => updateEndpoint({ consent: value })} />}</div>
      <p className="interaction-caption">Configuration preview below; the walkthrough explains each check in request order. All unmodeled token and client settings are assumed aligned, not verified.</p>
      <ResultCard result={endpointResult} />
      <details className="map-detail-notes"><summary>Detailed step explanations</summary><EndpointWalkthrough {...walkthrough} /></details>
    </>;
  } else if (chapterIndex === 2) {
    interaction = <>
      <div className="header-flow"><div><span className="flow-tag stopped">STOPS HERE</span><code>Authorization: Bearer …</code><small>Caller → gateway</small></div><Icon name="arrow" /><div><span className="flow-tag passes">PLATFORM CONTEXT</span><code>x-agent-user-id<br />x-agent-foundry-call-id</code><small>Gateway → sandbox</small></div></div>
      <p className="interaction-caption">The first is a credential. The others let Foundry correlate and resolve the current caller. They are not interchangeable.</p>
    </>;
  } else if (chapterIndex === 3) {
    interaction = <>
      <Segmented label="Request a token for" value={resource} onChange={(value) => { setResource(value); setChapterMapStep(0); }} options={Object.entries(resources).map(([value, item]) => ({ value: value as keyof typeof resources, label: item.label }))} />
      <div className="token-card"><span className="control-label">RESOURCE-SPECIFIC / APP-ONLY</span><code>{resources[resource].scope}</code><p>{resources[resource].text}</p></div>
      <div className="checks"><Toggle label="Try an unrelated identity client ID" checked={unrelatedIdentity} onChange={(value) => { setUnrelatedIdentity(value); setChapterMapStep(value ? 1 : 0); }} /></div>
      {unrelatedIdentity && <ResultCard result={{ status: 'blocked', title: 'Identity selection rejected', body: 'The hosted token service does not allow an arbitrary client ID. Omit client ID for the current agent, or select an identity permitted by the runtime. No token is returned for the unrelated identity.' }} />}
      <details className="inline-details"><summary>Which runtime IDs should I read?</summary><p><code>FOUNDRY_AGENT_INSTANCE_CLIENT_ID</code> selects the current instance; <code>FOUNDRY_AGENT_DEFAULT_INSTANCE_CLIENT_ID</code> identifies the default. Use <code>FOUNDRY_AGENT_BLUEPRINT_CLIENT_ID</code> only for the blueprint concept, not the general resource-token identity. If the instance variable is absent, omit client ID to use the current instance.</p></details>
    </>;
  } else if (chapterIndex === 4) {
    const modeContent = {
      toolbox: ['Hosted toolbox', 'Agent → toolbox with Foundry token + current call ID → Work IQ with connection-managed user authorization. The hosting integration preserves per-request context.'],
      learn: ['Public model-side MCP', 'Agent → Foundry model service → Microsoft Learn MCP. No private user credential is needed. A completion record is not a measured remote execution duration.'],
      direct: ['Separate ACA sample', 'Agent-owned MCP client → Work IQ using child-agent OBO. Its launcher, managed identity federation, blueprint exchange, and token cache belong to the separate ACA hosting model.'],
    };
    interaction = <>
      <Segmented label="Trace the execution" value={toolMode} onChange={(value) => { setToolMode(value); setChapterMapStep(0); }} options={[{ value: 'toolbox', label: 'Work IQ toolbox' }, { value: 'learn', label: 'Public Learn MCP' }, { value: 'direct', label: 'Direct MCP / ACA' }]} />
      <div className="route-explainer" role="status"><strong>{modeContent[toolMode][0]}</strong><p>{modeContent[toolMode][1]}</p></div>
    </>;
  } else if (chapterIndex === 5) {
    interaction = <>
      <div className="controls-row"><Segmented label="Incoming scheme" value={scheme} onChange={setScheme} options={[{ value: 'AzureRbac', label: 'AzureRbac' }, { value: 'AgentBlueprint', label: 'AgentBlueprint' }]} />
        <Segmented label="Work IQ connection" value={connection} onChange={setConnection} options={[{ value: 'OAuth2', label: 'OAuth2' }, { value: 'AgentOnBehalfOfUser', label: 'Agent OBO ↗' }]} /></div>
      <div className="checks"><Toggle label="Resolved user" checked={hasUser} onChange={setHasUser} /><Toggle label="Current call ID" checked={hasCallId} onChange={setHasCallId} /><Toggle label="Downstream consent" checked={consent} onChange={setConsent} /></div>
      <ResultCard result={delegationResult} />
    </>;
  } else if (chapterIndex === 6) {
    interaction = <>
      <div className="controls-row"><label className="select-control"><span className="control-label">BREAK ONE PREREQUISITE</span><select value={fault} onChange={(event) => {
        const next = event.target.value as TelemetryFault;
        setFault(next);
        setChapterMapStep(({ permission: 1, identity: 1, root: 2, conversation: 3, license: 4, payload: 4, none: 0 } as const)[next]);
      }}>{telemetryFaults.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
        <div className="trace-tree" aria-label="Required trace hierarchy"><span className={fault === 'root' ? 'missing' : ''}>● invoke_agent</span><small>└ chat &nbsp; └ execute_tool</small><small>└ output_messages <em>if needed</em></small></div></div>
      <ResultCard result={telemetryResult} />
      <details className="inline-details"><summary>Exact Foundry grant and exporter settings</summary>
        <p>Resource application ID: <code>9b975845-388f-4429-889e-eab1ef63949c</code><br />
          Application role: <code>Agent365.Observability.OtelWrite</code><br />
          Role ID: <code>8f71190c-00c8-461d-a63b-f74abde9ba52</code></p>
        <p>Assign to the runtime agent service principal, not the blueprint. Resolve the Observability service principal in your own tenant; its object ID is tenant-specific. Verify the appRoleAssignment and request a fresh token after the grant.</p>
        <pre className="code-example"><code>{`use_microsoft_opentelemetry(
    enable_a365=True,
    a365_enable_observability_exporter=True,
    a365_use_s2s_endpoint=True,
    a365_token_resolver=resolve_runtime_agent_token,
)`}</code></pre>
        <p>Illustrative configuration, not a complete implementation. The resolver must obtain and refresh the matching instance’s app-only Observability token. Do not initialize a second telemetry provider; reconcile payload policy with the required schema.</p>
      </details>
    </>;
  } else if (chapterIndex === 7) {
    interaction = <div className="setup-list">{setupSteps.map((step, index) => <details key={step.title}><summary><span>{String(index + 1).padStart(2, '0')}</span><strong>{step.title}</strong><small>{step.owner}</small></summary><p>{step.body}</p><SourceLink id={step.source} /></details>)}</div>;
  } else if (chapterIndex === 8) {
    const cases = {
      workiq: { status: 'blocked' as const, title: 'The failure is at the delegated tool boundary', body: 'Inspect the connection, current call ID, resolved user, Work IQ consent, source access, and policy. Do not retry with the host’s app-only credential or another user.' },
      arm: { status: 'blocked' as const, title: 'The failure is at resource authorization', body: 'A valid ARM token identifies the agent. ARM still checks that agent’s effective RBAC and Azure Policy. Grant only the intended action at the narrowest workable scope; verify the caller in Activity Log.' },
      activity: evaluateTelemetry('root'),
    };
    interaction = <>
      <Segmented label="Choose a failure to investigate" value={exercise} onChange={(value) => { setExercise(value); setChapterMapStep(0); }} options={[{ value: 'workiq', label: 'Work IQ denied' }, { value: 'arm', label: 'ARM denied' }, { value: 'activity', label: 'Activity empty' }]} />
      <ResultCard result={cases[exercise]} />
    </>;
  } else {
    interaction = <div className="boundary-cards"><div><span>01</span><strong>Who can call?</strong><small>Endpoint authorization</small></div><Icon name="arrow" /><div><span>02</span><strong>Who is running?</strong><small>Agent instance identity</small></div><Icon name="arrow" /><div><span>03</span><strong>Whose authority?</strong><small>Downstream authorization</small></div></div>;
  }

  return <div className="app-shell">
    <a className="skip-link" href="#chapter-content" onClick={(event) => { event.preventDefault(); heading.current?.focus(); }}>Skip to chapter content</a>
    <header className="topbar">
      <a className="brand" href="#the-big-picture"><span className="brand-symbol"><Icon name="cube" size={23} /></span><span>BOUNDARY<span className="brand-light"> / FIELD GUIDES</span></span></a>
      <div className="topbar-center"><span className="status-dot" /> ARCHITECTURE, MADE VISIBLE</div>
      <div className="topbar-actions"><button className="tour-button" onClick={startFullTour}><Icon name="play" /><span>Run narrated tour</span></button><button className="sources-button" onClick={() => setSourceOpen(true)}><Icon name="book" /><span>Sources & evidence</span><span className="source-count">{Object.keys(sources).length}</span></button></div>
    </header>
    <div className="workspace">
      <aside className="sidebar">
        <div className="guide-label">EXPLORATION 001</div><div className="sidebar-title">Inside the<br />Hosted Agent<span className="tiny-square" /></div>
        <div className="sidebar-rule" />
        <nav aria-label="Presentation chapters">{chapters.map((item, index) => <a href={`#${item.slug}`} key={item.slug} className={chapterIndex === index ? 'chapter-link current' : 'chapter-link'} aria-current={chapterIndex === index ? 'step' : undefined}><span>{String(index + 1).padStart(2, '0')}</span>{item.short}{chapterIndex === index && <span className="chapter-indicator" />}</a>)}</nav>
        <div className="sidebar-bottom"><span className="preview-label">FOUNDRY + AGENT 365</span><p>A code-owned agent.<br />An identity-aware platform.</p><span className="research-date">LEARN CHECK / DEC 18, 2026</span></div>
      </aside>
      <main id="chapter-content">
        <section className="chapter-intro" aria-labelledby="chapter-title">
          <div className="intro-copy"><div className="eyebrow"><span className="accent-line" />{chapter.eyebrow}</div>
            <h1 id="chapter-title" tabIndex={-1} ref={heading}>{chapter.title}{' '}<span>{chapter.accent}</span></h1>
            <p>{chapter.description}</p></div>
          <div className="chapter-stamp" aria-hidden="true"><span>{chapterNumber}</span><small>/ 09</small></div>
        </section>
        <div className="content-grid endpoint-map-layout">
          <div className="experience-column">
            <section className="architecture-panel endpoint-architecture" aria-label="Interactive agent architecture">
              <div className="stage-toolbar"><div className="stage-title"><span className="status-dot" />{chapterIndex === 4 && toolMode === 'direct' ? 'ACA CONTRAST MODEL' : `${chapter.short.toUpperCase()} / SYSTEM MAP`}</div>
                <div className="stage-tools">
                  <button className={flat ? 'text-control active' : 'text-control'} onClick={() => setFlat(!flat)} aria-pressed={flat}>{flat ? '3D view' : '2D view'}</button>
                  {!flat && <button className={explore ? 'text-control active' : 'text-control'} onClick={() => setExplore(!explore)} aria-pressed={explore}>{explore ? 'Exit explore' : 'Explore 3D'}</button>}
                  <button className="icon-button" onClick={() => { setReset(reset + 1); setSelected(null); setPlaying(false); }} aria-label="Reset architecture view"><Icon name="reset" size={15} /></button>
                </div>
              </div>
              <div className="stage endpoint-stage">
                <div className="endpoint-map-visual">
                <div className="map-coordinate">{chapterIndex === 1 ? <>ONE ENDPOINT / TWO ALTERNATE GATES<br /><span>SELECT A SERVICE TO FOLLOW THE REQUEST</span></> : <>{chapter.short.toUpperCase()} / ACTIVE BOUNDARY<br /><span>SELECT A SERVICE OR ADVANCE THE STORY</span></>}</div>
                <Suspense fallback={<div className="canvas-loading" role="status">Loading interactive architecture…</div>}>
                  <Architecture active={active} path={path} selected={selected} onSelect={setSelected} playing={playing && visible} reduced={reduced} explore={explore} flat={flat} reset={reset} endpoint={{
                    model: chapterMap,
                    onNodeSelect: chapterIndex === 1
                      ? (node) => updateEndpoint({ scheme: node.id === 'rbac' ? 'AzureRbac' : node.id === 'blueprint' ? 'AgentBlueprint' : scheme }, node.step)
                      : (node) => { setChapterMapStep(Math.max(0, node.step)); setSelected(node.kind); setPlaying(false); },
                  }} />
                </Suspense>
                {selectedNode && chapterIndex !== 1 && <div className="node-inspector" role="region" aria-label={`${selectedNode.name} details`}><button className="icon-button" onClick={() => setSelected(null)} aria-label="Close component details"><Icon name="close" size={14} /></button><span className="control-label">COMPONENT INSPECTOR</span><strong style={{ color: selectedNode.color }}>{selectedNode.name}</strong><p>{selectedNode.detail}</p><SourceLink id={selectedNode.source} /></div>}
                </div>
                {chapterIndex === 1
                  ? <EndpointMapControls {...walkthrough} model={endpointMap} />
                  : <ChapterMapControls chapterIndex={chapterIndex} input={chapterMapInput} model={chapterMap} step={chapterMap.step} onStepChange={(step) => { setChapterMapStep(step); setPlaying(false); }} />}
              </div>
              <div className="stage-footer"><div className="map-legend"><span><i style={{ background: '#edc58e' }} />Credential</span><span><i style={{ background: '#86ddd3' }} />Context</span><span><i style={{ background: '#d3b1fa' }} />Event / telemetry</span><span><i style={{ background: '#f0a282' }} />Request stopped</span></div>
                <button className="flow-button" onClick={() => setPlaying(!playing)} disabled={flat || reduced || chapterMap.blocked || !chapterMap.route.length} aria-pressed={playing && !reduced && !flat} title={reduced ? 'Flow motion is disabled by your reduced-motion preference' : 'Animate the illustrative highlighted route'}><Icon name={playing && !reduced ? 'pause' : 'play'} size={13} />{reduced ? 'Reduced motion' : playing ? 'Pause flow' : 'Trace flow'}</button>
              </div>
            </section>
            <section className="interaction-panel" aria-label="Chapter exploration">
              <div className="interaction-heading"><Icon name="layers" size={15} /><span>{chapterIndex === 7 ? 'THE SETUP CHECKLIST' : 'EXPLORE THE BOUNDARY'}</span><small>ILLUSTRATIVE · NO LIVE CALLS</small></div>
              {interaction}
            </section>
          </div>
          <aside className="field-notes" aria-label="Chapter field notes">
            <div className="notes-heading"><span>FIELD NOTES</span><span>{chapterNumber} / 09</span></div>
            {chapter.points.map((point, index) => <article key={point.title}><span className="note-number">{String(index + 1).padStart(2, '0')}</span><h2>{point.title.replace(/^\d+ \/ /, '')}</h2><p>{point.body}</p></article>)}
            <button className="evidence-badge" onClick={() => setSourceOpen(true)}><Icon name="book" size={14} /><span>{chapter.evidence}</span><Icon name="external" size={12} /></button>
            <details className="chapter-caveat"><summary>Keep this nuance</summary><p>{chapter.note}</p></details>
          </aside>
        </div>
        {chapterIndex === 1 && <AccessComparison scheme={scheme} onSchemeChange={(value) => updateEndpoint({ scheme: value })} walkthrough={walkthrough} />}
        <div className="takeaway"><span>THE TAKEAWAY</span><p>{chapter.takeaway}</p><span className="takeaway-mark" aria-hidden="true">↗</span></div>
        <footer className="chapter-footer">
          <div className="presentation-meta"><span className="status-dot" />MICROSOFT ENTERPRISE ARCHITECT HOSTED<small>Independent technical field guide · No live cloud access</small></div>
          <div className="chapter-navigation"><button className="previous-button" disabled={chapterIndex === 0} onClick={() => navigate(chapterIndex - 1)} aria-label="Previous chapter"><Icon name="back" /></button><span>{chapterNumber}<span> / 09</span></span><button className="next-button" onClick={() => navigate(chapterIndex === chapters.length - 1 ? 0 : chapterIndex + 1)}>{chapterIndex === chapters.length - 1 ? 'Back to the map' : 'Next chapter'}<Icon name="arrow" size={17} /></button></div>
        </footer>
        <p className="keyboard-hint">Use ← → to change chapters when not interacting with a control. Select any component to inspect it.{explore && !flat ? ' Drag to orbit. Scroll to zoom. Reset restores the view.' : ''}</p>
      </main>
    </div>
    {sourceOpen && <SourceDrawer chapterIndex={chapterIndex} onClose={() => setSourceOpen(false)} />}
    {tourActive && <TourOverlay
      cue={fullTourCues[tourIndex]}
      index={tourIndex}
      count={fullTourCues.length}
      running={tourRunning}
      audio={tourAudio}
      speechSupported={'speechSynthesis' in window}
      onToggleRun={() => setTourRunning((value) => !value)}
      onToggleAudio={() => setTourAudio((value) => !value)}
      onPrevious={() => setTourIndex((index) => Math.max(0, index - 1))}
      onNext={() => setTourIndex((index) => Math.min(fullTourCues.length - 1, index + 1))}
      onClose={stopFullTour}
    />}
  </div>;
}
