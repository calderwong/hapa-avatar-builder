import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { buildProvisionalLyricTiming, createEchoSongIngestService } from "../server/echo-song-ingest.mjs";

test("provisional timing is monotonic, bounded, and explicitly unmatched", () => {
  const rows = buildProvisionalLyricTiming("First short line\nA longer second line here\n\nFinal line", 30);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].section_id, rows[1].section_id);
  assert.notEqual(rows[1].section_id, rows[2].section_id);
  assert.ok(rows[0].start >= 0 && rows.at(-1).end <= 30);
  for (let index = 0; index < rows.length; index += 1) {
    assert.ok(rows[index].end > rows[index].start);
    if (index) assert.ok(rows[index].start >= rows[index - 1].end);
    assert.ok(rows[index].words.every((word) => word.matched === false));
  }
});

test("inspect and register add one idempotent song with source, timing, references, prompts, and stems", () => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "echo-song-ingest-test-"));
  const root = path.join(temporary, "builder");
  const sourceDir = path.join(temporary, "source");
  const runtimeRoot = path.join(temporary, "runtime");
  fs.mkdirSync(path.join(root, "data", "backups"), { recursive: true });
  fs.mkdirSync(sourceDir, { recursive: true });
  fs.writeFileSync(path.join(sourceDir, "Pilot.wav"), "wav");
  fs.writeFileSync(path.join(sourceDir, "Pilot.mp3"), "mp3");
  fs.writeFileSync(path.join(sourceDir, "Pilot Stems.zip"), "zip");
  fs.writeFileSync(path.join(root, "data", "hapa-songs-store.json"), JSON.stringify({ schemaVersion: "test", songs: [{ id: "old", trackNumber: 4, lyrics: { text: "old" }, stems: [] }], audit: {} }));
  fs.writeFileSync(path.join(root, "data", "dear-papa-songbook.json"), JSON.stringify({ schemaVersion: "test", songCards: [{ id: "old", trackNumber: 4, lyrics: { text: "old" } }], summary: {} }));
  const exec = (command) => {
    if (command === "unzip") return "Pilot (Vocals).wav\nPilot (Drums).wav\nPilot (Vocals).mp3\n";
    if (command === "ffprobe") return JSON.stringify({ streams: [{ codec_type: "audio", codec_name: "pcm_s16le", sample_rate: "48000", channels: 2 }], format: { duration: "42", tags: { title: "Pilot", comment: "id=891fb5e0-116d-4c18-889b-3aa514d7f971", "lyrics-eng": "Line one\nLine two" } } });
    throw new Error(`unexpected command ${command}`);
  };
  const spawn = (_command, _args, options) => {
    fs.writeSync(options.stdio[1], Buffer.from("stem"));
    return { status: 0, stderr: "" };
  };
  const service = createEchoSongIngestService({ root, runtimeRoot, exec, spawn, now: () => new Date("2026-09-16T00:00:00.000Z") });
  const inspected = service.inspect({
    sourceDir,
    songUrl: "https://suno.com/song/891fb5e0-116d-4c18-889b-3aa514d7f971",
    title: "Pilot",
    style: "spoken word, 92 BPM",
    references: [{ title: "A reference", body: "A bounded interpretation." }],
    imagePrompts: [{ referenceTitle: "A reference", generationPrompt: "Create one original full-bleed vertical card with no text." }],
  });
  assert.equal(inspected.song.trackNumber, 5);
  assert.equal(inspected.source.files.stemsZip.entries.length, 3);
  const registered = service.register(inspected.runId);
  assert.equal(registered.state, "registered");
  assert.equal(registered.outputs.stemCount, 2);
  assert.equal(registered.stages.find((stage) => stage.id === "images").status, "ready");
  const store = JSON.parse(fs.readFileSync(path.join(root, "data", "hapa-songs-store.json"), "utf8"));
  const song = store.songs.find((row) => row.title === "Pilot");
  assert.equal(store.songs.length, 2);
  assert.equal(song.stems.length, 2);
  assert.equal(song.knowledge.referenceImagePrompts.length, 1);
  assert.equal(song.lyricTimingSource.quality.qualityStatus, "provisional-needs-forced-alignment");
  service.register(inspected.runId);
  const after = JSON.parse(fs.readFileSync(path.join(root, "data", "hapa-songs-store.json"), "utf8"));
  assert.equal(after.songs.length, 2);
  for (const [completed, failed, expected] of [[0, 2, "failed"], [1, 1, "failed"], [1, 0, "queued"], [2, 0, "complete"]]) {
    const recorded = service.recordImageRun(inspected.runId, { runId: "immutable-image-run", counts: { total: 2, completed, failed } });
    assert.equal(recorded.stages.find((stage) => stage.id === "images").status, expected);
    assert.equal(recorded.stages.find((stage) => stage.id === "loops").status, expected === "complete" ? "ready" : "waiting");
    assert.equal(service.get(inspected.runId).outputs.imageRun.counts.failed, failed);
  }
  fs.rmSync(temporary, { recursive: true, force: true });
});

test("audio-only intake selects a single recording and preserves missing text and timing", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "echo-audio-only-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const data = path.join(root, "data");
  fs.mkdirSync(data);
  const songs = path.join(data, "hapa-songs-store.json");
  const book = path.join(data, "dear-papa-songbook.json");
  fs.writeFileSync(songs, '{"songs":[]}');
  fs.writeFileSync(book, '{"songCards":[]}');
  for (const name of ["B.wav", "B.mp3", "B Stems.zip", "A.wav", "A.mp3", "A.zip"]) fs.writeFileSync(path.join(root, name), name);
  const id = "891fb5e0-116d-4c18-889b-3aa514d7f971";
  let wrong = true;
  const service = createEchoSongIngestService({
    root, runtimeRoot: path.join(root, "runs"),
    exec: (cmd, args) => cmd === "unzip" ? "0 Strings.wav\n1 Brass.wav\n" : JSON.stringify({
      format: {duration: "31", tags: {title: "B", comment: wrong && args.at(-1).endsWith("mp3") ? "missing" : id}},
    }),
    spawn: (_, args, options) => { fs.writeSync(options.stdio[1], args.at(-1)); return {status: 0}; },
  });
  const packet = {sourceDir: root, sourceBase: "B", registrationMode: "audio-only"};
  assert.throws(() => service.inspect({...packet, registrationMode: ""}), /lyrics/);
  assert.throws(() => service.inspect(packet), /master IDs/);
  wrong = false;
  assert.throws(() => service.inspect({...packet, lyrics: "Supplied line"}), /retain the written text/);
  const run = service.inspect(packet);
  assert.equal(run.source.files.wav.path, path.join(root, "B.wav"));
  assert.equal(run.source.files.stemsZip.path, path.join(root, "B Stems.zip"));
  fs.writeFileSync(book, '{"songCards":[{"trackNumber":1}]}');
  assert.throws(() => service.register(run.runId), /cannot replace/);
  fs.writeFileSync(book, '{"songCards":[]}');
  fs.writeFileSync(path.join(root, "B.wav"), "changed");
  assert.throws(() => service.register(run.runId), /Source changed/);
  fs.writeFileSync(path.join(root, "B.wav"), "B.wav");
  const result = service.register(run.runId);
  assert.equal(result.outputs.stemCount, 2);
  assert.equal(result.stages.find(stage => stage.id === "director").status, "waiting");
  assert.equal(service.inspect(packet).state, "registered");
  service.register(run.runId);
  const saved = JSON.parse(fs.readFileSync(songs)).songs;
  assert.equal(saved.length, 1);
  assert.equal(saved[0].lyrics.status, "not_found");
  assert.equal(saved[0].attribution.rightsStatus, "unreviewed");
  assert.deepEqual(saved[0].lyricTimings, []);
  assert.equal(JSON.parse(fs.readFileSync(book)).songCards[0].lyrics.timingConfidence, null);
  assert.equal(fs.readFileSync(path.join(result.custody.backupRoot, "hapa-songs-store.json"), "utf8"), '{"songs":[]}');
});
