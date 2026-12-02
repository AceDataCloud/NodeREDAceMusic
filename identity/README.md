# Identity Authentication for Node-RED — private candidate

This source candidate is **not published** to npm or the Node-RED Flow Library. Do not use it against production until the Identity diagnostic privacy fixes in [PlatformGateway #366](https://github.com/AceDataCloud/PlatformGateway/pull/366) and [PlatformService #2871](https://github.com/AceDataCloud/PlatformService/pull/2871) have been independently approved, deployed and verified. Both are currently awaiting review. The package is marked `private`, and no release tag is configured.

## Scope

The nodes use a separate Identity application token and support the ten **Alpha** Identity bank card, ID card and phone operations in the [public API reference](https://docs.acedata.cloud/openapi/identity.json). One input causes at most one request; there is no automatic retry. An error may represent an uncertain request. Check application history before deciding whether to submit it again.

Supply an object in `msg.payload` with the fields documented for the selected operation. For ID card recognition, supply an HTTPS `image_url` or both `name` and `id_card`. This candidate supports the ordinary plaintext fields, except the optional ID card portrait `config`. Encrypted requests and that `config` are intentionally rejected while the public schemas and server input shapes are reconciled.

The output is a new message with the business `result`; ID card personal details are omitted unless **Include personal details** is enabled. A Catch node receives a fresh message without the original input. The node does not log the request or the upstream response. These measures do not control other Node-RED nodes, exported data, flow persistence, HTTP proxies, or server diagnostics. Use only data you are authorized to process, and protect the workflow and resulting data.

The example has an empty phone value and is designed to fail locally until a user supplies an authorized value. It contains no credentials.

## Development

From the repository root, run `npm ci` and `npm test`. Tests use synthetic values and mocked responses; no Identity API or paid calls are made. A production release requires fresh server-side privacy validation, an independently verified API contract, normal CI, and a real Node-RED host installation.
