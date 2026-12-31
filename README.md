# n8n-nodes-oaklm

Use the models of [OakLM](https://oaklm.com) in [n8n](https://n8n.io). OakLM is a paid API for DeepSeek, GLM, Kimi and other text models.

This package adds two nodes:

- **OakLM Chat Model** gives an AI Agent or a chain its model. Streaming and tools work.
- **OakLM** asks one question and returns the answer, for example to sort an email. In JSON mode it returns fields that the next node can use.

Both read the list of models from OakLM.

## Install

On your own n8n server, open **Settings**, then **Community nodes**, choose **Install** and enter `@oaklm/n8n-nodes-oaklm`. You need to be the owner or an admin.

Since version 3, n8n installs packages it has not verified only when the server runs with `N8N_UNVERIFIED_PACKAGES_ENABLED=true`. n8n Cloud installs verified packages only.

We tested the package with n8n 2.50.22 and 3.7.8.

## Setup

1. Create an API key: open [Get your API key](https://oaklm.com/#keys).
2. In n8n, create a credential of the type **OakLM API** and paste the key. n8n tests it when you save.

## Example

Build an agent that can calculate:

1. Add a **Chat Trigger** and connect an **AI Agent**.
2. Under the agent, press the plus at **Chat Model** and choose **OakLM Chat Model**. Select your credential and a model.
3. Press the plus at **Tool** and choose **Calculator**.
4. Open the chat and ask: "What is 12.5% of 2,480?"

## Options

| Option | What it does |
| --- | --- |
| JSON Mode | Asks the model for JSON only. Describe the fields you want in your text. |
| Reply Limit | The most tokens the model may write, thinking included. |
| System Text | Rules for the model that stand apart from the question. Only in the **OakLM** node, because an agent has its own field for this. |
| Temperature | Low values give similar answers each time, high values more varied ones. |
| Thinking Level | How long the model thinks before it answers. Some models ignore this. |

## What does not work

- Pictures and files. Most OakLM models read pictures since 31 December 2026, but these nodes only send text so far.
- JSON mode is an instruction and not a guarantee. The **OakLM** node checks the answer and stops with an error when it is not valid JSON. Turn on **Retry On Fail** in the settings of the node to ask again. Each try costs tokens.

## Good to know

n8n sends the text of your workflow to OakLM. The page of each model on [oaklm.com/models](https://oaklm.com/models) says who else could read it.

## Help

Write to support@oaklm.com.

Not affiliated with n8n. MIT licence.
