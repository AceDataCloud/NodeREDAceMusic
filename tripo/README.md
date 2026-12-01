# Tripo 3D for Node-RED

<img src="https://cdn.acedata2.cloud/tripo/catalog/tripo-icon-a80c573eb58a.png" alt="" width="64" height="64">

Generate 3D models from text or images and retrieve the original task in Node-RED.

## Install

Search for `@acedatacloud/node-red-tripo` in **Manage palette → Install**. You can also run `npm install @acedatacloud/node-red-tripo` in your Node-RED user directory and restart Node-RED. Use Node.js 22 or later with Node-RED 4 or 5.

## Submit and check a task

1. Add the **Tripo 3D generate** or **Tripo 3D task** node. Configure an application token from [Ace Data Cloud Applications](https://platform.acedata.cloud/console/applications?utm_source=node-red&utm_medium=referral&utm_campaign=evergreen) with access to the relevant operation. Node-RED stores the raw token as a password credential outside the exported flow.
2. Send `msg.payload` as an object with exactly one of `prompt`, `image_url`, or `image_urls`. For multiple views, provide front, left, back and right in order, and use `null` for omitted optional views. The generation node calls the production `generations` route. Each successful result contains a list of model URLs and formats in `msg.payload.result.models`.
3. The submit node sends one asynchronous operation that may use Credits. Save the original ID from its output. Check application history before repeating an uncertain submission.
4. Open **Import → Examples → @acedatacloud/node-red-tripo** for a manual same-ID lookup. The first output carries a completed result. The second carries a pending task. Use Catch to handle errors.

[Public Tripo 3D API contract](https://docs.acedata.cloud/openapi/tripo.json)
