# Grok Chat for Node-RED

<img src="https://cdn.acedata.cloud/p1ge98.png" alt="" width="64" height="64">

Call Ace Data Cloud Grok Chat Completions from a Node-RED flow. The node accepts one non-streaming request per input and returns the provider's JSON in `msg.payload`.

## Install

Search for `@acedatacloud/node-red-grok` in **Manage palette → Install**. You can also install it with `npm install @acedatacloud/node-red-grok` in your Node-RED user directory and restart Node-RED. Use Node.js 22 or later with Node-RED 4 or 5.

## Send a request

1. Open **Import → Examples → @acedatacloud/node-red-grok** and select **Ask Grok Chat**.
2. Open the **Grok Chat** node and configure an application token that can access this API. Use the raw token from [Ace Data Cloud Applications](https://platform.acedata.cloud/console/applications?utm_source=node-red&utm_medium=referral&utm_campaign=evergreen). Node-RED stores it as a password credential outside the exported flow.
3. Set a published model available to your application and deploy the flow. Click **Example prompt** once to send the request. Usage may consume Credits at the selected model's rates.

Set `model` to a published Grok model and supply the `messages` array. The node sends `POST /grok/chat/completions` and returns a single JSON response. Returned tool calls are data for the next node in your flow. Connect a Catch node for request errors. Each input sends at most one request.

```json
{
  "model": "grok-4.7",
  "messages": [
    {
      "role": "user",
      "content": "Explain a rainbow in one sentence."
    }
  ]
}
```

[Public Grok Chat API contract](https://docs.acedata.cloud/openapi/grok.json)
