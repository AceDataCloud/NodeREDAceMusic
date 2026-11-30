# MiniMax H3 for Node-RED

Generate MiniMax H3 video from text or media references and retrieve the original task in Node-RED.

## Install

In **Manage palette → Install**, search for `@acedatacloud/node-red-minimax`. For manual installation, run `npm install @acedatacloud/node-red-minimax` in your Node-RED user directory and restart it. Use Node.js 22 or later with Node-RED 4 or 5.

Add an [application token](https://platform.acedata.cloud/console/applications?utm_source=node-red&utm_medium=referral&utm_campaign=evergreen) scoped to the operations you use. Enter the raw token in the account node's password field.

## Use the node

1. Open **Import → Examples → @acedatacloud/node-red-minimax** and import **Generate and check a MiniMax H3 video**. Both Inject nodes start manually.
2. Set `msg.payload` to a [video request object](https://docs.acedata.cloud/openapi/minimax.json). Deploy and click **Video prompt** once. **MiniMax H3 generate** submits one asynchronous request and emits the original task ID as a string. Generation may use Credits.
3. Pass that ID to **MiniMax H3 task**. Its first output carries a completed result with `msg.payload.result.video_url`. The second carries a pending task with `msg.payload.id` for another lookup. A Catch node receives failed tasks or request errors. Check the same ID in application history before repeating an uncertain submission.

MiniMax H3 accepts text, first or last frames, and image, video or audio references as described in the public OpenAPI. The submit node accepts the `MiniMax-H3` video model.

## Source

The palette PNG is the published product artwork for [this service](https://cdn.acedata.cloud/2440b75bb8.png). The [repository](https://github.com/AceDataCloud/NodeREDAceMusic) contains credential-free examples and local Node-RED tests.
