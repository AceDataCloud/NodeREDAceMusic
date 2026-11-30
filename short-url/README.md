# Short URL for Node-RED

Create short links synchronously with Ace Data Cloud Short URL in Node-RED.

## Install

In **Manage palette → Install**, search for `@acedatacloud/node-red-short-url`. For manual installation, run `npm install @acedatacloud/node-red-short-url` in your Node-RED user directory and restart it. Use Node.js 22 or later with Node-RED 4 or 5.

Add an [application token](https://platform.acedata.cloud/console/applications?utm_source=node-red&utm_medium=referral&utm_campaign=evergreen) scoped to the operations you use. Enter the raw token in the account node's password field.

## Use the node

Open **Import → Examples → @acedatacloud/node-red-short-url** and import **Create a short link**. Deploy the flow and click **URL to shorten** once. The request returns a short HTTPS link in `msg.payload` and may use Credits.

Set `msg.payload` to the original HTTP or HTTPS URL string or supply `{ "content": "https://example.com/guide" }`. The node sends one [Short URL request](https://docs.acedata.cloud/openapi/shorturl.json) and emits the shortened link directly. A Catch node receives invalid inputs or request errors.

## Source

The palette PNG is rasterized from the product SVG for [this service](https://cdn.acedata.cloud/4f9642f3b6.svg). The [repository](https://github.com/AceDataCloud/NodeREDAceMusic) contains credential-free examples and local Node-RED tests.
