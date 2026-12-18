"""Render original isometric motion graphics directly to video frames."""

import argparse
import bisect
import json
import math
import subprocess
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from audio import OUTPUT, ROOT, TARGET_SECONDS
from story import SCENES, Scene

WIDTH, HEIGHT, FPS = 1280, 720, 24
INK = "#09121e"
WHITE = "#f0f3f5"
MUTED = "#91a4b7"
MINT = "#65e2c3"
AMBER = "#ffcf77"
PURPLE = "#b49aff"
RED = "#ff827d"
BLUE = "#8ebeff"
FONT_ROOT = Path("/usr/share/fonts/truetype/dejavu")
SOURCES = {
    "endpoint": "https://learn.microsoft.com/azure/foundry/agents/how-to/configure-agent-endpoint-authorization",
    "contract": "https://learn.microsoft.com/azure/foundry/agents/concepts/hosted-agent-contract",
    "tokens": "https://learn.microsoft.com/azure/foundry/agents/concepts/hosted-agent-token-service",
    "tools": "https://learn.microsoft.com/azure/foundry/agents/how-to/tools/tool-authentication",
    "delegation": "https://learn.microsoft.com/azure/foundry/agents/how-to/configure-user-delegation",
    "grant": "https://learn.microsoft.com/azure/foundry/agents/how-to/grant-agent-365-permissions",
    "telemetry": "https://learn.microsoft.com/microsoft-agent-365/developer/direct-open-telemetry-troubleshooting",
    "attributes": "https://learn.microsoft.com/microsoft-agent-365/developer/observability-attribute-reference",
    "repository": "https://github.com/tannenbaum-gmbh/agent-framework-samples/tree/45984170f1432d6d8edb6432da1c9a8a69fc4508",
}


@lru_cache(maxsize=32)
def font(size: int, bold: bool = False, mono: bool = False):
    family = "DejaVuSansMono" if mono else "DejaVuSans"
    return ImageFont.truetype(str(FONT_ROOT / f"{family}{'-Bold' if bold else ''}.ttf"), size)


def wrapped(text: str, face, width: int) -> list[str]:
    lines = []
    for paragraph in text.split("\n"):
        line = ""
        for word in paragraph.split():
            candidate = f"{line} {word}".strip()
            if line and face.getlength(candidate) > width:
                lines.append(line)
                line = word
            else:
                line = candidate
        lines.append(line)
    return lines


def text(draw, xy, value, size=20, color=WHITE, bold=False, mono=False, width=None, align="left"):
    face = font(size, bold, mono)
    lines = wrapped(value, face, width) if width else value.split("\n")
    for index, line in enumerate(lines):
        x = xy[0] - face.getlength(line) / 2 if align == "center" else xy[0]
        draw.text((int(x), int(xy[1] + index * size * 1.33)), line, font=face, fill=color)
    return len(lines) * size * 1.33


def smooth(value):
    value = max(0.0, min(1.0, value))
    return value * value * (3 - 2 * value)


def mix(a, b, amount):
    return a + (b - a) * amount


def hex_color(value, alpha=255):
    return tuple(int(value[index:index + 2], 16) for index in (1, 3, 5)) + (alpha,)


@lru_cache(maxsize=24)
def glow(color, radius):
    image = Image.new("RGBA", (radius * 4, radius * 4))
    draw = ImageDraw.Draw(image)
    draw.ellipse((radius, radius, radius * 3, radius * 3), fill=hex_color(color, 55))
    return image.filter(ImageFilter.GaussianBlur(radius * 0.6))


def halo(image, point, color, radius=35):
    image.alpha_composite(glow(color, radius), (int(point[0] - radius * 2), int(point[1] - radius * 2)))


def panel(draw, box, color=MINT, fill="#142334", radius=14):
    draw.rounded_rectangle(tuple(int(v) for v in box), radius=radius, fill=fill, outline=color, width=1)


def label(draw, point, title, detail="", color=MUTED):
    text(draw, (point[0], point[1] + 45), title, 17, WHITE, bold=True, align="center")
    if detail:
        text(draw, (point[0], point[1] + 71), detail, 11, color, mono=True, align="center")


def plinth(draw, x, y, color):
    draw.ellipse((x - 63, y + 20, x + 63, y + 53), fill="#050c15")
    points = [(x - 64, y + 14), (x, y - 10), (x + 64, y + 14), (x, y + 39)]
    draw.polygon(points, fill="#172c3c", outline=color, width=1)


def person(draw, x, y, color=MINT, robot=False):
    plinth(draw, x, y, color)
    if robot:
        panel(draw, (x - 23, y - 65, x + 23, y - 19), color, "#20364b", 7)
        draw.line((x - 13, y - 44, x - 5, y - 44), fill=color, width=3)
        draw.line((x + 5, y - 44, x + 13, y - 44), fill=color, width=3)
        draw.line((x - 25, y + 15, x - 20, y - 14, x + 20, y - 14, x + 25, y + 15), fill=color, width=3)
    else:
        draw.ellipse((x - 17, y - 75, x + 17, y - 41), fill=color)
        draw.polygon([(x - 14, y - 34), (x + 14, y - 34), (x + 28, y + 13), (x - 28, y + 13)], fill="#315264", outline=color)


def building(draw, x, y, color=MINT, kind="service"):
    plinth(draw, x, y, color)
    if kind == "gate":
        draw.polygon([(x - 43, y + 13), (x - 43, y - 92), (x - 23, y - 100), (x - 23, y + 6)], fill="#3c5664", outline=color)
        draw.polygon([(x + 24, y + 6), (x + 24, y - 100), (x + 44, y - 91), (x + 44, y + 13)], fill="#294452", outline=color)
        draw.polygon([(x - 43, y - 92), (x - 23, y - 106), (x + 44, y - 91), (x + 24, y - 77)], fill=color)
        draw.polygon([(x - 22, y - 76), (x + 22, y - 71), (x + 22, y + 5), (x - 22, y - 2)], fill=hex_color(color, 30))
    else:
        height = 88 if kind == "sandbox" else 60
        left, right, top = "#223d51", "#162b40", "#365366"
        points = {
            "left": [(x - 43, y - height), (x, y - height + 18), (x, y + 19), (x - 43, y)],
            "right": [(x, y - height + 18), (x + 46, y - height), (x + 46, y), (x, y + 19)],
            "top": [(x - 43, y - height), (x, y - height - 19), (x + 46, y - height), (x, y - height + 18)],
        }
        for side, fill in [("left", left), ("right", right), ("top", top)]:
            draw.polygon(points[side], fill=fill, outline=color, width=1)
        for shift in range(3):
            yy = y - height + 33 + shift * 12
            draw.line((x - 31, yy, x - 12, yy + 8), fill=color, width=2)
        if kind == "sandbox":
            draw.line((x - 59, y - 117, x - 59, y + 9), fill=hex_color(color, 100), width=1)
            draw.line((x + 62, y - 117, x + 62, y + 9), fill=hex_color(color, 100), width=1)
            draw.line((x - 59, y - 117, x + 62, y - 117), fill=hex_color(color, 100), width=1)


def token(image, draw, point, color=AMBER, title="USER", kind="token", scale=1):
    x, y = point
    r = 28 * scale
    halo(image, point, color, 28)
    if kind == "context":
        draw.polygon([(x, y - r), (x + r, y), (x, y + r), (x - r, y)], fill="#163a3c", outline=color, width=2)
        draw.ellipse((x - 4, y - 4, x + 4, y + 4), fill=color)
    else:
        draw.ellipse((x - r, y - r * 0.77 + 7, x + r, y + r * 0.77 + 7), fill="#4a3c30", outline=color)
        draw.ellipse((x - r, y - r * 0.77, x + r, y + r * 0.77), fill="#283641", outline=color, width=2)
        text(draw, (x, y - 7), title, max(9, int(11 * scale)), color, bold=True, align="center")


def arrow(draw, start, end, color, width=2):
    draw.line((*start, *end), fill=color, width=width)
    angle = math.atan2(end[1] - start[1], end[0] - start[0])
    wing = 8
    draw.polygon([end, (end[0] - wing * math.cos(angle - 0.5), end[1] - wing * math.sin(angle - 0.5)), (end[0] - wing * math.cos(angle + 0.5), end[1] - wing * math.sin(angle + 0.5))], fill=color)


def path_packet(image, draw, start, end, elapsed, color=AMBER, title="USER", kind="token", stopped=False, period=4.2):
    arrow(draw, start, end, hex_color(color, 115), 2)
    progress = min(0.8, (elapsed % period) / (period * 0.7)) if stopped else smooth((elapsed % period) / period)
    for trail in (0.11, 0.06):
        amount = max(0, progress - trail)
        x, y = mix(start[0], end[0], amount), mix(start[1], end[1], amount)
        draw.ellipse((x - 3, y - 3, x + 3, y + 3), fill=hex_color(color, 120))
    point = (mix(start[0], end[0], progress), mix(start[1], end[1], progress) - 13 * math.sin(progress * math.pi))
    token(image, draw, point, color, title, kind, 0.72)


def stop(draw, point, elapsed):
    x, y = point
    radius = 30 + 7 * math.sin(elapsed * 3)
    draw.ellipse((x - radius, y - radius, x + radius, y + radius), outline=hex_color(RED, 110), width=1)
    draw.line((x - 14, y - 14, x + 14, y + 14), fill=RED, width=5)
    draw.line((x - 14, y + 14, x + 14, y - 14), fill=RED, width=5)


def check(draw, point, color=MINT):
    x, y = point
    draw.line((x - 7, y, x - 1, y + 7, x + 11, y - 8), fill=color, width=3)


def chip(draw, x, y, value, color=MINT, width=180):
    panel(draw, (x - width / 2, y - 15, x + width / 2, y + 16), color, "#132433", 6)
    text(draw, (x, y - 8), value, 12, color, mono=True, align="center")


@lru_cache(maxsize=1)
def background():
    yy, xx = np.mgrid[0:HEIGHT, 0:WIDTH]
    distance = np.sqrt(((xx - 960) / 1000) ** 2 + ((yy - 300) / 800) ** 2)
    light = np.maximum(0, 1 - distance)
    pixels = np.stack([8 + light * 5, 16 + light * 13, 28 + light * 19], axis=2).astype(np.uint8)
    image = Image.fromarray(pixels).convert("RGBA")
    grid = Image.new("RGBA", (WIDTH, HEIGHT))
    draw = ImageDraw.Draw(grid)
    for line in range(-5, 12):
        draw.line((480, 200 + line * 38, 1280, 490 + line * 38), fill=(100, 155, 175, 13))
    for line in range(12):
        draw.line((400 + line * 82, 160, 250 + line * 82, 600), fill=(100, 155, 175, 13))
    image = Image.alpha_composite(image, grid)
    ImageDraw.Draw(image).line((64, 77, 1216, 77), fill="#283646")
    return image


def draw_visual(image, draw, scene: Scene, elapsed, duration, beat):
    v, variant = scene.visual, scene.variant
    color = PURPLE if variant == "blueprint" else AMBER
    bob = math.sin(elapsed * 1.4) * 3
    if v in ("opening", "overview", "closing"):
        if v == "opening":
            for index, (x, y, title, detail, cc) in enumerate([(620, 340, "CALLER", "Can I enter?", BLUE), (870, 250, "AGENT", "Who runs?", MINT), (1100, 390, "SOURCE", "Whose access?", PURPLE)]):
                halo(image, (x, y), cc, 65)
                if index == 0:
                    person(draw, x, y + bob, cc)
                else:
                    building(draw, x, y + bob, cc, "sandbox" if index == 1 else "service")
                label(draw, (x, y + bob), title, detail, cc)
            path_packet(image, draw, (650, 310), (825, 235), elapsed, AMBER, "?")
            path_packet(image, draw, (910, 290), (1050, 365), elapsed + 1.8, MINT, kind="context")
        elif v == "overview":
            positions = [(565, 355), (745, 265), (925, 360), (1110, 270)]
            names = ["CALLER", "FOUNDRY", "RUNTIME", "WORK IQ"]
            for i, (x, y) in enumerate(positions):
                cc = BLUE if i < 2 else MINT
                person(draw, x, y + bob, cc) if i == 0 else building(draw, x, y + bob, cc, "gate" if i == 1 else "sandbox" if i == 2 else "service")
                label(draw, (x, y + bob), names[i])
                if i:
                    path_packet(image, draw, (positions[i - 1][0] + 45, positions[i - 1][1] - 25), (x - 45, y - 25), elapsed + i, AMBER if i == 1 else MINT, kind="token" if i == 1 else "context")
        else:
            for i, (heading, question, cc) in enumerate([("CALLER", "Who may call?", BLUE), ("RUNTIME", "Who is running?", MINT), ("AUTHORITY", "Whose permissions?", PURPLE)]):
                x, y = 520 + i * 230, 235 + i * 37
                panel(draw, (x, y, x + 205, y + 170), cc)
                text(draw, (x + 20, y + 19), f"0{i + 1}", 14, cc, mono=True)
                text(draw, (x + 20, y + 61), heading, 21, WHITE, bold=True)
                text(draw, (x + 20, y + 107), question, 14, MUTED, width=160)
    elif v == "gates":
        person(draw, 570, 360, BLUE)
        label(draw, (570, 360), "CALLER", "Entra authenticates", BLUE)
        for i, (name, cc) in enumerate([("AzureRbac", AMBER), ("AgentBlueprint", PURPLE)]):
            x, y = 885, 235 + i * 205
            building(draw, x, y, cc, "gate")
            label(draw, (x, y), name, "INTERACTION ROLE" if i == 0 else "TOKEN RULES", cc)
            path_packet(image, draw, (620, 330), (x - 65, y - 27), elapsed + i * 2, cc)
        chip(draw, 1115, 335, "SAME URL", BLUE, 150)
    elif v == "issuance":
        person(draw, 570, 410, BLUE)
        label(draw, (570, 410), "CLIENT APP")
        building(draw, 840, 220, BLUE)
        label(draw, (840, 220), "MICROSOFT ENTRA", "CONSENT / PREAUTHORIZATION", BLUE)
        building(draw, 1110, 415, color, "gate")
        label(draw, (1110, 415), "FOUNDRY ENDPOINT")
        path_packet(image, draw, (790, 240), (615, 373), elapsed, PURPLE if variant == "blueprint" else AMBER, "BP" if variant == "blueprint" else "FDRY")
        path_packet(image, draw, (620, 400), (1040, 385), elapsed + 2.2, PURPLE if variant == "blueprint" else AMBER, "BP" if variant == "blueprint" else "FDRY")
        chip(draw, 850, 495, "api://<blueprint>/access_agent" if variant == "blueprint" else "https://ai.azure.com/.default", color, 620)
    elif v == "gate_check":
        denied = variant == "rbac" and beat == 2
        person(draw, 600, 400, BLUE)
        building(draw, 880, 400, color, "gate")
        label(draw, (880, 400), "AgentBlueprint" if variant == "blueprint" else "AzureRbac", "ENDPOINT AUTHORIZATION", color)
        path_packet(image, draw, (650, 367), (815, 367), elapsed, RED if denied else color, "BP" if variant == "blueprint" else "FDRY", stopped=denied)
        entries = ["Audience + tenant", "Client + scope rules", "No endpoint RBAC role"] if variant == "blueprint" else ["Foundry audience", "Delegated consent", "Interaction role"]
        for i, name in enumerate(entries):
            panel(draw, (610, 160 + i * 50, 1150, 199 + i * 50), "#344f62")
            text(draw, (632, 170 + i * 50), name, 17)
            if denied and i == 2:
                stop(draw, (1118, 179 + i * 50), elapsed)
            elif elapsed > i * 0.9 + 1:
                check(draw, (1118, 179 + i * 50), color)
    elif v == "failure":
        person(draw, 600, 395, BLUE)
        building(draw, 980, 360, BLUE, "gate" if variant == "audience" else "service")
        label(draw, (980, 360), "GATEWAY" if variant == "audience" else "MICROSOFT ENTRA")
        path_packet(image, draw, (650, 350), (930, 320), elapsed, RED, "BP" if variant == "audience" else "REQ", kind="token" if variant == "audience" else "context", stopped=True)
        stop(draw, (925, 310), elapsed)
        chip(draw, 860, 495, "REQUEST THE CORRECT RESOURCE" if variant == "audience" else "NO TOKEN WAS ISSUED", RED, 590)
    elif v == "boundary":
        draw.line((850, 150, 850, 520), fill="#4b6a7d", width=2)
        text(draw, (780, 161), "GATEWAY", 13, AMBER, mono=True, align="center")
        text(draw, (1030, 161), "SANDBOX", 13, MINT, mono=True, align="center")
        building(draw, 740, 370, BLUE, "gate")
        building(draw, 1080, 380, MINT, "sandbox")
        label(draw, (1080, 380), "AGENT INSTANCE", "NOT THE CALLER", MINT)
        if variant == "bearer":
            path_packet(image, draw, (550, 333), (840, 333), elapsed, AMBER, "USER", stopped=True)
            stop(draw, (840, 330), elapsed)
            chip(draw, 780, 495, "BEARER ENDS HERE", AMBER, 330)
        else:
            token(image, draw, (770, 250), AMBER, "USER", scale=0.8)
            stop(draw, (818, 250), elapsed)
            path_packet(image, draw, (875, 345), (1030, 345), elapsed, MINT, kind="context")
            chip(draw, 1000, 495, "USER ID + CURRENT CALL ID", MINT, 390)
    elif v == "app_only":
        person(draw, 630, 350, BLUE, robot=True)
        label(draw, (630, 350), "WORKLOAD", "APP-ONLY TOKEN")
        building(draw, 930, 350, PURPLE, "gate")
        label(draw, (930, 350), "ALLOWED CLIENT")
        path_packet(image, draw, (680, 315), (865, 315), elapsed, PURPLE, "APP")
        chip(draw, 860, 490, "ADMITTED != SIGNED-IN USER", RED, 600)
        stop(draw, (1150, 315), elapsed)
    elif v == "token_service":
        building(draw, 640, 410, MINT, "sandbox")
        label(draw, (640, 410), "HOSTED CODE")
        building(draw, 1050, 255, BLUE)
        label(draw, (1050, 255), "TOKEN SERVICE", "OUTSIDE SANDBOX", BLUE)
        path_packet(image, draw, (690, 360), (985, 270), elapsed, BLUE, kind="context")
        path_packet(image, draw, (1000, 315), (720, 410), elapsed + 2.5, AMBER, "AGENT")
        chip(draw, 900, 495, "IDENTITY_ENDPOINT + IDENTITY_HEADER", BLUE, 620)
    elif v == "resource_tokens":
        building(draw, 620, 350, MINT, "sandbox")
        label(draw, (620, 350), "ONE INSTANCE")
        for i, (name, cc) in enumerate([("Foundry", BLUE), ("Azure ARM", AMBER), ("Observability", PURPLE)]):
            x, y = 1060, 180 + i * 145
            chip(draw, x, y, name, cc, 210)
            path_packet(image, draw, (685, 330), (935, y), elapsed + i * 1.3, cc, "APP")
    elif v == "identities":
        for i, (name, purpose, cc) in enumerate([
            ("STABLE AGENT ID", "Names the Foundry agent", BLUE),
            ("BLUEPRINT CLIENT ID", "Exposed API / blueprint", PURPLE),
            ("INSTANCE CLIENT ID", "Runtime tokens / telemetry", MINT),
            ("PRINCIPAL OBJECT ID", "Azure role assignments", AMBER),
        ]):
            x, y = 555 + i * 30, 147 + i * 92
            panel(draw, (x, y, x + 540, y + 77), cc)
            text(draw, (x + 20, y + 12), name, 17, cc, bold=True)
            text(draw, (x + 20, y + 42), purpose, 15, MUTED)
    elif v == "tools":
        building(draw, 580, 350, MINT, "sandbox")
        label(draw, (580, 350), "ACA AGENT" if variant == "direct" else "HOSTED AGENT")
        if variant == "direct":
            building(draw, 1080, 350, PURPLE)
            label(draw, (1080, 350), "WORK IQ", "LAUNCHER-MANAGED OBO")
            path_packet(image, draw, (645, 315), (1015, 315), elapsed, PURPLE, "OBO")
            chip(draw, 880, 490, "NOT THE FOUNDRY SANDBOX CONTRACT", RED, 630)
        else:
            building(draw, 830, 285, BLUE if variant == "public" else MINT)
            label(draw, (830, 285), "FOUNDRY MODEL" if variant == "public" else "TOOLBOX")
            building(draw, 1110, 380, AMBER if variant == "public" else MINT)
            label(draw, (1110, 380), "LEARN MCP" if variant == "public" else "WORK IQ")
            path_packet(image, draw, (645, 315), (770, 260), elapsed, MINT, kind="context")
            path_packet(image, draw, (890, 290), (1050, 350), elapsed + 1.8, AMBER if variant == "public" else MINT, "PUBLIC" if variant == "public" else "USER")
            chip(draw, 880, 495, "NO PRIVATE USER TOKEN" if variant == "public" else "AGENT CREDENTIAL + CURRENT CALL CONTEXT", AMBER if variant == "public" else MINT, 650)
    elif v == "delegation":
        if variant == "compare":
            for i, (title, detail, cc) in enumerate([
                ("OAuth2", "Separate provider session + consent", MINT),
                ("AgentOnBehalfOfUser / preview", "AgentBlueprint + user + scopes + consent", PURPLE),
            ]):
                y = 185 + i * 170
                panel(draw, (545, y, 1200, y + 130), cc)
                text(draw, (569, y + 18), title, 22, cc, bold=True)
                text(draw, (569, y + 57), detail, 16, MUTED)
                path_packet(image, draw, (590, y + 103), (1150, y + 103), elapsed + i * 2, cc, "USER", period=5)
        else:
            conditions = ["Resolved user", "Current call ID", "Downstream consent", "Source access + policy"]
            for i, title in enumerate(conditions):
                y = 165 + i * 83
                panel(draw, (570, y, 1180, y + 61), RED if i == min(beat, 2) else "#37576b")
                text(draw, (592, y + 17), title, 22)
                if i == min(beat, 2):
                    stop(draw, (1140, y + 31), elapsed)
                else:
                    check(draw, (1140, y + 31))
    elif v == "telemetry":
        building(draw, 610, 350, MINT, "sandbox")
        label(draw, (610, 350), "RUNTIME INSTANCE")
        building(draw, 1090, 350, PURPLE)
        label(draw, (1090, 350), "AGENT 365", "INDEPENDENT S2S LANE", PURPLE)
        path_packet(image, draw, (680, 310), (1020, 310), elapsed, PURPLE, "S2S", stopped=variant == "grant" and beat == 1)
        if variant == "grant":
            chip(draw, 860, 185, "Agent365.Observability.OtelWrite", PURPLE, 650)
            if beat == 1:
                stop(draw, (1005, 300), elapsed)
            else:
                check(draw, (860, 250), PURPLE)
            chip(draw, 870, 495, "FOUNDRY-SPECIFIC SETUP REQUIREMENT", PURPLE, 640)
        elif variant == "ingestion":
            chip(draw, 850, 185, "HTTP 200", MINT, 210)
            chip(draw, 885, 495, "PER-SPAN RESULT: tenant_not_licensed", RED, 630)
            stop(draw, (1010, 305), elapsed)
        else:
            chip(draw, 850, 185, "TOKEN IDENTITY = SPAN IDENTITY", PURPLE, 590)
            chip(draw, 870, 495, "INSTANCE, NOT BLUEPRINT", MINT, 470)
    elif v == "spans":
        missing = beat == 2
        panel(draw, (695, 155, 1065, 225), RED if missing else PURPLE)
        text(draw, (880, 176), "MISSING ROOT" if missing else "invoke_agent", 23, RED if missing else PURPLE, bold=True, align="center")
        for x, name in [(660, "chat"), (1065, "execute_tool")]:
            arrow(draw, (880, 230), (x, 330), RED if missing else "#6c6496")
            panel(draw, (x - 125, 335, x + 125, 400), "#7669a5")
            text(draw, (x, 354), name, 22, WHITE, mono=True, align="center")
        chip(draw, 880, 478, "ORPHAN CHILDREN / ACTIVITY EMPTY" if missing else "ONE TRACE + SHARED CONVERSATION", RED if missing else PURPLE, 640)
    elif v == "setup":
        stages = [("Deploy", "Separate IDs", BLUE), ("Endpoint", "Consent + gate", AMBER), ("Tools", "Two-user test", MINT), ("Telemetry", "Prove the run", PURPLE)]
        for i, (name, detail, cc) in enumerate(stages):
            x, y = 625 + (i % 2) * 385, 205 + (i // 2) * 205
            panel(draw, (x - 90, y - 35, x + 210, y + 105), cc)
            text(draw, (x - 66, y - 12), f"0{i + 1}", 15, cc, mono=True)
            text(draw, (x - 66, y + 18), name, 25, WHITE, bold=True)
            text(draw, (x - 66, y + 62), detail, 16, MUTED)
            if elapsed / duration >= i / 5:
                check(draw, (x + 173, y + 3), cc)
    elif v == "diagnosis":
        target = "WORK IQ" if variant == "workiq" else "ARM RESOURCE" if variant == "arm" else "ACTIVITY"
        building(draw, 605, 340, MINT, "sandbox")
        building(draw, 1090, 340, RED)
        label(draw, (605, 340), "AGENT INSTANCE")
        label(draw, (1090, 340), target, "CHECK THIS BOUNDARY", RED)
        path_packet(image, draw, (675, 305), (1020, 305), elapsed, AMBER if variant == "arm" else PURPLE if variant == "activity" else MINT, "ARM" if variant == "arm" else "OTEL" if variant == "activity" else "USER", stopped=True)
        stop(draw, (1000, 300), elapsed)
        repair = "CONSENT / SOURCE / POLICY" if variant == "workiq" else "AGENT RBAC / AZURE POLICY" if variant == "arm" else "IDENTITY / INGESTION / ROOT"
        chip(draw, 880, 490, repair, RED, 640)
        check(draw, (615, 180), MINT)
        text(draw, (640, 166), "EARLIER CHECKS CAN SUCCEED", 14, MINT, mono=True)
    elif v == "credits":
        headings = [
            ("RESEARCH", "Microsoft Learn + architect samples"),
            ("SCOPE", "Foundry-specific OtelWrite requirement"),
            ("CAVEATS", "Preview features / no live tenant proof"),
            ("PRODUCTION", "Original artwork + local synthesized voice"),
        ]
        for i, (heading, detail) in enumerate(headings):
            y = 165 + i * 83
            text(draw, (565, y), heading, 12, MINT, mono=True)
            text(draw, (565, y + 26), detail, 20, WHITE)
        text(draw, (565, 520), "Narrator model: LJ Speech / public-domain dataset", 13, MUTED)
    else:
        raise ValueError(f"No original animation for scene type {v}")


def render_frame(scene_index: int, elapsed: float, timeline: list[dict]) -> Image.Image:
    scene = SCENES[scene_index]
    entry = timeline[scene_index]
    duration = entry["end"] - entry["start"]
    absolute = entry["start"] + elapsed
    beat = max(0, bisect.bisect_right([sentence["start"] for sentence in entry["sentences"]], absolute) - 1)
    image = background().copy()
    layer = Image.new("RGBA", (WIDTH, HEIGHT))
    draw = ImageDraw.Draw(layer)
    text(draw, (64, 35), scene.chapter, 13, MINT, bold=True, mono=True)
    text(draw, (960, 36), "BOUNDARIES / FIELD FILMS", 12, MUTED, mono=True)
    title_size = 51
    while max(font(title_size, True).getlength(line) for line in scene.title.split("\n")) > 445:
        title_size -= 1
    title_y = 140 + (1 - smooth(elapsed / 1.2)) * 18
    text(draw, (62, title_y), scene.title, title_size, WHITE, bold=True)
    draw.line((64, 335, 130 + smooth(elapsed / 2) * 90, 335), fill=MINT, width=3)
    text(draw, (64, 368), scene.subtitle, 16, AMBER if scene.chapter == "BREAK THE ASSUMPTION" else MINT, mono=True, width=420)
    text(draw, (64, 536), f"{scene_index + 1:02} / {len(SCENES):02}", 12, MUTED, mono=True)
    draw_visual(layer, draw, scene, elapsed, duration, beat)
    draw.rounded_rectangle((64, 589, 1216, 614), radius=4, fill="#102031")
    text(draw, (75, 594), scene.source, 11, MUTED)
    opacity = smooth(elapsed / 0.7) * smooth((duration - elapsed) / 0.6)
    if opacity < 1:
        layer.putalpha(layer.getchannel("A").point(lambda value: int(value * opacity)))
    image = Image.alpha_composite(image, layer)
    draw = ImageDraw.Draw(image)
    # Sentence-level burned-in captions stay distinct from diagram labels.
    for sentence in entry["sentences"]:
        if sentence["start"] <= absolute <= sentence["end"]:
            lines = wrapped(sentence["text"], font(20), 1120)
            if len(lines) > 3:
                raise ValueError(f"Caption exceeds the safe area in scene {scene_index + 1}")
            y = 657 - (len(lines) - 1) * 13
            draw.rounded_rectangle((48, y - 7, 1232, y + len(lines) * 26 + 8), radius=8, fill="#050c16")
            text(draw, (640, y), "\n".join(lines), 20, WHITE, align="center")
            break
    draw.rectangle((0, HEIGHT - 3, WIDTH, HEIGHT), fill="#25394b")
    draw.rectangle((0, HEIGHT - 3, int(WIDTH * absolute / TARGET_SECONDS), HEIGHT), fill=MINT)
    return image.convert("RGB")


def make_stills(timeline):
    directory = OUTPUT / "stills"
    directory.mkdir(exist_ok=True)
    sheet = Image.new("RGB", (4 * 320, 8 * 180), INK)
    for index, entry in enumerate(timeline):
        frame = render_frame(index, (entry["end"] - entry["start"]) * 0.5, timeline)
        frame.save(directory / f"scene-{index + 1:02}.png")
        sheet.paste(frame.resize((320, 180), Image.Resampling.LANCZOS), ((index % 4) * 320, (index // 4) * 180))
    sheet.save(OUTPUT / "storyboard.jpg", quality=90)
    render_frame(0, 3, timeline).save(OUTPUT / "poster.png")
    print("Storyboard and 30 scene stills rendered.", flush=True)


def render(timeline, preview=False):
    destination = OUTPUT / ("preview.mp4" if preview else "boundaries-hosted-agent.mp4")
    duration = min(16, TARGET_SECONDS) if preview else TARGET_SECONDS
    command = [
        "ffmpeg", "-y", "-v", "warning", "-f", "rawvideo", "-pix_fmt", "rgb24",
        "-s", f"{WIDTH}x{HEIGHT}", "-r", str(FPS), "-i", "-",
        "-i", str(OUTPUT / "soundtrack.wav"),
        "-map", "0:v:0", "-map", "1:a:0",
        "-c:v", "libx264", "-preset", "fast", "-crf", "21", "-threads", "3",
        "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-ar", "48000",
        "-af", "loudnorm=I=-16:TP=-1.5:LRA=7",
        "-metadata", "title=Boundaries: Inside a Hosted Agent",
        "-metadata", "comment=Original animation, independent technical explanation; not a screen recording.",
        "-movflags", "+faststart", "-t", str(duration), str(destination),
    ]
    starts = [entry["start"] for entry in timeline]
    with subprocess.Popen(command, stdin=subprocess.PIPE) as encoder:
        try:
            last_scene = -1
            for frame_index in range(round(duration * FPS)):
                absolute = frame_index / FPS
                index = max(0, bisect.bisect_right(starts, absolute) - 1)
                if index != last_scene:
                    print(f"Rendering {index + 1:02}/{len(SCENES)} at {absolute:.1f}s", flush=True)
                    last_scene = index
                frame = render_frame(index, absolute - starts[index], timeline)
                encoder.stdin.write(frame.tobytes())
        except BaseException:
            encoder.stdin.close()
            encoder.terminate()
            encoder.wait()
            raise
        encoder.stdin.close()
        if encoder.wait() != 0:
            raise RuntimeError(f"Video encoding failed: {destination}")
    print(f"Finished: {destination}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stills", action="store_true", help="Render the storyboard and poster only")
    parser.add_argument("--preview", action="store_true", help="Render the opening 16 seconds only")
    args = parser.parse_args()
    timeline = json.loads((OUTPUT / "timeline.json").read_text())
    if args.stills:
        make_stills(timeline)
    else:
        render(timeline, args.preview)
