import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class PreviewServer(ThreadingHTTPServer):
    # Cocos fetches independent sprite and voice assets in parallel.
    request_queue_size = 128


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Serve the built Speaking Quest web game.")
    parser.add_argument("--port", type=int, default=8179)
    args = parser.parse_args()
    output = Path(__file__).resolve().parents[1] / "build" / "web-mobile"
    if not (output / "index.html").is_file():
        raise SystemExit("Run npm run build:web first.")
    with PreviewServer(("127.0.0.1", args.port), partial(SimpleHTTPRequestHandler, directory=output)) as server:
        print(f"Speaking Quest preview is running at http://127.0.0.1:{server.server_port}/", flush=True)
        server.serve_forever()
