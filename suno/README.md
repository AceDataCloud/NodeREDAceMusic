# Suno for Node-RED

![Suno](https://raw.githubusercontent.com/AceDataCloud/NodeREDAceMusic/main/suno/nodes/icons/suno.png)

Generate lyrics, submit Suno audio jobs, export WAV or MIDI data, and retrieve results with separate nodes. Install this package on its own or alongside the Ace media collection.

## Install

Use Node.js 22+ and Node-RED 4+. In **Manage palette → Install**, search for `@acedatacloud/node-red-suno`. You can also install it in your Node-RED user directory and restart the editor.

```sh
npm install @acedatacloud/node-red-suno
```

## Submit a Suno job

1. Add **Suno generate**. Create a Suno account configuration with an [Ace Data Cloud application token](https://platform.acedata.cloud/console/applications?utm_source=github&utm_medium=referral&utm_campaign=evergreen) that has Suno access.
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

## Export WAV or MIDI

Import **Examples → @acedatacloud/node-red-suno → Export WAV**, or add **Suno export** and select your Suno account. Send one request for an existing song's audio ID:

```json
{"format":"wav","audio_id":"your-audio-id"}
```

Use `midi` for MIDI note data; the result is not necessarily a downloadable MIDI file. The [MIDI integration guide](https://platform.acedata.cloud/documents/d0557c7c-b518-4c42-b482-cc84d62b208b) describes which audio ID to use. An optional `callback_url` may be included. The node makes one asynchronous request and outputs the accepted task ID as a string, so it can connect directly to **Suno task**. Export requests can use credits. They are never automatically retried; after a timeout, check application history before submitting again.

## Look up an existing task

Import **Examples → @acedatacloud/node-red-suno → Check an existing Suno task**. Configure your account and paste an existing task ID into the Inject node's string payload. The example performs one lookup and does not submit a generation job.

The first output carries a successful terminal task and its playable tracks. The second output carries progress, previews, or a terminal response without playable audio, such as a WAV, MIDI or lyric result. Both outputs preserve other message properties and set `msg.payload` to `{ id, state, tracks }`. A track includes its ID, title, HTTPS `url`, state, and duration when available. The original endpoint response is available as `msg.sunoResponse` on either output, or `null` until available: for example, `msg.sunoResponse.data[0].file_url` for WAV and `msg.sunoResponse.data` for MIDI notes or lyric candidates. The original request is not copied into this field. Check `state` before scheduling another lookup. To look up the same task again, put `msg.payload.id` back into `msg.payload`.

Request errors, unknown task IDs, mismatched IDs, and failed tasks reach Node-RED's Catch node. Keep task IDs and private audio links in your own flows.
