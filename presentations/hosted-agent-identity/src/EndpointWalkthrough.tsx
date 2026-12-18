import { useRef } from 'react';
import { endpointStageNotes, sources } from './content';
import { endpointExperiment, endpointRepair, endpointStepLimit, getEndpointSteps, requestedEndpointScope } from './scenarios';
import type { EndpointExperiment, EndpointInput, EndpointStep, Scheme } from './scenarios';

export interface EndpointWalkthroughProps {
  input: EndpointInput;
  step: number;
  onStepChange: (step: number) => void;
  onChange: (changes: Partial<EndpointInput>, step?: number) => void;
}

function stepLabel(step: EndpointStep) {
  return step.status === 'blocked' ? 'Blocked' : step.status === 'pending' ? 'Not reached' : step.id === 'client' ? 'Setup assumed' : step.status === 'caveat' ? 'Separate boundary' : 'Aligned';
}

function StepCard({ input, step }: { input: EndpointInput; step: number }) {
  const check = getEndpointSteps(input)[step];
  const notes = endpointStageNotes[check.id];
  let explanation = notes[input.scheme];
  if (input.appOnly && check.id === 'client') explanation = {
    why: 'Prepare the calling workload’s service principal and register its certificate or federated credential. This is not the hosted runtime identity or the blueprint ID.',
    settings: 'No delegated consent is used. AzureRbac still needs the workload’s interaction role; AgentBlueprint needs a matching nonempty client allowlist.',
  };
  if (input.appOnly && check.id === 'token') explanation = {
    why: 'Authenticate with the workload credential and request the resource’s /.default scope. This app-only token contains no signed-in user assertion.',
    settings: 'Use the configured certificate or federated credential. A delegated consent checkbox does not authorize or block this app-only flow.',
  };
  return <article className={`endpoint-step-card ${check.status}`} aria-label={`${input.scheme} step explanation`}>
    <div className="endpoint-step-card-top"><strong>{input.scheme}</strong><span>{stepLabel(check)}</span></div>
    <span className="control-label">{notes.actor}</span>
    {check.status === 'pending' ? <p>This request has not reached this check. Repair the earlier blocked prerequisite before continuing; this column is not claiming admission.</p> : <>
      <p>{explanation.why}</p>
      {check.failure && <div className="endpoint-failure"><strong>{check.failure.title}</strong><p>{check.failure.body}</p></div>}
      <p><strong>Setting to inspect:</strong> {explanation.settings}</p>
    </>}
    {check.id === 'token' && <div className="endpoint-artifact"><span className="control-label">ILLUSTRATIVE TOKEN REQUEST / NO TOKEN DISPLAYED</span><code>scope = "{requestedEndpointScope(input)}"</code>{!input.audienceMatches && <small>Fault injected: this targets the other resource. Token acquisition alone cannot make it valid for this gate.</small>}</div>}
    {check.id === 'audience' && <div className="endpoint-artifact"><span className="control-label">AUDIENCE CHECK / NOT A DECODED JWT</span><code>{input.audienceMatches ? 'token resource == selected gate resource' : 'token resource != selected gate resource'}</code><small>Scope and aud are different concepts. No real token is acquired or decoded.</small></div>}
    {check.id === 'downstream' && check.status !== 'pending' && <div className="endpoint-artifact"><span className="control-label">SANDBOX RECEIVES CONTEXT, NOT CALLER AUTHORIZATION</span><code>{input.appOnly ? 'No signed-in user context' : 'x-agent-user-id + x-agent-foundry-call-id'}</code><small>{input.appOnly ? 'This sample’s Work IQ turn can still be rejected. Endpoint-only success does not manufacture a user.' : 'The agent obtains its own resource tokens. Work IQ consent/source access and A365 export remain separate.'}</small></div>}
    <a className="source-link" href={sources[notes.source].url} target="_blank" rel="noreferrer">{sources[notes.source].title} ↗</a>
  </article>;
}

export default function EndpointWalkthrough({ input, step, onStepChange, onChange, paired = false }: EndpointWalkthroughProps & { paired?: boolean }) {
  const nextButton = useRef<HTMLButtonElement>(null);
  const checks = getEndpointSteps(input);
  const current = checks[step];
  const limit = endpointStepLimit(input);
  const scenarios: { label: string; experiment: EndpointExperiment }[] = [
    { label: 'Missing consent', experiment: 'consent' },
    { label: 'Wrong audience', experiment: 'audience' },
    { label: input.scheme === 'AzureRbac' ? 'Missing role' : 'Rejected client', experiment: 'authorization' },
    { label: 'App-only caller', experiment: 'app-only' },
  ];
  const repair = endpointRepair(input);
  const applyExperiment = (experiment: EndpointExperiment) => {
    const next = endpointExperiment(input, experiment);
    onChange(next.input, next.step);
  };
  const routeSchemes: Scheme[] = paired ? ['AzureRbac', 'AgentBlueprint'] : [input.scheme];

  return <section className={`endpoint-walkthrough ${paired ? 'paired' : ''}`} aria-label={paired ? 'Side-by-side walkthrough' : 'Guided endpoint walkthrough'}>
    <div className="endpoint-walkthrough-heading"><span className="eyebrow">{paired ? 'Compare this exact check' : 'Follow one request'}</span><strong>Step {step + 1} of {checks.length}</strong></div>
    <p className="endpoint-walkthrough-caption">{paired ? 'Both columns apply the same switches to their own resource request, not one token accepted twice. These controls stay synchronized with the simulator above.' : 'Advance one check at a time, or inspect a reachable step. A blocked prerequisite stops later checks. The system map follows the selected step. Each trace tests one gate in isolation; another configured scheme may independently accept its own valid token.'}</p>
    <ol className="endpoint-step-rail" aria-label="Request checks">{checks.map((check, index) => <li key={check.id}><button onClick={() => onStepChange(index)} aria-current={index === step ? 'step' : undefined} disabled={index > limit} aria-label={`Step ${index + 1}: ${check.title}`}><span>{String(index + 1).padStart(2, '0')}</span>{check.title}<small>{index > limit ? 'Not reached' : index === step ? 'Current step' : 'Inspect'}</small></button></li>)}</ol>
    <h3 className="endpoint-current-title" aria-live={paired ? 'off' : 'polite'}>{current.title}</h3>
    <div className={paired ? 'access-pair' : ''}>{routeSchemes.map((scheme) => <StepCard key={scheme} input={{ ...input, scheme }} step={step} />)}</div>
    <div className="endpoint-step-actions">
      <button onClick={() => onStepChange(step - 1)} disabled={step === 0}>Previous step</button>
      {current.status === 'blocked' && repair && <button className="endpoint-repair" onClick={() => {
        onChange(repair);
        requestAnimationFrame(() => nextButton.current?.focus());
      }}>Apply simulated fix</button>}
      <button ref={nextButton} onClick={() => onStepChange(step + 1)} disabled={step === checks.length - 1 || current.status === 'blocked'}>Next step</button>
      <button onClick={() => applyExperiment('reset')}>Reset walkthrough</button>
    </div>
    {current.status === 'blocked' && <p className="endpoint-stop-note">Stopped here. Apply the simulated fix or restore the prerequisite switch before advancing. No cloud setting is changed.</p>}
    <details className="endpoint-experiments"><summary>Try a failure or app-only request</summary><p>Each preset starts from aligned switches, injects one change, and opens its explanation.</p><div>{scenarios.map((scenario) => <button key={scenario.label} onClick={() => applyExperiment(scenario.experiment)}>{scenario.label}</button>)}</div></details>
  </section>;
}
