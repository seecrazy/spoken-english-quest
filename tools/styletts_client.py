"""Client for the Gradio synthesize endpoint on the local StyleTTS2 service."""
import json
import re
from urllib.parse import quote, urlsplit, urlunsplit
from urllib.request import ProxyHandler, Request, build_opener


class StyleTTS:
    OPTIONS = (5, 1.0, 0.3, 0.7)

    def __init__(self, address):
        self.address = address.rstrip('/')
        self.origin = urlsplit(self.address)
        self.opener = build_opener(ProxyHandler({}))
        with self.opener.open(f'{self.address}/config', timeout=10) as response:
            config = json.load(response)
        endpoint = next(item for item in config['dependencies'] if item['api_name'] == 'synthesize')
        self.prefix = config.get('api_prefix', '/gradio_api')
        self.endpoint = f'{self.address}{self.prefix}/call/synthesize'
        components = {item['id']: item['props'] for item in config['components']}
        if len(endpoint['inputs']) != 9:
            raise RuntimeError('Unexpected StyleTTS2 synthesize input list.')
        self.presets = {value for _, value in components[endpoint['inputs'][2]]['choices']}

    def synthesize(self, text, preset, speed, seed):
        data = [text, None, preset, speed, *self.OPTIONS, seed]
        request = Request(self.endpoint, data=json.dumps({'data': data}).encode('utf-8'),
                          headers={'Content-Type': 'application/json'})
        with self.opener.open(request, timeout=15) as response:
            event_id = json.load(response)['event_id']
        if not re.fullmatch(r'[A-Za-z0-9_-]+', event_id):
            raise RuntimeError('StyleTTS2 returned an invalid job ID.')
        with self.opener.open(f'{self.endpoint}/{event_id}', timeout=90) as response:
            event = ''
            for raw in response:
                line = raw.decode('utf-8').strip()
                if line.startswith('event: '):
                    event = line[7:]
                elif line.startswith('data: ') and event == 'complete':
                    audio, status = json.loads(line[6:])
                    if not audio:
                        raise RuntimeError(f'StyleTTS2 did not produce audio: {status}')
                    return self.download(audio['url'])
                elif line.startswith('data: ') and event == 'error':
                    raise RuntimeError(f'StyleTTS2 synthesis failed: {line[6:]}')
        raise RuntimeError('StyleTTS2 closed the job before supplying audio.')

    def download(self, location):
        url = urlsplit(location)
        if ((url.scheme, url.netloc) != (self.origin.scheme, self.origin.netloc)
                or not url.path.startswith(f'{self.origin.path}{self.prefix}/file=')):
            raise RuntimeError('StyleTTS2 returned an unexpected download location.')
        address = urlunsplit(url._replace(path=quote(url.path, safe='/:=%')))
        with self.opener.open(address, timeout=15) as response:
            wave = response.read()
        if not wave.startswith(b'RIFF') or wave[8:12] != b'WAVE':
            raise RuntimeError('StyleTTS2 returned a file that is not WAV.')
        return wave
