# Google Search for Node-RED

<img src="https://raw.githubusercontent.com/AceDataCloud/NodeREDAceMusic/main/serp/nodes/icons/serp.png" alt="Google Search" width="64" height="64">

Search Google from a Node-RED flow for web pages, images, news, maps, places, and videos.

## Install

Use Node.js 22+ and Node-RED 4+. In **Manage palette → Install**, search for `@acedatacloud/node-red-serp`. For manual installation, run this command in your Node-RED user directory and restart the editor.

```sh
npm install @acedatacloud/node-red-serp
```

## Run a search

1. Import **Search Google for web results** from **Import → Examples → @acedatacloud/node-red-serp**.
2. Open **Google Search** and configure an [Ace Data Cloud application token](https://platform.acedata.cloud/console/applications?utm_source=node-red&utm_medium=referral&utm_campaign=evergreen). Enter the raw token. If the key uses Allowed APIs, include `/serp/google`.
3. Deploy the flow and click **Search query**. A search can use Credits. Read the result and its source links in the Debug sidebar.

To try the other search types, import **Search Google by type** from the same Examples menu. Configure its Google Search account, deploy the flow, and click the desired Inject node. Each click sends one search and can use Credits; the flow does not run searches automatically.

Set **Search type** in the editor and pass a query string in `msg.payload`. For localization, pagination, a time range, or image size options, pass an object that follows the [Google Search API](https://docs.acedata.cloud/openapi/serp.json). A request's `type` overrides the editor setting.

```json
{
  "query": "paper lantern over water",
  "type": "images",
  "country": "us",
  "language": "en",
  "page": 1,
  "image_size": "large"
}
```

The node outputs the full search response in `msg.payload`. Depending on the search and available results, lists can appear under `organic`, `images`, `news`, `maps`, `places`, or `videos`; other fields such as `knowledge_graph`, image dimensions, and source links are preserved when returned. A Catch node receives invalid input and request errors.
