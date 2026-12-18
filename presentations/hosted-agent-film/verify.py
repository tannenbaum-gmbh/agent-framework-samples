"""Verify the completed film, timeline, captions, audio, and animated frames."""

import json
import re
import subprocess

import numpy as np
from PIL import ImageChops

from audio import OUTPUT, TARGET_SECONDS, stamp
from render import FPS, HEIGHT, WIDTH, font, render_frame, wrapped
from story import SCENES


def verify():
    movie = OUTPUT / "boundaries-hosted-agent.mp4"
    timeline = json.loads((OUTPUT / "timeline.json").read_text())
    if len(timeline) != len(SCENES):
        raise ValueError("The film timeline is missing screenplay scenes.")
    cursor = 0.0
    for index, (entry, scene) in enumerate(zip(timeline, SCENES, strict=True)):
        if abs(entry["start"] - cursor) > 0.01 or entry["end"] <= entry["start"]:
            raise ValueError(f"Discontinuous timeline at scene {index + 1}")
        if [sentence["text"] for sentence in entry["sentences"]] != list(scene.narration):
            raise ValueError(f"Caption/script mismatch at scene {index + 1}")
        for sentence in entry["sentences"]:
            if not entry["start"] <= sentence["start"] < sentence["end"] <= entry["end"]:
                raise ValueError(f"Out-of-sync caption at scene {index + 1}")
            if len(wrapped(sentence["text"], font(20), 1120)) > 3:
                raise ValueError(f"Caption cannot fit the frame at scene {index + 1}")
        cursor = entry["end"]
        if scene.visual in {"opening", "overview", "gates", "issuance", "failure", "boundary", "token_service", "resource_tokens", "tools", "telemetry", "diagnosis"}:
            first = render_frame(index, 3.1, timeline).crop((520, 150, 1220, 530))
            second = render_frame(index, 4.3, timeline).crop((520, 150, 1220, 530))
            difference = np.asarray(ImageChops.difference(first, second))
            if np.count_nonzero(difference) < 100:
                raise ValueError(f"Expected original animation is static in scene {index + 1}")
    if abs(cursor - TARGET_SECONDS) > 0.1 or not 360 <= cursor <= 480:
        raise ValueError("The film is outside the requested six-to-eight-minute range.")
    captions = []
    for entry in timeline:
        for sentence in entry["sentences"]:
            captions.append(f"{len(captions) + 1}\n{stamp(sentence['start'])} --> {stamp(sentence['end'])}\n{sentence['text']}\n")
    if (OUTPUT / "captions.srt").read_text() != "\n".join(captions):
        raise ValueError("The delivered SRT captions do not match the narration timeline.")
    probe = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-count_frames",
        "-show_entries", "format=duration,size:stream=codec_type,codec_name,width,height,nb_read_frames,sample_rate,channels",
        "-of", "json", str(movie),
    ], text=True))
    video = next(stream for stream in probe["streams"] if stream["codec_type"] == "video")
    audio = next(stream for stream in probe["streams"] if stream["codec_type"] == "audio")
    if video["codec_name"] != "h264" or (video["width"], video["height"]) != (WIDTH, HEIGHT):
        raise ValueError("Unexpected video encoding or resolution.")
    if int(video["nb_read_frames"]) != round(TARGET_SECONDS * FPS):
        raise ValueError("Video frames are missing.")
    if audio["codec_name"] != "aac" or audio["channels"] != 2:
        raise ValueError("Missing portable stereo audio.")
    if any(stream["codec_type"] == "subtitle" for stream in probe["streams"]):
        raise ValueError("Embedded subtitles can duplicate the burned-in captions.")
    if abs(float(probe["format"]["duration"]) - TARGET_SECONDS) > 0.2:
        raise ValueError("The encoded duration does not match the narration timeline.")
    decoded = subprocess.run([
        "ffmpeg", "-v", "error", "-i", str(movie), "-map", "0:v:0", "-map", "0:a:0", "-f", "null", "-",
    ], capture_output=True, text=True, check=True)
    if decoded.stderr.strip():
        raise ValueError(f"Decode errors: {decoded.stderr}")
    volume = subprocess.run([
        "ffmpeg", "-hide_banner", "-i", str(movie), "-vn", "-af", "volumedetect", "-f", "null", "-",
    ], capture_output=True, text=True, check=True).stderr
    peak_match = re.search(r"max_volume: ([-\d.]+) dB", volume)
    mean_match = re.search(r"mean_volume: ([-\d.]+) dB", volume)
    if not peak_match or not mean_match or float(peak_match.group(1)) > -0.5 or float(mean_match.group(1)) < -30:
        raise ValueError("The actual soundtrack is clipped or unexpectedly quiet.")
    report = {
        "duration_seconds": float(probe["format"]["duration"]),
        "frames": int(video["nb_read_frames"]),
        "resolution": f"{WIDTH}x{HEIGHT}",
        "scene_count": len(timeline),
        "caption_count": sum(len(entry["sentences"]) for entry in timeline),
        "size_bytes": int(probe["format"]["size"]),
        "audio_peak_db": float(peak_match.group(1)),
        "audio_mean_db": float(mean_match.group(1)),
        "decode": "passed",
        "animation_checks": "passed",
        "caption_alignment": "passed",
        "source": "Directly rendered original illustrations; no screen recording",
    }
    (OUTPUT / "verification.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    verify()
