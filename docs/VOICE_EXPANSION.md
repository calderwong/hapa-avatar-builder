# Additional local voices — November 2026

Prototype integration. Builder owns Voice Cards, permission checks, Avatar
attachment and the browser; upstream projects own their model/runtime behavior.
Existing OmniVoice captures, scripts and defaults remain supported.

## Talk with an Avatar using Haru4B

Use the focused `/voice.html?avatar=red-reaper` conversation page on the same
local Builder. It reuses the canonical saved Voice Cards, session authentication
and attachment; it does not load the media workspace or Overcard integrations.
Alternatively open the full Builder, select an Avatar and open **Voice & Scripts**.
Choose an active, custody-verified saved voice in **Talk with … · Haru4B**.
Set the persona/language and optional opening speech, click **Attach voice to
Haru**, then **Start conversation**. The browser microphone listens while audio
plays. **Stop conversation**, changing Avatar or closing the panel releases
the microphone and session. Headphones help avoid speaker echo.

The separate local service is `hapa_drama_node.haru_service` in Hapa Drama.
It uses the upstream Apple Silicon MLX Haru runtime, a locally installed
checkpoint and a private service credential. Configure ignored
`data/avatar-voices/realtime-provider.json`:

```json
{"url":"http://127.0.0.1:18769","tokenFile":"/absolute/private/haru-token"}
```

No model is installed or downloaded by Builder. The browser never receives
the service credential or reference path. Attachment is saved separately in
`conversation-bindings.json`, bounded to 1 MiB with one previous generation;
reference audio stays at its existing owner, pinned by SHA-256. Only an active,
permitted voice can start; permission/deletion is rechecked on every frame.

One session and one frame in flight are permitted. PCM is mono float32, 24 kHz,
3200 samples / 133 ms per frame. Microphone queues stop at three waiting frames
instead of accumulating delay. Sessions expire after 30 seconds idle and are
limited to ten minutes. Session/model state is not durable; restart starts a new
conversation with the saved attachment. Live audio and generated text are not
written to a conversation archive. The on-screen text is model output, not a
verified transcript of the human.

Haru is full-duplex speech-to-speech, not a scripted TTS engine or a guaranteed
instruction-following assistant. Nine character-card language templates are
available; only English was exercised here. No tool execution is granted by
the persona. This panel does not yet animate a mouth or stream into Godot.

## Synthesize with Zonos3 Mini

Select **Zonos3 Mini · local voice cloning** under **Scripts for Avatar Clips**,
choose a saved Voice Card and generate a script. The existing queue, cancel,
source-revocation checks and player bundle exports apply. Automatic starter
clips and existing callers keep OmniVoice unless explicitly selecting Zonos.

Configure ignored `data/avatar-voices/zonos3-provider.json` with the same shape
as above, pointing to the shared authenticated Zyphra service on loopback 1919.
Zonos is TTS, not full-duplex conversation. This adapter uses native v2 reference
embedding cloning and returns WAV at 44.1 kHz; native streaming exists upstream,
but Builder's current clip queue returns completed clips. Output is capped at
450 codec frames (30 seconds) and 24 MiB. Split longer scripts into short clips.
No silent fallback occurs if the explicitly selected engine fails.

## API and CLI

Existing authenticated `/api/avatar-voices/:avatarId` adds `providers` and
`conversation` discovery. POST actions:

| Action | Body |
|---|---|
| `conversation-bind` | `provider:"haru4b"`, `voiceCardId`, optional `persona`, `language`, `speakFirst` |
| `conversation-start` | `{}`; returns opaque `sessionId`, initial frame and capabilities |
| `conversation-frame` | `sessionId`, zero-based ordered `sequence`, base64 float32 `audio` |
| `conversation-stop` | `sessionId`; safe to repeat after closure |
| `generate` / `speak` | Existing fields plus optional `provider:"zonos3-mini"`, `providerOptions` |

Zonos `providerOptions`: native `language`, `seed`, `controls`, `control_spans`,
`speaker_mode`, `accent`, `accent_strength`. Availability depends on the
companions installed in the upstream service; unsupported options fail there.
The installed minimal profile has embedding cloning and steering, not raw
reference encoders or accent adapters.

`node cli/avatar-voice.mjs ACTION AVATAR_ID INPUT.json` supports all four
conversation actions and the existing speech commands. `conversation-start`
does not require an input file. Credentials use `HAPA_AVATAR_TOKEN_FILE` or the
existing admin environment variable, never arguments. First-party browser
sessions use the existing HttpOnly bootstrap. Scoped utterance consumers can
discover/select speech providers but cannot attach voices or start microphone
conversations; their authority has not expanded.

## Observed verification

Red's existing permitted natural Voice Card was attached through the running
UI. A real microphone session displayed listening/speaking and model text;
Stop returned to ready. A separate paced prerecorded-input Haru test produced
14.4 seconds of audio: 107 frames, mean 46.7 ms, p95 93.9 ms, maximum 110.1 ms
per 133 ms frame after warm-up; no late frames in that test. Startup was 9.3 s.
These are one machine/run, not a latency guarantee or human voice-quality
approval. A real Zonos Drama adapter test produced 5.93 s of WAV in 1.69 s.

Focused checks cover identity isolation, restart-persistent attachments,
revocation, frame ordering, stop, consumer scope, native Zonos request shape,
and existing voice queue behavior. No voice similarity acceptance, multi-hour
conversation, language matrix or animated streaming qualification is claimed.

Sources: [Haru](https://github.com/higurashi-ai/Haru),
[Zonos3 Mini](https://github.com/Zyphra/ZONOS3-Mini).
