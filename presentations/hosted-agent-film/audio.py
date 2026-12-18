"""Local narration, sentence-aligned captions, and an original subtle sound bed."""

import hashlib
import json
import math
import subprocess
import wave
from pathlib import Path

import numpy as np
import onnxruntime as ort
from piper_tts import PiperVoice, SynthesisConfig
from piper_tts.config import PiperConfig

from story import SCENES

ROOT = Path(__file__).resolve().parent
CACHE = ROOT / ".cache"
OUTPUT = ROOT / "output"
MODEL = CACHE / "en_US-ljspeech-high.onnx"
MODEL_SHA256 = "5d4f08ba6a2a48c44592eed3ce56bf85e9de3dd4e20df90541ae68a8310c029a"
SAMPLE_RATE = 22050
TARGET_SECONDS = 450.0


def spoken(text: str) -> str:
    for original, replacement in {
        "MCP": "M C P", "ARM": "Azure Resource Manager", "API": "A P I",
        "HTTP": "H T T P", "Work IQ": "Work eye cue", "OAuth": "O Auth",
        "Agent 365": "Agent three sixty five", "OtelWrite": "O tell write",
    }.items():
        text = text.replace(original, replacement)
    return text


def write_wave(path: Path, samples: np.ndarray) -> None:
    with wave.open(str(path), "wb") as target:
        target.setnchannels(1 if samples.ndim == 1 else samples.shape[1])
        target.setsampwidth(2)
        target.setframerate(SAMPLE_RATE)
        target.writeframes((np.clip(samples, -0.98, 0.98) * 32767).astype("<i2").tobytes())


def read_wave(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as source:
        if source.getnchannels() != 1 or source.getframerate() != SAMPLE_RATE:
            raise ValueError(f"Unexpected narration audio format: {path}")
        return np.frombuffer(source.readframes(source.getnframes()), dtype="<i2").astype(np.float32) / 32768


def stamp(seconds: float, separator: str = ",") -> str:
    milliseconds = round(seconds * 1000)
    hours, milliseconds = divmod(milliseconds, 3600000)
    minutes, milliseconds = divmod(milliseconds, 60000)
    seconds, milliseconds = divmod(milliseconds, 1000)
    return f"{hours:02}:{minutes:02}:{seconds:02}{separator}{milliseconds:03}"


def prepare_audio() -> list[dict]:
    OUTPUT.mkdir(exist_ok=True)
    CACHE.mkdir(exist_ok=True)
    if not MODEL.exists() or hashlib.sha256(MODEL.read_bytes()).hexdigest() != MODEL_SHA256:
        raise ValueError("Missing or unexpected voice model. Download the pinned voice described in README.md.")
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    voice = PiperVoice(
        session=ort.InferenceSession(str(MODEL), sess_options=options, providers=["CPUExecutionProvider"]),
        config=PiperConfig.from_dict(json.loads(Path(f"{MODEL}.json").read_text())),
    )
    chunks = []
    timeline = []
    cursor = 0.0
    for index, scene in enumerate(SCENES):
        entry = {"scene": index, "start": cursor, "sentences": []}
        chunks.append(np.zeros(round(SAMPLE_RATE * 0.7), dtype=np.float32))
        cursor += 0.7
        for text in scene.narration:
            key = hashlib.sha256((MODEL_SHA256 + spoken(text) + "length=0.98").encode()).hexdigest()[:20]
            audio_path = CACHE / f"sentence-{key}.wav"
            if not audio_path.exists():
                with wave.open(str(audio_path), "wb") as target:
                    voice.synthesize_wav(spoken(text), target, syn_config=SynthesisConfig(length_scale=0.98))
            samples = read_wave(audio_path)
            duration = len(samples) / SAMPLE_RATE
            chunks.append(samples)
            entry["sentences"].append({"start": cursor, "end": cursor + duration, "text": text})
            cursor += duration
            chunks.append(np.zeros(round(SAMPLE_RATE * 0.22), dtype=np.float32))
            cursor += 0.22
        chunks.append(np.zeros(round(SAMPLE_RATE * 0.9), dtype=np.float32))
        cursor += 0.9
        entry["end"] = cursor
        timeline.append(entry)
        print(f"Narration {index + 1:02}/{len(SCENES)}: {scene.title.replace(chr(10), ' ')}", flush=True)

    raw = np.concatenate(chunks)
    raw_seconds = len(raw) / SAMPLE_RATE
    speed = raw_seconds / TARGET_SECONDS
    if not 0.75 <= speed <= 1.35:
        raise ValueError(f"Narration needs an excessive tempo change ({speed:.2f}); revise the screenplay.")
    write_wave(CACHE / "narration-raw.wav", raw)
    subprocess.run([
        "ffmpeg", "-y", "-v", "error", "-i", str(CACHE / "narration-raw.wav"),
        "-af", f"atempo={speed:.8f},apad", "-t", str(TARGET_SECONDS),
        "-ar", str(SAMPLE_RATE), str(CACHE / "narration-paced.wav"),
    ], check=True)
    for entry in timeline:
        entry["start"] /= speed
        entry["end"] /= speed
        for sentence in entry["sentences"]:
            sentence["start"] /= speed
            sentence["end"] /= speed
    timeline[-1]["end"] = TARGET_SECONDS
    narration = read_wave(CACHE / "narration-paced.wav")
    total = round(TARGET_SECONDS * SAMPLE_RATE)
    narration = np.pad(narration[:total], (0, max(0, total - len(narration))))

    # Original, quiet harmonic textures; no sampled or third-party music.
    t = np.arange(total, dtype=np.float32) / SAMPLE_RATE
    bed = np.zeros(total, dtype=np.float32)
    for frequency, phase in [(110, 0), (164.81, 0.7), (220, 1.8), (277.18, 2.4)]:
        bed += (0.0014 * np.sin(2 * math.pi * frequency * t + phase) * (0.7 + 0.3 * np.sin(t * 0.11))).astype(np.float32)
    for entry in timeline:
        begin = round(entry["start"] * SAMPLE_RATE)
        length = min(round(SAMPLE_RATE * 0.7), total - begin)
        local = np.arange(length) / SAMPLE_RATE
        pulse = np.sin(2 * math.pi * 659.25 * local) * np.exp(-local * 9) * 0.009
        bed[begin:begin + length] += pulse.astype(np.float32)
    fade = np.minimum(np.minimum(t / 2, (TARGET_SECONDS - t) / 3), 1).clip(0, 1)
    mix = np.stack([narration * 0.85 + bed * fade, narration * 0.85 + bed * fade * 0.9], axis=1)
    write_wave(OUTPUT / "soundtrack.wav", mix)
    (OUTPUT / "timeline.json").write_text(json.dumps(timeline, indent=2) + "\n")
    captions = []
    transcript = ["BOUNDARIES: INSIDE A HOSTED AGENT", "Original screenplay and locally synthesized narration", ""]
    for entry in timeline:
        scene = SCENES[entry["scene"]]
        transcript.extend([f"{stamp(entry['start'], '.')} | {scene.title.replace(chr(10), ' ')}", *scene.narration, f"Source: {scene.source}", ""])
        for sentence in entry["sentences"]:
            captions.append(f"{len(captions) + 1}\n{stamp(sentence['start'])} --> {stamp(sentence['end'])}\n{sentence['text']}\n")
    (OUTPUT / "captions.srt").write_text("\n".join(captions))
    (OUTPUT / "transcript.txt").write_text("\n".join(transcript).rstrip() + "\n")
    (OUTPUT / "audio-report.json").write_text(json.dumps({
        "raw_seconds": raw_seconds, "final_seconds": TARGET_SECONDS,
        "tempo_factor": speed, "voice": "en_US-ljspeech-high", "model_sha256": MODEL_SHA256,
        "samples": total, "rms_db": float(20 * np.log10(np.sqrt(np.mean(mix ** 2)))),
        "peak": float(np.max(np.abs(mix))),
    }, indent=2) + "\n")
    print(f"Audio ready: {TARGET_SECONDS / 60:.2f} minutes, tempo factor {speed:.3f}.", flush=True)
    return timeline


if __name__ == "__main__":
    prepare_audio()
