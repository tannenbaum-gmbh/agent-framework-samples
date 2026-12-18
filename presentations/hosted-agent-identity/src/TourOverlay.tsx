import type { TourCue } from './tour';

interface Props {
  cue: TourCue;
  index: number;
  count: number;
  running: boolean;
  audio: boolean;
  speechSupported: boolean;
  onToggleRun: () => void;
  onToggleAudio: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onClose: () => void;
}

export default function TourOverlay({ cue, index, count, running, audio, speechSupported, onToggleRun, onToggleAudio, onPrevious, onNext, onClose }: Props) {
  const progress = Math.round(((index + 1) / count) * 100);
  return <section className="tour-overlay" aria-label="Full narrated presentation run">
    <div className="tour-progress" aria-hidden="true"><span style={{ width: `${progress}%` }} /></div>
    <div className="tour-kicker"><span className="status-dot" />FULL PATH RUN / {index + 1} OF {count}<button onClick={onClose} aria-label="Close narrated run">×</button></div>
    <div className="tour-current"><strong>{cue.title}</strong><span>{cue.path}</span></div>
    <p className="tour-caption" aria-live="polite">{cue.narration}</p>
    <div className="tour-controls">
      <button onClick={onPrevious} disabled={index === 0} aria-label="Previous tour step">Previous</button>
      <button className="tour-primary" onClick={onToggleRun}>{running ? 'Pause run' : 'Resume run'}</button>
      <button onClick={onNext} disabled={index === count - 1} aria-label="Next tour step">Next</button>
      <button className={audio ? 'active' : ''} onClick={onToggleAudio} disabled={!speechSupported} aria-pressed={audio} aria-label={audio ? 'Mute narration' : 'Enable narration'}>{speechSupported ? audio ? 'Audio on' : 'Audio off' : 'Audio unavailable'}</button>
    </div>
  </section>;
}
