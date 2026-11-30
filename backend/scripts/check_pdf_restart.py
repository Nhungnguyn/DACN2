"""Verify upload/download across two independent backend processes on a test DB.

Leaves its labelled test account, subject and document in the TEST database for
review; does not delete rows. Storage is retained under .test-artifacts.
"""

import hashlib
import io
import json
import os
import secrets
import socket
import subprocess
import sys
import time
from pathlib import Path
from urllib.error import URLError
from urllib.request import ProxyHandler, Request, build_opener
from uuid import uuid4

BACKEND = Path(__file__).resolve().parents[1]
sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, str(BACKEND))

from testing.database import (
    TestDatabaseSafetyError,
    assert_supported_test_schema,
    create_test_engine,
    test_database_url,
)


def main() -> int:
    try:
        test_database_url()
    except TestDatabaseSafetyError as error:
        print(str(error))
        return 2
    engine = create_test_engine()
    try:
        with engine.connect() as connection:
            assert_supported_test_schema(connection)
    except Exception as error:
        print("NOT TESTED: test connection failed:", type(error).__name__)
        return 2
    finally:
        engine.dispose()

    from pypdf import PdfWriter
    from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

    writer = PdfWriter()
    page = writer.add_blank_page(width=612, height=792)
    page[NameObject("/Resources")] = DictionaryObject({NameObject("/Font"): DictionaryObject({NameObject("/F1"): DictionaryObject({NameObject("/Type"): NameObject("/Font"), NameObject("/Subtype"): NameObject("/Type1"), NameObject("/BaseFont"): NameObject("/Helvetica")})})})
    stream = DecodedStreamObject()
    stream.set_data(b"BT /F1 12 Tf 72 720 Td (StudyAI durable storage restart test.) Tj ET")
    page[NameObject("/Contents")] = writer._add_object(stream)
    output = io.BytesIO()
    writer.write(output)
    pdf = output.getvalue()
    run = BACKEND / ".test-artifacts" / f"restart-{uuid4().hex}"
    run.mkdir(parents=True)
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
    base = f"http://127.0.0.1:{port}"
    opener = build_opener(ProxyHandler({}))
    env = {**os.environ, "STUDYAI_PERSISTENCE_TEST": "1", "STUDYAI_PERSISTENCE_STORAGE": str(run / "storage"),
        "STUDYAI_PERSISTENCE_PORT": str(port), "JWT_SECRET_KEY": secrets.token_urlsafe(48)}
    process = None

    def start():
        child = subprocess.Popen([sys.executable, "scripts/persistence_test_server.py"], cwd=BACKEND, env=env,
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0)
        deadline = time.monotonic() + 20
        while time.monotonic() < deadline:
            if child.poll() is not None:
                raise RuntimeError("Test backend exited before startup")
            try:
                with opener.open(base + "/health", timeout=1) as response:
                    if response.status == 200:
                        return child
            except (URLError, TimeoutError):
                time.sleep(0.2)
        child.terminate()
        child.wait(timeout=5)
        raise TimeoutError("Test backend did not start")

    def stop(child):
        if child is not None and child.poll() is None:
            child.terminate()
            try:
                child.wait(timeout=5)
            except subprocess.TimeoutExpired:
                child.kill()
                child.wait(timeout=5)

    def request(path, method="GET", body=None, token=None, raw=None, content_type=None):
        headers = {"Content-Type": content_type or "application/json"}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        data = raw if raw is not None else json.dumps(body).encode() if body is not None else None
        with opener.open(Request(base + path, data=data, headers=headers, method=method), timeout=90) as response:
            return response.read() if content_type == "application/pdf" else json.load(response)

    try:
        process = start()
        email = f"restart-{uuid4().hex}@example.com"
        password = secrets.token_urlsafe(24)
        auth = request("/auth/register", "POST", {"display_name": "PDF restart test - dedicated database only", "email": email, "password": password})
        token = auth["access_token"]
        subject = request("/subjects", "POST", {"name": "Restart persistence verification"}, token)
        boundary = "studyai-" + uuid4().hex
        multipart = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"restart.pdf\"\r\nContent-Type: application/pdf\r\n\r\n".encode() + pdf + f"\r\n--{boundary}--\r\n".encode())
        document = request(f"/subjects/{subject['id']}/documents", "POST", token=token, raw=multipart, content_type=f"multipart/form-data; boundary={boundary}")
        assert document["status"] == "ready"
        first = request(f"/documents/{document['id']}/file", token=token, content_type="application/pdf")
        assert hashlib.sha256(first).digest() == hashlib.sha256(pdf).digest()
        stop(process)
        process = start()
        auth = request("/auth/login", "POST", {"email": email, "password": password})
        token = auth["access_token"]
        restored = request(f"/documents/{document['id']}", token=token)
        second = request(f"/documents/{document['id']}/file", token=token, content_type="application/pdf")
        chunks = request(f"/documents/{document['id']}/chunks", token=token)
        assert restored["id"] == document["id"] and chunks
        assert hashlib.sha256(second).digest() == hashlib.sha256(pdf).digest()
        (run / "result.json").write_text(json.dumps({"status": "PASS", "subject_id": subject["id"], "document_id": document["id"], "same_bytes_after_restart": True}), encoding="utf-8")
        print("PASS: uploaded PDF, committed metadata, restarted backend process, logged in again and downloaded identical bytes.")
        print("Test rows/files retained for review; no rows deleted. Artifacts:", run.relative_to(BACKEND))
        return 0
    except Exception as error:
        print("Restart verification failed:", type(error).__name__)
        return 1
    finally:
        stop(process)


if __name__ == "__main__":
    raise SystemExit(main())
