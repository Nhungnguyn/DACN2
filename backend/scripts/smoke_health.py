"""Khởi động Uvicorn tạm thời, kiểm tra HTTP thật rồi dừng đúng tiến trình đó."""

import json
import socket
import subprocess
import sys
import time
from pathlib import Path
from urllib.error import URLError
from urllib.request import ProxyHandler, build_opener


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
    process = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "app.main:app",
         "--host", "127.0.0.1", "--port", str(port)],
        cwd=root,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    opener = build_opener(ProxyHandler({}))
    deadline = time.monotonic() + 20
    try:
        while time.monotonic() < deadline:
            if process.poll() is not None:
                raise RuntimeError(f"Uvicorn exited: {process.communicate()[0]}")
            try:
                with opener.open(f"http://127.0.0.1:{port}/health", timeout=1) as response:
                    body = json.load(response)
                    assert response.status == 200
                    assert body == {
                        "status": "ok", "service": "study-assistant-api", "version": "0.1.0"
                    }, body
                    print(f"HTTP {response.status}: {json.dumps(body)}")
                    return
            except (URLError, TimeoutError):
                time.sleep(0.2)
        raise TimeoutError("Uvicorn did not respond within 20 seconds")
    finally:
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=5)
        if process.stdout is not None:
            process.stdout.close()


if __name__ == "__main__":
    main()
