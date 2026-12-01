# MiMo Chat for Node-RED

<img src="https://cdn.acedata.cloud/uploads/4a3cfcb5-0e88-4fa8-aa9b-3deffa5fb12a.svg" alt="" width="64" height="64">

Call Ace Data Cloud MiMo Chat Completions from a Node-RED flow. The node accepts one non-streaming request per input and returns the provider's JSON in `msg.payload`.

## Install

Search for `@acedatacloud/node-red-mimo` in **Manage palette → Install**. You can also install it with `npm install @acedatacloud/node-red-mimo` in your Node-RED user directory and restart Node-RED. Use Node.js 22 or later with Node-RED 4 or 5.

## Send a request

1. Open **Import → Examples → @acedatacloud/node-red-mimo** and select **Ask MiMo Chat**.
2. Open the **MiMo Chat** node and configure an application token that can access this API. Use the raw token from [Ace Data Cloud Applications](https://platform.acedata.cloud/console/applications?utm_source=node-red&utm_medium=referral&utm_campaign=evergreen). Node-RED stores it as a password credential outside the exported flow.
3. Set a published model available to your application and deploy the flow. Click **Example prompt** once to send the request. Usage may consume Credits at the selected model's rates.

Set `model` to a published MiMo model and supply the `messages` array. The node sends `POST /mimo/chat/completions` and returns a single JSON response. Returned tool calls are data for the next node in your flow. Connect a Catch node for request errors. Each input sends at most one request.

```json
{
  "model": "mimo-v2.6-flash",
  "messages": [
    {
      "role": "user",
      "content": "Explain a rainbow in one sentence."
    }
  ]
}
```

[Public MiMo Chat API contract](https://docs.acedata.cloud/openapi/mimo.json)
