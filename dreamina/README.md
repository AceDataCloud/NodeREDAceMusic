# Dreamina for Node-RED

<img src="https://cdn.acedata.cloud/cbe3ae254e.png" alt="" width="64" height="64">

Create a lip-synced video from a photo and audio, then look up its original task in Node-RED.

## Install

Search for `@acedatacloud/node-red-dreamina` in **Manage palette → Install**. You can also install it with `npm install @acedatacloud/node-red-dreamina` in your Node-RED user directory and restart it. Use Node.js 22 or later with Node-RED 4 or 5.

Configure a raw [Ace Data Cloud application token](https://platform.acedata.cloud/console/applications?utm_source=node-red&utm_medium=referral&utm_campaign=evergreen) scoped to the operations used in your flow. Node-RED stores the token as a password credential outside the exported flow.

## Generate and check a video

1. Set `msg.payload` on **Dreamina generate** to `{ "image_url": "https://example.com/photo.jpg", "audio_url": "https://example.com/voice.wav" }`. Use a photo and audio you have permission to use. Optional `prompt` and `mask_url` fields are documented in the API reference.
2. Save the original task ID emitted as a string. Each input sends one asynchronous submission that may use Credits. Check application history before repeating an uncertain submission.
3. Pass the original ID to **Dreamina task**. You can also import the **Check an existing Dreamina task** example and set an ID from application history. The first output carries a completed video at `msg.payload.result.video_url`. The second carries a pending or temporarily unavailable task with `msg.payload.id` for another lookup.

Route request failures and failed tasks through a Catch node. Each lookup sends one request using the same task ID.

[Public Dreamina API contract](https://docs.acedata.cloud/openapi/dreamina.json)
