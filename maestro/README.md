# Maestro for Node-RED

<img src="https://cdn.acedata.cloud/uploads/c05acf25-8990-4004-9a29-6fa6865ed66f" alt="" width="64" height="64">

Produce, edit, remix, or extend videos from a production brief and look up their original tasks in Node-RED.

## Install

Search for `@acedatacloud/node-red-maestro` in **Manage palette → Install**. You can also install it with `npm install @acedatacloud/node-red-maestro` in your Node-RED user directory and restart it. Use Node.js 22 or later with Node-RED 4 or 5.

Configure a raw [Ace Data Cloud application token](https://platform.acedata.cloud/console/applications?utm_source=node-red&utm_medium=referral&utm_campaign=evergreen) scoped to the operations used in your flow. Node-RED stores the token as a password credential outside the exported flow.

## Submit and check a production

1. Set `msg.payload` on **Maestro generate** to `{ "prompt": "Explain vector databases in 20 seconds for beginners.", "duration": 20, "langs": ["en"], "aspect": "16:9" }`. To edit, remix, or extend, pass the desired `action` and the production's `ref_task_id`. The API reference lists supported inputs such as `file_urls`, `scenario`, and `style`.
2. Save the original task ID emitted as a string. Each input sends one submission that may use Credits. Check application history before repeating an uncertain submission.
3. Pass the original ID to **Maestro task**, or import **Check an existing Maestro task** and use an ID from application history. The first output carries final videos in `msg.payload.result.variants` and an optional `msg.payload.result.project_url`. The second carries pipeline state and available progress. Use its `msg.payload.id` for another lookup.

Route failed tasks and request errors through a Catch node. Each lookup sends one request using the same task ID.

[Public Maestro API contract](https://docs.acedata.cloud/openapi/maestro.json)
