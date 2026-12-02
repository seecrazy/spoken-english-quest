"""Generate packaged NPC voice clips with Tencent Cloud's official Python SDK."""
import argparse
import base64
from concurrent.futures import ThreadPoolExecutor
from shutil import copyfile
from time import sleep
from threading import Event
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from xml.sax.saxutils import escape
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
import uuid

try:
    from tencentcloud.common import credential
    from tencentcloud.common.exception.tencent_cloud_sdk_exception import TencentCloudSDKException
    from tencentcloud.common.profile.client_profile import ClientProfile
    from tencentcloud.common.profile.http_profile import HttpProfile
    from tencentcloud.tts.v20190823 import models, tts_client
except ModuleNotFoundError:
    credential = None

    class TencentCloudSDKException(Exception):
        pass

ROOT = Path(__file__).resolve().parents[1]
LEVELS = ROOT / "assets/resources/levels"
OUTPUT = ROOT / "assets/voice_core"
SPEEDS = {"A1": 0.7, "A2": 0.8, "B1": 0.9, "B2": 1, "C1": 1, "C2": 1}
TENCENT_EXHAUSTED = Event()
SYSTEM_SPEECH = "macOS "
AZURE_TTS_VOICES = {
    101050: "en-US-GuyNeural", 402000: "en-US-JennyNeural", 403010: "en-US-DavisNeural",
    403013: "en-US-AriaNeural", 403014: "en-US-AvaNeural",
}
VOICES = {
    "Lily": 402000, "Tom": 101050, "Morgan": 403010,
    "Avery": 403013, "Maya": 403014, "Sam": 101050,
    "Jordan": 403010, "Priya": 403014, "Alex": 101050,
}


def voice_parameters(text, character):
    return {"Text": text.replace("’", "'"), "VoiceType": VOICES.get(character, 101050),
            "PrimaryLanguage": 2, "SampleRate": 16000, "Speed": 0, "Codec": "mp3", "ModelType": 1}


def follow_up_clips():
    prompts = dict(row.split("|", 1) for row in (ROOT / "content/follow-up-prompts.tsv").read_text().splitlines())
    voices = ("Tom", "Maya", "Morgan")
    basic = ("detail", "clarify", "farewell")
    core = ("question", "risk", "owner", "check")
    profiles = (
        ("a1", "A1", basic, (*voices, "Lily", "Avery")),
        ("a2", "A2", basic, ("Tom",)),
        ("a2", "A2", (*basic, "confirm"), ("Maya",)),
        ("b1", "B1", core, voices),
        ("upper", "B2", tuple(prompts)[4:], voices),
    )
    for profile, level, keys, characters in profiles:
        for character in characters:
            for key in keys:
                name = f"followup-{profile}-{character.lower()}-{key}"
                yield name, voice_parameters(prompts[key], character), SPEEDS[level]


def clips():
    paths = [*LEVELS.glob("*.json"), *(ROOT / "assets").glob("voice_*/*.json")]
    for path in sorted(paths):
        if not re.fullmatch(r"[A-C][12]_\d{2,3}", path.stem):
            continue
        scene = json.loads(path.read_text(encoding="utf-8"))
        for variant in scene["variants"]:
            dialog = variant["dialog"]
            nodes = dialog if isinstance(dialog, list) else dialog["nodes"].values()
            for node in nodes:
                if node["speaker"] == "npc":
                    name = node["audio"]
                    if not re.fullmatch(r"[A-C][12]_\d{2,3}_[A-C]_\d+", name):
                        raise ValueError(f"Invalid audio ID: {name}")
                    yield name, voice_parameters(node["line"], variant["character"]), SPEEDS[scene["level"]]
    yield from follow_up_clips()
    for row in (ROOT / "content/pilot-voices.tsv").read_text().splitlines():
        _, level, character, name, line = row.split("|", 4)
        yield f"pilot-{name}", voice_parameters(line, character), SPEEDS[level]


def destination(name):
    if name.startswith(("followup-", "pilot-")):
        return ROOT / "assets/cast/voice" / f"{name}.mp3", "16k"
    level, scene, _, _ = name.split("_")
    existing = (level == "A1" and int(scene) <= 10) or (level == "B2" and int(scene) == 1)
    if existing:
        return OUTPUT / f"{name}.mp3", "24k"
    group = 1 if int(scene) <= 10 else 2 if int(scene) <= 20 else 3
    return ROOT / "assets" / f"voice_{level.lower()}_{group}" / f"{name}.mp3", "16k"


def inspect_clip(path):
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries",
         "format=duration:format_tags=comment,artist:stream=codec_name,sample_rate,channels",
         "-of", "json", str(path)],
        capture_output=True, text=True, check=True,
    )
    result = json.loads(probe.stdout)
    audio = result["streams"][0]
    info = result["format"]
    if (audio["codec_name"], audio["sample_rate"], audio["channels"]) != ("mp3", "16000", 1):
        raise ValueError(f"Expected mono 16 kHz MP3: {path.name}")
    if float(info["duration"]) < 0.2:
        raise ValueError(f"Empty audio clip: {path.name}")
    return info.get("tags", {})


def build_client():
    if credential is None:
        raise RuntimeError("Install Tencent Cloud's TTS SDK: python3 -m pip install tencentcloud-sdk-python-tts")
    secret_id = os.getenv("TENCENT_CLOUD_SECRET_ID")
    secret_key = os.getenv("TENCENT_CLOUD_SECRET_KEY")
    if not secret_id or not secret_key:
        sys.exit("Set TENCENT_CLOUD_SECRET_ID and TENCENT_CLOUD_SECRET_KEY.")
    auth = credential.Credential(secret_id, secret_key, os.getenv("TENCENT_CLOUD_TOKEN"))
    profile = ClientProfile(httpProfile=HttpProfile(reqTimeout=25))
    return tts_client.TtsClient(auth, "", profile)


def azure_access():
    key = os.getenv("AZURE_SPEECH_KEY") or os.getenv("SPEECH_KEY")
    region = os.getenv("AZURE_SPEECH_REGION") or os.getenv("SPEECH_REGION")
    if not key or not region:
        raise RuntimeError("Azure Speech requires AZURE_SPEECH_KEY and AZURE_SPEECH_REGION.")
    if not re.fullmatch(r"[a-z0-9-]+", region.lower()):
        raise RuntimeError("Azure Speech region must be a region code, such as eastus.")
    return key, region.lower()


def azure_audio(parameters):
    key, region = azure_access()
    voice = AZURE_TTS_VOICES[parameters["VoiceType"]]
    content = escape(parameters["Text"])
    ssml = (f'<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="en-US">'
            f'<voice name="{voice}">{content}</voice></speak>')
    request = Request(f"https://{region}.tts.speech.microsoft.com/cognitiveservices/v1",
                      data=ssml.encode("utf-8"), headers={
                          "Ocp-Apim-Subscription-Key": key,
                          "Content-Type": "application/ssml+xml",
                          "X-Microsoft-OutputFormat": "riff-16khz-16bit-mono-pcm",
                          "User-Agent": "spoken-english-quest",
                      })
    for attempt in range(3):
        try:
            with urlopen(request, timeout=30) as response:
                return response.read(), f"Azure Speech {voice}"
        except HTTPError as error:
            if error.code not in (429, 500, 502, 503, 504) or attempt == 2:
                raise RuntimeError(f"Azure Speech HTTP {error.code}") from None
            sleep(2 + attempt)


def generate(name, parameters, tempo, work, target, recipe, bitrate, provider):
    def synthesize(options):
        payload = models.TextToVoiceRequest()
        payload.from_json_string(json.dumps({**options, "SessionId": str(uuid.uuid4())}))
        return client.TextToVoice(payload)

    candidates = [parameters, {**parameters, "PrimaryLanguage": 1},
                  {**parameters, "Text": parameters["Text"].replace("!", ".")},
                  {**parameters, "VoiceType": 101050}]
    raw = work / "source.wav"
    source_name = "Tencent Cloud"
    if provider == "azure" or TENCENT_EXHAUSTED.is_set():
        data, source_name = azure_audio(parameters)
        raw.write_bytes(data)
    else:
        client = build_client()
        for i, options in enumerate(candidates):
            try:
                response = synthesize(options)
                raw = work / "source.mp3"
                raw.write_bytes(base64.b64decode(response.Audio, validate=True))
                break
            except TencentCloudSDKException as error:
                code = error.get_code() or ""
                if code == "UnsupportedOperation.PkgExhausted":
                    TENCENT_EXHAUSTED.set()
                    data, source_name = azure_audio(parameters)
                    raw.write_bytes(data)
                    break
                if code.startswith(("LimitExceeded", "InternalError", "RequestLimitExceeded")):
                    sleep(1 + i)
                elif not code.startswith(("InvalidParameter", "FailedOperation")):
                    raise
                if i == len(candidates) - 1:
                    raise
    encoded = work / target.name
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", str(raw), "-ar", "16000", "-ac", "1",
         "-af", f"atempo={tempo}", "-b:a", bitrate, "-map_metadata", "-1", "-metadata", f"comment={recipe}", "-metadata", f"artist={source_name}", str(encoded)],
        check=True,
    )
    if inspect_clip(encoded).get("comment") != recipe:
        raise ValueError(f"Missing build metadata for {name}")
    encoded.replace(target)


def process_group(clip_group, provider):
    first, parameters, tempo, recipe, bitrate = clip_group[0]
    target, _ = destination(first)
    reusable = next((destination(name)[0] for name, *_ in clip_group if destination(name)[0].exists()), None)
    if reusable:
        try:
            if not reusable_clip(reusable, recipe):
                reusable = None
        except (ValueError, KeyError, IndexError, subprocess.CalledProcessError):
            reusable = None
    if reusable is None:
        target.parent.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(prefix=".npc-voice-", dir=ROOT) as folder:
            generate(first, parameters, tempo, Path(folder), target, recipe, bitrate, provider)
        reusable = target
    for name, *_ in clip_group:
        path, _ = destination(name)
        if path != reusable:
            path.parent.mkdir(parents=True, exist_ok=True)
            temp = path.with_suffix(".mp3.tmp")
            copyfile(reusable, temp)
            temp.replace(path)
    return first, len(clip_group)


def reusable_clip(path, recipe):
    tags = inspect_clip(path)
    return tags.get("comment") == recipe and not tags.get("artist", "").startswith(SYSTEM_SPEECH)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    selection = parser.add_mutually_exclusive_group()
    selection.add_argument("--only", help="Generate a single clip by audio ID")
    selection.add_argument("--select", help="Generate audio IDs matched by a regular expression")
    parser.add_argument("--missing-only", action="store_true", help="Keep existing audio files as they are")
    parser.add_argument("--jobs", type=int, default=8)
    parser.add_argument("--provider", choices=["auto", "azure"], default="auto")
    args = parser.parse_args()
    if args.provider == "azure":
        try:
            azure_access()
        except RuntimeError as error:
            parser.error(str(error))
    if not 1 <= args.jobs <= 12:
        parser.error("--jobs must be between 1 and 12")
    try:
        pattern = re.compile(args.select) if args.select else None
    except re.error as error:
        parser.error(f"Invalid audio ID pattern: {error}")
    selected = [(name, props, tempo) for name, props, tempo in clips()
                if (not args.only or name == args.only) and (not pattern or pattern.fullmatch(name))]
    if not selected or len({name for name, _, _ in selected}) != len(selected):
        parser.error("NPC audio IDs must exist and be unique")
    if args.missing_only:
        selected = [(name, props, tempo) for name, props, tempo in selected if not destination(name)[0].exists()]
    pending = {}
    imported = 0
    for name, parameters, tempo in selected:
        target, bitrate = destination(name)
        recipe_hash = hashlib.sha256(json.dumps([parameters, tempo], sort_keys=True).encode()).hexdigest()
        recipe = f"tencent-tts-v1:{recipe_hash}" if bitrate == "24k" else f"tencent-tts-v2:{recipe_hash}"
        if target.exists():
            try:
                if reusable_clip(target, recipe):
                    imported += 1
                    continue
            except (ValueError, KeyError, IndexError, subprocess.CalledProcessError):
                pass
        pending.setdefault(recipe, []).append((name, parameters, tempo, recipe, bitrate))
    print(f"{len(pending)} unique requests for {len(selected) - imported} assets, {imported} unchanged.", flush=True)
    errors = []
    def process(group):
        try:
            return process_group(group, args.provider)
        except TencentCloudSDKException as error:
            return group[0][0], str(error.get_code())
        except RuntimeError as error:
            return group[0][0], str(error)
    with ThreadPoolExecutor(max_workers=args.jobs) as executor:
        for index, (name, result) in enumerate(executor.map(process, pending.values()), 1):
            if isinstance(result, str):
                errors.append((name, result))
                print(f"Failed {name}: {result}", flush=True)
            elif index % 25 == 0:
                print(f"{index}/{len(pending)} requests processed.", flush=True)
    if errors:
        sys.exit(f"{len(errors)} voice requests failed.")
    print(f"{len(selected)} audio assets reconciled.", flush=True)


if __name__ == "__main__":
    main()
