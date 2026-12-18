# Boundaries: Inside a Hosted Agent

A standalone **7 minute 30 second** animated technical explainer. This is not a
screen capture of the presentation: Python draws original isometric illustrations,
kinetic typography, moving credentials, permission barriers, and failure scenes
directly into video frames. No browser, presentation DOM, or recorded screen is
used by the renderer.

The film follows one request through caller authorization, the sandbox context
handoff, runtime token acquisition, three tool-execution architectures, delegation,
and Agent 365 observability. Its 30-scene screenplay includes denial examples and
dependency-ordered setup. It retains the explicit Foundry OtelWrite requirement,
preview labels, and the distinction between exported spans and accepted ingestion.

## Deliverables

The [finished movie](output/boundaries-hosted-agent.mp4), captions, transcript,
source credits, and poster are checked in under `output/`. Other generated assets
remain ignored:

- `boundaries-hosted-agent.mp4`: 1280x720, 24 fps, H.264, stereo AAC, fast-start.
- `captions.srt`: sentence-aligned captions, also burned into the video.
  The MP4 has no additional subtitle track, avoiding duplicate captions in players.
- `transcript.txt`: complete screenplay with scene times and source references.
- `poster.png`, `storyboard.jpg`, and `stills/`: original artwork.
- `soundtrack.wav`: local synthetic narration with an original, quiet harmonic bed.
- `timeline.json` and `audio-report.json`: reproducible timing and voice provenance.

## Rebuild

Requires Python 3.12+, `ffmpeg` with `libx264` and AAC, and DejaVu Sans fonts
at `/usr/share/fonts/truetype/dejavu`. Install missing system tools with your
operating system's package manager. In this directory:

```bash
python -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
mkdir -p .cache
curl --fail --location \
  https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/ljspeech/high/en_US-ljspeech-high.onnx \
  -o .cache/en_US-ljspeech-high.onnx
curl --fail --location \
  https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/ljspeech/high/en_US-ljspeech-high.onnx.json \
  -o .cache/en_US-ljspeech-high.onnx.json
.venv/bin/python audio.py
.venv/bin/python render.py --stills
.venv/bin/python render.py --preview
.venv/bin/python render.py
.venv/bin/python verify.py
```

`audio.py` verifies the model SHA-256 before loading it:
`5d4f08ba6a2a48c44592eed3ce56bf85e9de3dd4e20df90541ae68a8310c029a`.
Speech synthesis uses two CPU threads; video encoding uses three. Sentences
are cached by script text, model hash, and synthesis settings. Editing
`story.py` and rebuilding updates the audio, captions, and synchronized scenes.
The voice tempo is adjusted with pitch-preserving `atempo` to reach 7:30; an
excessive tempo change fails explicitly rather than producing a rushed film.

The runtime renderer has no network calls. After downloading dependencies and
the public model, production runs entirely locally. No repository code, tenant
data, or narration text is sent to an external speech service.

## Voice and artwork

The narrator is **synthetic**, using Piper's `en_US-ljspeech-high` model, trained
on the [public-domain LJ Speech dataset](https://keithito.com/LJ-Speech-Dataset/).
The [model card](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/ljspeech/high/MODEL_CARD)
identifies that dataset and license. No named-person voice cloning was requested
or performed. Piper itself is GPL-3.0-or-later; its installed software, model,
and dependencies are build tools, not bundled into the film or application.

All narration text, drawn artwork, and synthesized background tones were created
for this film. There is no stock footage, sampled music, or third-party media.
DejaVu fonts retain their own license; no font files are redistributed here.

## Evidence and limits

The technical content follows the presentation's Microsoft Learn research of
18 December 2026 and repository revision
`45984170f1432d6d8edb6432da1c9a8a69fc4508`. Short source labels appear in each
scene; complete links are in `render.py` under `SOURCES` and in the presentation's
source drawer.

Key references:

- [Endpoint authorization configuration](https://learn.microsoft.com/azure/foundry/agents/how-to/configure-agent-endpoint-authorization)
- [Hosted runtime contract](https://learn.microsoft.com/azure/foundry/agents/concepts/hosted-agent-contract)
- [Hosted token service](https://learn.microsoft.com/azure/foundry/agents/concepts/hosted-agent-token-service)
- [Toolbox authentication](https://learn.microsoft.com/azure/foundry/agents/how-to/tools/tool-authentication)
- [User delegation](https://learn.microsoft.com/azure/foundry/agents/how-to/configure-user-delegation)
- [Foundry Agent 365 permission setup](https://learn.microsoft.com/azure/foundry/agents/how-to/grant-agent-365-permissions)
- [Observability troubleshooting](https://learn.microsoft.com/microsoft-agent-365/developer/direct-open-telemetry-troubleshooting)
- [Observability attributes](https://learn.microsoft.com/microsoft-agent-365/developer/observability-attribute-reference)

This is an independent educational model, not an official Microsoft film or a
live tenant verification. The permission rejection is user-reported, not
reproduced. General registered-instance grant exceptions are not assumed to
apply to this Foundry deployment. Preview behavior can change. Diagrams simplify
the execution topology and do not claim downstream user credentials are
automatically injected into the general sandbox.
