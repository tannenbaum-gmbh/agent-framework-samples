import type { ChapterMapInput } from './chapterMap';
import { chapterMapStages } from './chapterMap';
import type { EndpointMapModel } from './endpointMap';

interface Props {
  chapterIndex: number;
  input: ChapterMapInput;
  model: EndpointMapModel;
  step: number;
  onStepChange: (step: number) => void;
}

export default function ChapterMapControls({ chapterIndex, input, model, step, onStepChange }: Props) {
  const stages = chapterMapStages(chapterIndex, input);
  return <section className="endpoint-map-console chapter-map-console" aria-label="Chapter system map simulator">
    <ol className="endpoint-map-steps" aria-label="Chapter map steps">{stages.map((title, index) => <li key={title}><button aria-label={`Chapter map step ${index + 1}: ${title}`} aria-current={index === step ? 'step' : undefined} onClick={() => onStepChange(index)}><span>{index + 1}</span>{title}</button></li>)}</ol>
    <div className={`endpoint-map-status ${model.blocked ? 'is-blocked' : ''}`} role="status" aria-label="Chapter map status"><strong>{model.blocked ? 'STOPPED / ' : `${step + 1} / `}{model.title}</strong><p>{model.message}</p></div>
    <div className="endpoint-map-console-bottom">
      <div className="endpoint-map-artifact"><span className="control-label">CURRENT MAP ARTIFACT</span><code>{model.packet.label} · {model.packet.detail}</code></div>
      <div className="endpoint-step-actions"><button onClick={() => onStepChange(step - 1)} disabled={step === 0} aria-label="Previous chapter map step">Back</button><button onClick={() => onStepChange(step + 1)} disabled={step >= stages.length - 1} aria-label="Next chapter map step">Next step</button></div>
    </div>
    <p className="endpoint-map-disclaimer">Select a service or advance the numbered path. This map explains one boundary at a time; use the controls below to change the scenario.</p>
  </section>;
}
