# ACE Music task for Node-RED

<img src="https://cdn.acedata.cloud/acemusic-icon-52deddfc87b9.png" alt="" width="64" height="64">

Create songs with **ACE Music generate**, then retrieve the same task and route playable tracks with **ACE Music task**. Each lookup uses the original task ID. If the task returned one usable track and the other failed, the first output still delivers that track.

For audio, image and video generation and task lookup across ten services, install [Ace Data Cloud media for Node-RED](https://github.com/AceDataCloud/NodeREDAceMusic/tree/main/media). Both packages can be installed together.

For independent video integrations, see [Kling for Node-RED](kling) and [Hailuo for Node-RED](hailuo). Standalone packages are also available for [Flux](flux), [Qwen Image](qwen-image), and [Fish Audio](fish-audio), [Luma](luma), [Short URL](short-url), and [MiniMax H3](minimax).

The independently installed chat nodes cover [OpenAI Chat](openai-chat), [Claude Messages](claude), and [Gemini Generate Content](gemini).

Other standalone nodes cover [Localization](localization) for Markdown and JSON translation and [Producer](producer) for music generation, task lookup, and audio assets.

Independent chat nodes also cover [Kimi](kimi), [DeepSeek](deepseek), [Ace Chat conversations](aichat), [Grok](grok), [GLM](glm), and [MiMo](mimo).

[Dreamina](dreamina) generates talking-photo videos. [Maestro](maestro) produces or edits videos from a brief. Both standalone workflows can look up their original tasks.

Independent workflow packages also cover [WebExtrator](webextrator), [Tripo 3D](tripo), and [Digital Human](digitalhuman).

[Midjourney for Node-RED](midjourney) is a standalone image and video workflow for applications with existing Midjourney API access.

[Face Transform for Node-RED](face-transform) is a standalone integration for applications with existing Face Transform API access.

[Identity for Node-RED](identity) is a private pre-release candidate. It is not published to npm or the Flow Library; see its release prerequisites before using it.

## Install

In **Manage palette → Install**, search for `@acedatacloud/node-red-acemusic`. For manual installation, run the following command in your Node-RED user directory and restart Node-RED:

```sh
npm install @acedatacloud/node-red-acemusic
```

Use Node.js 22 or later with Node-RED 4 or 5. The node appears in the **network** category.

## Generate a song

1. Open **Import → Examples → @acedatacloud/node-red-acemusic** and import **Generate and check a song**.
2. In each ACE Music node, configure an application token with access to the corresponding ACE Music operation. To authorize both nodes with one application, enable audio generation and task lookup.
3. Deploy the flow and click **Song idea** once. A successful two-track generation uses Credits. Check the original task ID under **Application history** if the submit result is uncertain.
4. The example checks the original task after a short delay. Save the task ID for another lookup if the song is still in progress. Generation is never retried automatically.

The generate node reads an object such as `{"prompt":"A reflective acoustic instrumental"}` in `msg.payload`, submits an asynchronous generation and outputs the original ID as a string. For supplied lyrics, use `custom: true` with `lyric`, `style`, and `title`. See the [ACE Music API contract](https://docs.acedata.cloud/openapi/acemusic.json).

## Look up an existing task

1. Open [Ace Data Cloud Applications](https://platform.acedata.cloud/console/applications?utm_source=opensource&utm_medium=referral&utm_campaign=evergreen) and create an application key with ACE Music task lookup access. Configure the key in the node's password field without the `Bearer` prefix. Node-RED stores it as a credential and excludes it from flow exports.
2. Open **Import → Examples → @acedatacloud/node-red-acemusic** and import **Check a music task**, or add the node to your own flow.
3. Put your original task ID in the Inject node's string payload. Deploy the flow and click Inject.
4. The first output carries playable tracks. The second carries tasks with no playable audio, including tasks still processing and terminal failures. Connect a Catch node to handle HTTP or transport errors and unknown task IDs.

Both outputs preserve other message properties and replace `msg.payload` with an object containing the task ID, state, and tracks. Use `msg.payload.tracks[0].url` for the first available track. Keep task IDs and private audio links within your own flows. This node calls only the [ACE Music task lookup API](https://docs.acedata.cloud/openapi/acemusic.json).

## Development

Run `npm ci` and `npm test`. The tests use Node-RED's official runtime test helper and controlled task responses.
