# Seedance for Node-RED

<img src="https://raw.githubusercontent.com/AceDataCloud/NodeREDAceMusic/main/seedance/nodes/icons/seedance.png" alt="Seedance" width="64" height="64">

Generate, edit and retrieve Seedance videos in Node-RED.

## Install

Use Node.js 22+ and Node-RED 4+. In **Manage palette → Install**, search for `@acedatacloud/node-red-seedance`. For manual installation, run this command in your Node-RED user directory and restart the editor.

```sh
npm install @acedatacloud/node-red-seedance
```

## Generate and check a result

1. Import **Generate and check a Seedance video** from **Import → Examples → @acedatacloud/node-red-seedance**.
2. Open **Seedance generate** and configure an [Ace Data Cloud application token](https://platform.acedata.cloud/console/applications?utm_source=node-red&utm_medium=referral&utm_campaign=evergreen). Enter the raw token. Include `/seedance/videos` and `/seedance/tasks` in Allowed APIs.
3. Deploy the flow and click **Video idea** once. Generation can use Credits. Save the original task ID from the Debug sidebar. The example waits 60 seconds and checks the same task once.
4. Read the result in **Finished video**. To check a pending task again, put the original ID in **Existing task ID**, deploy, and click that Inject node. After an uncertain submission, check application history before retrying.

## Node inputs and outputs

**Seedance generate** takes a [request object](https://docs.acedata.cloud/openapi/seedance.json) in `msg.payload`. The node sets `async: true` and returns the original task ID as a string.

Use the documented `content` items for image, video, and audio references. Set `omni_reference_task_type` for editing or extension with a supported model. The result includes `video_url` and, when available, `last_frame_url`.

**Seedance task** accepts that ID or one copied from application history. Its outputs carry `{ id, state, result }`. The first output carries a finished result. The second carries a pending task with `result: null`. A Catch node receives failed tasks and request errors.
