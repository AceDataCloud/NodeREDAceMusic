# Luma for Node-RED

Generate or extend Luma videos and retrieve the original task in Node-RED.

## Install

In **Manage palette → Install**, search for `@acedatacloud/node-red-luma`. For manual installation, run `npm install @acedatacloud/node-red-luma` in your Node-RED user directory and restart it. Use Node.js 22 or later with Node-RED 4 or 5.

Add an [application token](https://platform.acedata.cloud/console/applications?utm_source=node-red&utm_medium=referral&utm_campaign=evergreen) scoped to the operations you use. Enter the raw token in the account node's password field.

## Use the node

1. Open **Import → Examples → @acedatacloud/node-red-luma** and import **Generate and check a Luma video**. Both Inject nodes start manually.
2. Set `msg.payload` to a [video request object](https://docs.acedata.cloud/openapi/luma.json). Deploy and click **Video prompt** once. **Luma generate** submits one asynchronous request and emits the original task ID as a string. Generation may use Credits.
3. Pass that ID to **Luma task**. Its first output carries a completed result with `msg.payload.result.video_url`. The second carries a pending task with `msg.payload.id` for another lookup. A Catch node receives failed tasks or request errors. Check the same ID in application history before repeating an uncertain submission.

Luma accepts text-to-video, optional first or last images, and extension by the previous `video_id` or `video_url`. The completed result includes `video_id` and `thumbnail_url` when returned.

## Source

The palette PNG is the published product artwork for [this service](https://cdn.acedata.cloud/ahjfwi.png). The [repository](https://github.com/AceDataCloud/NodeREDAceMusic) contains credential-free examples and local Node-RED tests.
