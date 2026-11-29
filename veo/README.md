# Veo for Node-RED

<img src="https://raw.githubusercontent.com/AceDataCloud/NodeREDAceMusic/main/veo/nodes/icons/veo.png" alt="Veo" width="64" height="64">

Generate or upscale a Veo video and retrieve the original task in a Node-RED flow. Both nodes use one Veo account configuration.

## Install

Use Node.js 22+ and Node-RED 4+. In **Manage palette → Install**, search for `@acedatacloud/node-red-veo`. For manual installation, run this command in your Node-RED user directory and restart the editor.

```sh
npm install @acedatacloud/node-red-veo
```

## Generate and retrieve a video

1. Import **Generate and check a Veo video** from **Import → Examples → @acedatacloud/node-red-veo**.
2. Open **Veo generate** and configure an [Ace Data Cloud application token](https://platform.acedata.cloud/console/applications?utm_source=node-red&utm_medium=referral&utm_campaign=evergreen). Enter the raw token. If the key uses Allowed APIs, include `/veo/videos` and `/veo/tasks`.
3. Deploy the flow and click **Video idea** once. Generation can use Credits. Save the original task ID from the Debug sidebar. The example waits 60 seconds and checks the same task once.
4. Open **Finished video** and use `msg.payload.result.videos[0].url`. To check a pending task again, put the original ID in **Existing task ID**, deploy, and click that Inject node. After an uncertain submission, check application history before retrying.

## Node inputs and outputs

**Veo generate** takes a [Veo video request](https://docs.acedata.cloud/openapi/veo.json) in `msg.payload`. For `text2video`, supply a prompt and a model. For `image2video` or `ingredients2video`, pass `image_urls` and a compatible model. To upscale, use `action: "get1080p"` with the original `video_id`. The node sets `async: true` and outputs the original task ID as a string.

**Veo task** accepts that ID or one copied from application history. Its outputs carry `{ id, state, result }`. Finished results include `result.videos`, an array with each clip's `id` and HTTPS `url`. The second output carries pending tasks with `result: null`. A Catch node receives failed tasks and request errors.
