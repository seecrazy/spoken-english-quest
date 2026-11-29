import importlib.util
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import MagicMock, patch

source = Path(__file__).resolve().parents[1] / "tools/generate-audio.py"
spec = importlib.util.spec_from_file_location("quest_audio", source)
audio = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audio)


class AzureAudioTest(unittest.TestCase):
    def test_azure_request_uses_speech_resource_and_escapes_ssml(self):
        reader = MagicMock()
        reader.__enter__.return_value.read.return_value = b"RIFF"
        with patch.dict(audio.os.environ, {"AZURE_SPEECH_KEY": "fixture", "AZURE_SPEECH_REGION": "eastus"}):
            with patch.object(audio, "urlopen", return_value=reader) as post:
                result, voice = audio.azure_audio({"VoiceType": 403014, "Text": "A & B < C"})
        self.assertEqual(result, b"RIFF")
        self.assertEqual(voice, "Azure Speech en-US-AvaNeural")
        request = post.call_args.args[0]
        self.assertEqual(request.full_url, "https://eastus.tts.speech.microsoft.com/cognitiveservices/v1")
        self.assertIn(b"A &amp; B &lt; C", request.data)
        self.assertEqual(request.get_header("Ocp-apim-subscription-key"), "fixture")

    def test_tencent_exhaustion_switches_to_azure_and_marks_generated_clip(self):
        audio.TENCENT_EXHAUSTED.clear()
        fault = MagicMock()
        fault.TextToVoice.side_effect = audio.TencentCloudSDKException("UnsupportedOperation.PkgExhausted", "")
        parameters = {"Text": "A sentence.", "VoiceType": 403014}
        with TemporaryDirectory() as temp:
            scratch = Path(temp)
            target = scratch / "target.mp3"

            def encode(command, **_):
                Path(command[-1]).write_bytes(b"new mp3")
                self.assertIn("artist=Azure Speech en-US-AvaNeural", command)

            with patch.object(audio, "azure_audio", return_value=(b"RIFF", "Azure Speech en-US-AvaNeural")) as azure:
                with patch.object(audio, "build_client", return_value=fault):
                    with patch.object(audio.subprocess, "run", side_effect=encode):
                        with patch.object(audio, "inspect_clip", return_value={"comment": "valid"}):
                            audio.generate("voice", parameters, 1, scratch, target, "valid", "16k", "auto")
                azure.assert_called_once_with(parameters)
                self.assertEqual(target.read_bytes(), b"new mp3")
                self.assertTrue(audio.TENCENT_EXHAUSTED.is_set())
        audio.TENCENT_EXHAUSTED.clear()

    def test_system_clip_is_never_reused(self):
        with patch.object(audio, "inspect_clip", return_value={"comment": "valid", "artist": "macOS Daniel"}):
            self.assertFalse(audio.reusable_clip(Path("old.mp3"), "valid"))


if __name__ == "__main__":
    unittest.main()
