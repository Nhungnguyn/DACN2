// HTTP client tests with a local fixture server only: no Neon, production API or real tokens.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import ts from "typescript";

let server;
let request;
let library;
let uploadLocalFile;
let seenAuthorization;
let seenUrl;
let nativeUploadRequest;
let fixtureUrl;
const samplePdf = Buffer.from("%PDF-1.7\nclient transport fixture only\n%%EOF");

before(async () => {
  server = createServer(async (req, res) => {
    seenAuthorization = req.headers.authorization;
    seenUrl = req.url;
    if (req.url === "/pdf" || req.url === "/documents/fixture-document/file?page=2") {
      res.writeHead(200, { "Content-Type": "application/pdf" }).end(samplePdf);
    } else if (req.url === "/expired") {
      res.writeHead(401, { "Content-Type": "application/json" }).end(JSON.stringify({ detail: "Phiên đăng nhập đã hết hạn." }));
    } else if (req.url === "/slow-body") {
      res.writeHead(200, { "Content-Type": "application/pdf" });
      res.write(samplePdf.subarray(0, 5));
      setTimeout(() => res.end(samplePdf.subarray(5)), 250);
    } else if (req.url === "/not-pdf") {
      res.writeHead(200, { "Content-Type": "text/html" }).end("not a PDF");
    } else if (req.url === "/upload") {
      const parts = [];
      for await (const block of req) parts.push(block);
      const body = Buffer.concat(parts).toString();
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
        multipart: req.headers["content-type"]?.startsWith("multipart/form-data; boundary="),
        containsFile: body.includes("lecture.pdf") && body.includes("%PDF-"),
      }));
    } else res.writeHead(404).end();
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  fixtureUrl = url;
  const source = await readFile(new URL("../src/services/api.ts", import.meta.url), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const context = vm.createContext({ process: { env: { EXPO_PUBLIC_WEB_API_URL: url } }, fetch, AbortController, setTimeout, clearTimeout });
  const fileSystemModule = new vm.SyntheticModule(["Directory", "File", "Paths", "UploadType"], function () {
    class MockDirectory {
      constructor(...parts) { this.name = String(parts.at(-1)); this.exists = false; }
      create() { this.exists = true; }
      delete() { this.exists = false; }
    }
    class MockFile {
      constructor(...parts) {
        this.uri = String(parts.at(-1));
        this.name = this.uri.split("/").at(-1);
        this.exists = false;
      }
      async copy(destination) { destination.exists = true; }
      async upload(url, options) {
        nativeUploadRequest = { url, name: this.name, options };
        return { status: 201, body: JSON.stringify({ id: "native-upload" }) };
      }
      delete() { this.exists = false; }
    }
    this.setExport("Directory", MockDirectory);
    this.setExport("File", MockFile);
    this.setExport("Paths", { cache: "cache" });
    this.setExport("UploadType", { MULTIPART: 1 });
  }, { context });
  const module = new vm.SourceTextModule(code, {
    context,
    importModuleDynamically: async specifier => {
      assert.equal(specifier, "expo-file-system");
      if (fileSystemModule.status === "unlinked") await fileSystemModule.link(() => {});
      if (fileSystemModule.status === "linked") await fileSystemModule.evaluate();
      return fileSystemModule;
    },
  });
  await module.link(specifier => {
    assert.equal(specifier, "react-native");
    return new vm.SyntheticModule(["Platform"], function () { this.setExport("Platform", { OS: "web" }); }, { context });
  });
  await module.evaluate();
  request = module.namespace.request;
  uploadLocalFile = module.namespace.uploadLocalFile;
  const librarySource = await readFile(new URL("../src/services/library.ts", import.meta.url), "utf8");
  const libraryModule = new vm.SourceTextModule(ts.transpileModule(librarySource, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText, { context });
  await libraryModule.link(specifier => {
    if (specifier === "./api") return module;
    assert.equal(specifier, "react-native");
    return new vm.SyntheticModule(["Platform"], function () {
      this.setExport("Platform", { OS: "web" });
    }, { context });
  });
  await libraryModule.evaluate();
  library = libraryModule.namespace.libraryApi;
});

after(async () => { if (server) await new Promise(resolve => server.close(resolve)); });

test("protected PDF uses Authorization and preserves binary bytes", async () => {
  const result = await request("/pdf", { method: "GET", accessToken: "test-token-only", responseType: "arrayBuffer" });
  assert.equal(seenAuthorization, "Bearer test-token-only");
  assert.deepEqual(Buffer.from(result), samplePdf);
});

test("citation requests the exact source page and keeps JWT out of its URL", async () => {
  const result = await library.pdf("test-token-only", "fixture-document", 2);
  assert.equal(seenUrl, "/documents/fixture-document/file?page=2");
  assert.equal(seenAuthorization, "Bearer test-token-only");
  assert.deepEqual(Buffer.from(result), samplePdf);
});

test("401 remains ApiError so existing auth client can refresh", async () => {
  await assert.rejects(request("/expired", { method: "GET", responseType: "arrayBuffer" }), error => error.name === "ApiError" && error.status === 401);
});

test("PDF timeout covers response body, not just headers", async () => {
  await assert.rejects(request("/slow-body", { method: "GET", responseType: "arrayBuffer", timeoutMs: 40 }), error => error.message.includes("quá thời gian"));
});

test("unexpected HTML cannot be treated as PDF", async () => {
  await assert.rejects(request("/not-pdf", { method: "GET", responseType: "arrayBuffer" }), error => error.name === "ApiError" && error.status === 502);
});

test("multipart upload lets fetch add its boundary", async () => {
  const form = new FormData();
  form.append("file", new Blob([samplePdf], { type: "application/pdf" }), "lecture.pdf");
  const result = await request("/upload", { method: "POST", form, accessToken: "test-token-only" });
  assert.equal(result.multipart, true);
  assert.equal(result.containsFile, true);
});

test("native PDF upload uses Expo's multipart file transport and authorization header", async () => {
  const result = await uploadLocalFile("/subjects/subject-1/documents", {
    uri: "file:///cache/source.pdf",
    name: "lecture.pdf",
    mimeType: "application/pdf",
    accessToken: "test-token-only",
  });
  assert.equal(result.id, "native-upload");
  assert.equal(nativeUploadRequest.url, `${fixtureUrl}/subjects/subject-1/documents`);
  assert.equal(nativeUploadRequest.name, "lecture.pdf");
  assert.equal(nativeUploadRequest.options.uploadType, 1);
  assert.equal(nativeUploadRequest.options.fieldName, "file");
  assert.equal(nativeUploadRequest.options.headers.Authorization, "Bearer test-token-only");
});
