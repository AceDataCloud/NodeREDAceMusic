# Digital Human for Node-RED

<img src="https://cdn.acedata.cloud/uploads/1083534c-b49d-4242-899e-b0d9190dddbc" alt="" width="64" height="64">

Create talking videos from authorized media and retrieve the original task in Node-RED.

## Install

Search for `@acedatacloud/node-red-digitalhuman` in **Manage palette → Install**. You can also run `npm install @acedatacloud/node-red-digitalhuman` in your Node-RED user directory and restart Node-RED. Use Node.js 22 or later with Node-RED 4 or 5.

## Submit and check a task

1. Add the **Digital Human generate** or **Digital Human task** node. Configure an application token from [Ace Data Cloud Applications](https://platform.acedata.cloud/console/applications?utm_source=node-red&utm_medium=referral&utm_campaign=evergreen) with access to the relevant operation. Node-RED stores the raw token as a password credential outside the exported flow.
2. Send one source `image_url` or `video_url` and either driving `audio_url` or `text` with `voice_id`. Use a source face and audio you have permission to publish, or an authorized voice ID that already exists in your application. This node calls video synthesis and reads original video tasks.
3. The submit node sends one asynchronous operation that may use Credits. Save the original ID from its output. Check application history before repeating an uncertain submission.
4. Open **Import → Examples → @acedatacloud/node-red-digitalhuman** for a manual same-ID lookup. The first output carries a completed result. The second carries a pending task. Use Catch to handle errors.

[Public Digital Human API contract](https://docs.acedata.cloud/openapi/digitalhuman.json)
