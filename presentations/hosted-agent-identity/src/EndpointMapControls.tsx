import { useId, useRef } from 'react';
import { endpointExperiment, endpointRepair, endpointStages, endpointStepLimit, requestedEndpointScope } from './scenarios';
import type { EndpointExperiment } from './scenarios';
import type { EndpointMapModel } from './endpointMap';
import type { EndpointWalkthroughProps } from './EndpointWalkthrough';

const experiments: { value: EndpointExperiment; label: string }[] = [
  { value: 'reset', label: 'Reset / aligned delegated request' },
  { value: 'consent', label: 'Entra refuses consent' },
  { value: 'audience', label: 'Token targets the other resource' },
  { value: 'authorization', label: 'Role missing / client rejected' },
  { value: 'app-only', label: 'App-only / no signed-in user' },
];

export default function EndpointMapControls({ input, step, onStepChange, onChange, model }: EndpointWalkthroughProps & { model: EndpointMapModel }) {
  const selectId = useId();
  const nextButton = useRef<HTMLButtonElement>(null);
  const repair = endpointRepair(input);
  return <section className="endpoint-map-console" aria-label="System map simulator">
    <div className="endpoint-map-controls-top">
      <div className="segmented" role="group" aria-label="System map gate">{(['AzureRbac', 'AgentBlueprint'] as const).map((scheme) => <button key={scheme} aria-label={`Map ${scheme}`} aria-pressed={scheme === input.scheme} onClick={() => onChange({ scheme })}>{scheme}{scheme === 'AgentBlueprint' ? ' / preview' : ''}</button>)}</div>
      <label className="endpoint-map-experiment" htmlFor={selectId}>Inject an experiment<select id={selectId} value="" onChange={(event) => {
        const selected = experiments.find((item) => item.value === event.currentTarget.value);
        if (selected) {
          const next = endpointExperiment(input, selected.value);
          onChange(next.input, next.step);
        }
      }}><option value="" disabled>Choose a map experiment…</option>{experiments.map((experiment) => <option key={experiment.value} value={experiment.value}>{experiment.label}</option>)}</select></label>
    </div>
    <ol className="endpoint-map-steps" aria-label="System map request steps">{endpointStages.map((stage, index) => <li key={stage.id}><button aria-label={`Map step ${index + 1}: ${stage.title}`} aria-current={index === step ? 'step' : undefined} disabled={index > endpointStepLimit(input)} onClick={() => onStepChange(index)}><span>{index + 1}</span>{stage.title}</button></li>)}</ol>
    <div className={`endpoint-map-status ${model.blocked ? 'is-blocked' : ''}`} role="status" aria-label="Map request status"><strong>{model.blocked ? 'STOPPED / ' : `${step + 1} / `}{model.title}</strong><p>{model.message}</p></div>
    <div className="endpoint-map-console-bottom">
      <div className="endpoint-map-artifact"><span className="control-label">{step === 4 ? 'CROSSES INTO THE SANDBOX' : 'ILLUSTRATIVE REQUESTED SCOPE'}</span><code>{step === 4 ? input.appOnly ? 'Call context · no signed-in user · no caller bearer' : 'x-agent-user-id + x-agent-foundry-call-id · no caller bearer' : requestedEndpointScope(input)}</code></div>
      <div className="endpoint-step-actions"><button onClick={() => onStepChange(step - 1)} disabled={step === 0} aria-label="Previous map step">Back</button>
        {model.blocked && repair && <button className="endpoint-repair" onClick={() => { onChange(repair); requestAnimationFrame(() => nextButton.current?.focus()); }}>Repair on map</button>}
        <button ref={nextButton} onClick={() => onStepChange(step + 1)} disabled={model.blocked || step === endpointStages.length - 1} aria-label="Next map step">Next step</button>
      </div>
    </div>
    <p className="endpoint-map-disclaimer">Illustrative, no live requests. Each trace tests one gate; another configured scheme can independently accept its own valid token. Client setup and unmodeled token checks are assumed aligned.</p>
  </section>;
}
