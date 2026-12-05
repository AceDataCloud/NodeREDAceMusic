# Nano Banana for Node-RED

<img src="https://raw.githubusercontent.com/AceDataCloud/NodeREDAceMusic/main/nano-banana/nodes/icons/nano-banana.png" alt="Nano Banana" width="64" height="64">

Generate, edit and retrieve Nano Banana images in Node-RED.

## Install

Use Node.js 22+ and Node-RED 4+. In **Manage palette → Install**, search for `@acedatacloud/node-red-nano-banana`. For manual installation, run this command in your Node-RED user directory and restart the editor.

```sh
npm install @acedatacloud/node-red-nano-banana
```

## Generate and check a result

1. Import **Generate and check a Nano Banana image** from **Import → Examples → @acedatacloud/node-red-nano-banana**.
2. Open **Nano Banana generate** and configure an [Ace Data Cloud application token](https://platform.acedata.cloud/console/applications?utm_source=node-red&utm_medium=referral&utm_campaign=evergreen). Enter the raw token. Include `/nano-banana/images` and `/nano-banana/tasks` in Allowed APIs.
3. Deploy the flow and click **Image idea** once. Generation can use Credits. Save the original task ID from the Debug sidebar. The example waits 60 seconds and checks the same task once.
4. Read the result in **Finished image**. To check a pending task again, put the original ID in **Existing task ID**, deploy, and click that Inject node. After an uncertain submission, check application history before retrying.

## Node inputs and outputs

**Nano Banana generate** takes a [request object](https://docs.acedata.cloud/openapi/nano-banana.json) in `msg.payload`. The node sets `async: true` and returns the original task ID as a string.

For editing, send `action: "edit"` with a prompt and one or more reference URLs in `image_urls`. Omit `aspect_ratio` to let the API choose using the reference image when available, or pass `auto` or a supported ratio explicitly. The result includes `data[].image_url`.

**Nano Banana task** accepts that ID or one copied from application history. Its outputs carry `{ id, state, result }`. The first output carries a finished result with usable images; failed or unfinished image items are not returned. The second carries a pending task with `result: null`, including while a preview is still being processed. A Catch node receives failed tasks, mismatched task or trace IDs, missing usable images, and request errors.
