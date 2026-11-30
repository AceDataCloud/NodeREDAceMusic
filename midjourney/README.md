# Midjourney for Node-RED

<img src="https://raw.githubusercontent.com/AceDataCloud/NodeREDAceMusic/main/midjourney/nodes/icons/midjourney.png" alt="Midjourney" width="64" height="64">

Generate or edit a Midjourney image, animate an image, or retrieve an existing result in a Node-RED flow. Both nodes use one Midjourney account configuration.

## Test the candidate

Use Node.js 22+ and Node-RED 4+, with an Ace Data Cloud application that has Midjourney API access. Build the candidate tarball from the repository root.

```sh
npm pack ./midjourney
```

Install the generated tarball in your Node-RED user directory and restart the editor.

```sh
npm install /path/to/acedatacloud-node-red-midjourney-1.0.0.tgz
```

## Generate and retrieve an image

1. Import **Generate and check a Midjourney image** from **Import → Examples → @acedatacloud/node-red-midjourney**.
2. Open **Midjourney generate** and configure an [Ace Data Cloud application token](https://platform.acedata.cloud/console/applications?utm_source=node-red&utm_medium=referral&utm_campaign=evergreen). Enter the raw token. If the key uses Allowed APIs, include `/midjourney/imagine` and `/midjourney/tasks`. Add `/midjourney/edits` or `/midjourney/videos` to use those operations.
3. Deploy the flow and click **Image idea** once. Generation can use Credits. Save the original task ID from the Debug sidebar. The example waits 60 seconds and checks the same task once.
4. Read the result in **Finished image**. To check a pending task again, put the original ID in **Existing task ID**, deploy, and click that Inject node. After an uncertain submission, check application history before retrying.

## Node inputs and outputs

**Midjourney generate** takes a [Midjourney request](https://docs.acedata.cloud/openapi/midjourney.json) in `msg.payload`. Select **Imagine**, **Edit**, or **Video** in the editor. Imagine accepts a prompt or an action with an existing `image_id`. Edit and video generation use a prompt and an `image_url`. Video extension uses `action: "extend"` and the original `video_id`. The node sets `async: true` and outputs the original task ID as a string.

**Midjourney task** accepts that ID or one copied from application history. Its outputs carry `{ id, state, result }`. Finished results can include `raw_image_url`, `image_url`, `sub_image_urls`, `image_id`, and available `actions`, or `video_urls` and `video_id`. Existing Describe tasks return `descriptions`. The second output carries pending tasks with `result: null`. A Catch node receives failed tasks and request errors.
