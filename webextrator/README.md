# WebExtrator for Node-RED

<img src="https://cdn.acedata.cloud/0442b4af2f.png" alt="" width="64" height="64">

Extract or render a public web page and retrieve the original task in Node-RED.

## Install

Search for `@acedatacloud/node-red-webextrator` in **Manage palette → Install**. You can also run `npm install @acedatacloud/node-red-webextrator` in your Node-RED user directory and restart Node-RED. Use Node.js 22 or later with Node-RED 4 or 5.

## Submit and check a task

1. Add the **WebExtrator generate** or **WebExtrator task** node. Configure an application token from [Ace Data Cloud Applications](https://platform.acedata.cloud/console/applications?utm_source=node-red&utm_medium=referral&utm_campaign=evergreen) with access to the relevant operation. Node-RED stores the raw token as a password credential outside the exported flow.
2. Send `msg.payload` as an object containing a public HTTPS `url` on a domain using the default HTTPS port. Use `operation: "render"` to receive HTML and plain text, or leave `operation` unset for reading-mode extraction. The extractor runs without LLM processing. The node accepts public page URLs and does not send browser cookies or custom request headers.
3. The submit node sends one asynchronous operation that may use Credits. Save the original ID from its output. Check application history before repeating an uncertain submission.
4. Open **Import → Examples → @acedatacloud/node-red-webextrator** for a manual same-ID lookup. The first output carries a completed result. The second carries a pending task. Use Catch to handle errors.

[Public WebExtrator API contract](https://docs.acedata.cloud/openapi/webextrator.json)
