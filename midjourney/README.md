# Midjourney for Node-RED

<img src="https://raw.githubusercontent.com/AceDataCloud/NodeREDAceMusic/main/midjourney/nodes/icons/midjourney.png" alt="Midjourney" width="64" height="64">

Generate, edit, describe or animate a Midjourney image, retrieve its seed, or check an existing task in a Node-RED flow. The nodes use one Midjourney account configuration.

## Install

Use Node.js 22 or later with Node-RED 4 or 5. This integration requires an Ace Data Cloud application that already has Midjourney API access.

In **Manage palette → Install**, search for `@acedatacloud/node-red-midjourney`. For manual installation, run this command in your Node-RED user directory and restart Node-RED.

```sh
npm install @acedatacloud/node-red-midjourney
```

## Generate and retrieve an image

1. Import **Generate and check a Midjourney image** from **Import → Examples → @acedatacloud/node-red-midjourney**.
2. Open **Midjourney generate** and open its **Account** configuration. Copy the raw token of an application with Midjourney access from [Ace Data Cloud Applications](https://platform.acedata.cloud/console/applications?utm_source=node-red&utm_medium=referral&utm_campaign=evergreen) and paste it into **Token**. If the key uses Allowed APIs, include `/midjourney/imagine` and `/midjourney/tasks`. Add `/midjourney/edits` or `/midjourney/videos` to use those operations.
3. Deploy the flow and click **Image idea** once. Generation can use Credits. Save the original task ID from the Debug sidebar. The example waits 60 seconds and checks the same task once.
4. Read the result in **Finished image**. To check a pending task again, put the original ID in **Existing task ID**, deploy, and click that Inject node. After an uncertain submission, check application history before retrying.

## Node inputs and outputs

**Midjourney generate** takes a [Midjourney request](https://platform.acedata.cloud/api/v1/services/midjourney/?lang=en) in `msg.payload`. Select **Imagine**, **Edit**, or **Video** in the editor. Imagine accepts a prompt or an action with an existing `image_id`. Edit and video generation use a prompt and an `image_url`. Video extension uses `action: "extend"` and the original `video_id`. The node sets `async: true` and outputs the original task ID as a string.

**Midjourney task** accepts that ID or one copied from application history. Its outputs carry `{ id, state, result }`. Finished results can include `raw_image_url`, `image_url`, `sub_image_urls`, `image_id`, and available `actions`, or `video_urls` and `video_id`. Existing Describe or Seed tasks return `descriptions` or `seed`. The second output carries pending tasks with `result: null`. A Catch node receives failed tasks and request errors.

## Describe an image or retrieve a seed

Import **Describe an image** or **Get an image seed** from the package examples, and configure the same account. **Midjourney describe** accepts an HTTP or HTTPS image URL as a string or `{"image_url":"https://example.com/image.jpg"}`. It sends one synchronous request and returns the API response, including `msg.payload.descriptions`.

**Midjourney seed** accepts an existing image ID as a string or `{"image_id":"your-image-id"}`. It sends one synchronous request and returns `msg.payload.seed`. Include `/midjourney/describe` or `/midjourney/seed` in the key's Allowed APIs when applicable. Each request can use credits; no request is retried automatically. Check application history before repeating an uncertain submission.
