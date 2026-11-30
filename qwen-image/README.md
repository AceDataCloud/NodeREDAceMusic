# Qwen Image for Node-RED

Generate or edit Qwen Image images and retrieve their original tasks in Node-RED.

## Install

In **Manage palette → Install**, search for `@acedatacloud/node-red-qwen-image`. For manual installation, run `npm install @acedatacloud/node-red-qwen-image` in your Node-RED user directory and restart it. Use Node.js 22 or later with Node-RED 4 or 5.

## Submit and retrieve a task

1. Open **Import → Examples → @acedatacloud/node-red-qwen-image** and import **Generate and check a Qwen Image image**. Both Inject nodes start manually.
2. Add an [application token](https://platform.acedata.cloud/console/applications?utm_source=node-red&utm_medium=referral&utm_campaign=evergreen) with access to Qwen Image generation and editing, and Qwen Image task retrieval. Enter the token in the account node's password field without the `Bearer` prefix.
3. Set `msg.payload` to a [request object](https://docs.acedata.cloud/openapi/qwen-image.json). Deploy and click the sample prompt or text Inject once. **Qwen Image generate** sends one asynchronous submission and may spend Credits. It emits the original task ID as a string.
4. Pass that ID to **Qwen Image task**. Its first output carries a completed result. The second carries a pending task with `msg.payload.id` for another lookup. A Catch node receives failed tasks or request errors. Use the same ID from application history if a submission result is uncertain.

For an edit, add `image_urls` to the request with up to three input image URLs. Qwen uses `*` between output dimensions, such as `1024*1024`.

A successful lookup has image URLs in `msg.payload.result.images`. Connect the corresponding output to your next node.

## Source

The nodes can be installed alongside the other Ace Data Cloud packages. The [repository](https://github.com/AceDataCloud/NodeREDAceMusic) contains credential-free examples and local Node-RED tests.
