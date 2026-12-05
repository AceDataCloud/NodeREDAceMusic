# Suno for Node-RED

![Suno](https://raw.githubusercontent.com/AceDataCloud/NodeREDAceMusic/main/suno/nodes/icons/suno.png)

Generate lyrics, optimize styles, extract vocal segments, submit Suno audio jobs, upload references, retrieve timing, export MP3, WAV, MIDI or MP4, and retrieve results with separate nodes. Install this package on its own or alongside the Ace media collection.

## Install

Use Node.js 22+ and Node-RED 4+. In **Manage palette → Install**, search for `@acedatacloud/node-red-suno`. You can also install it in your Node-RED user directory and restart the editor.

```sh
npm install @acedatacloud/node-red-suno
```

## Submit a Suno job

Import **Examples → @acedatacloud/node-red-suno → Generate a song**, or add **Suno generate** to a flow.

1. Create a Suno account configuration with an [Ace Data Cloud application token](https://platform.acedata.cloud/console/applications?utm_source=github&utm_medium=referral&utm_campaign=evergreen) that has Suno access.
2. Send a request as `msg.payload`, such as the JSON below. The node sends one asynchronous request per input. Generation can incur charges.
3. Save the task ID returned in `msg.payload`. Use **Suno task** with the same account to check it. If a submission times out, check your application history before retrying.

```json
{
  "action": "generate",
  "model": "chirp-v6",
  "prompt": "A calm piano instrumental for a rainy afternoon",
  "instrumental": true
}
```

The [Suno request contract](https://docs.acedata.cloud/openapi/suno.json) lists the available model, action, and input fields. Choose the options for the job you want to submit.

## Generate lyrics

Import **Examples → @acedatacloud/node-red-suno → Generate lyrics**, or add **Suno lyrics** to a flow and select the same account configuration. Send a prompt string or an object such as:

```json
{"prompt":"A song about winter","model":"remi-v1"}
```

`model` may be `default` or `remi-v1`; an omitted model uses `default`. The node makes one synchronous request and returns the API response in `msg.payload`. Candidates are in `msg.payload.data`, including their lyric text and titles when provided. The request can use credits. A Catch node receives errors; after a timeout, check application history before retrying.

## Optimize a style

Import **Examples → @acedatacloud/node-red-suno → Optimize a style**, or add **Suno style** and select your account. Send a prompt string or `{"prompt":"acoustic folk, fingerpicked guitar"}`. The synchronous API response is in `msg.payload`; the optimized description is in `msg.payload.data.upsampled_tags`. The request can use credits and is never retried automatically. After a timeout, check application history before retrying. [Style guide](https://platform.acedata.cloud/documents/suno-style-integration)

## Extract a vocal segment

Import **Examples → @acedatacloud/node-red-suno → Extract a vocal segment**, or add **Suno vocal segment** and select your account. Use an existing audio ID that you have permission to process:

```json
{"audio_id":"your-audio-id","vocal_start":0,"vocal_end":10}
```

Times are seconds; `0 ≤ vocal_start < vocal_end`, and the segment must be shorter than 30 seconds. An optional HTTP or HTTPS `callback_url` may be supplied. The node sends one asynchronous request and outputs the original task ID as a string. Check that ID using **Suno task** with the same account. On completion, the VOX ID is in `msg.sunoResponse.data.id` and the temporary vocal audio URL may be in `msg.sunoResponse.data.vocal_audio_url`. Use the VOX ID with the original audio ID and time range when creating a singer style. Requests can use credits and are not retried automatically. [VOX guide](https://platform.acedata.cloud/documents/suno-vox-integration)

## Export MP3, WAV or MIDI

Import **Examples → @acedatacloud/node-red-suno → Export MP3** or **Export WAV**, or add **Suno export** and select your Suno account. Send one request for an existing song's audio ID:

```json
{"format":"wav","audio_id":"your-audio-id"}
```

Use `mp3` for MP3 or `midi` for MIDI note data; the MIDI API is in Beta and the result is not necessarily a downloadable MIDI file. The [MIDI integration guide](https://platform.acedata.cloud/documents/d0557c7c-b518-4c42-b482-cc84d62b208b) describes which audio ID to use. An optional `callback_url` may be included. The node makes one asynchronous request and outputs the accepted task ID as a string, so it can connect directly to **Suno task**. Export requests can use credits. They are never automatically retried; after a timeout, check application history before submitting again.

## Get an MP4 video

Import **Examples → @acedatacloud/node-red-suno → Get MP4 video**, or add **Suno MP4** and select your account. Send an existing audio ID as a string or `{"audio_id":"your-audio-id"}`. This endpoint returns its response directly: the video URL is in `msg.payload.data.video_url`, with task and trace IDs preserved when provided. It can use credits and is never retried automatically; after a timeout, check application history before retrying.

## Retrieve lyric timing

Import **Examples → @acedatacloud/node-red-suno → Get lyric timing**, or add **Suno timing**, select your account, and send an existing audio ID as a string or `{"audio_id":"your-audio-id"}`. The complete response is in `msg.payload`; word-level timings are in `msg.payload.data.aligned_words` when provided. Each request can use credits.

## Upload a reference audio

Import **Examples → @acedatacloud/node-red-suno → Upload reference audio**, or add **Suno upload**, select your account, and send a publicly accessible audio URL or an object such as `{"audio_url":"https://example.com/audio.mp3","mode":"standard"}`. Use audio you have the right to upload. Optional fields are `mode` (`standard` or `enhanced`), `name`, `persona_id`, and `callback_url`. A completed upload returns its ID in `msg.payload.data.audio_id`, which can be used in a later `upload_extend` or `upload_cover` request. When a callback is supplied, the API may instead return an accepted `msg.payload.task_id`; check that original task with **Suno task** and use `msg.sunoResponse.data.audio_id` after completion. Upload requests can use credits and are never retried automatically.

## Look up an existing task

Import **Examples → @acedatacloud/node-red-suno → Check an existing Suno task**. Configure your account and paste an existing task ID into the Inject node's string payload. The example performs one lookup and does not submit a generation job.

The first output carries a successful terminal task and its playable tracks. The second output carries progress, previews, or a terminal response without playable audio, such as an MP3, WAV, MIDI or lyric result. Both outputs preserve other message properties and set `msg.payload` to `{ id, state, tracks }`. A track includes its ID, title, HTTPS `url`, state, and duration when available. The original endpoint response is available as `msg.sunoResponse` on either output, or `null` until available: for example, `msg.sunoResponse.data[0].file_url` for MP3 or WAV and `msg.sunoResponse.data` for MIDI notes or lyric candidates. The original request is not copied into this field. Check `state` before scheduling another lookup. To look up the same task again, put `msg.payload.id` back into `msg.payload`.

Request errors, unknown task IDs, mismatched IDs, and failed tasks reach Node-RED's Catch node. Keep task IDs and private audio links in your own flows.
