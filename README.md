# n8n-nodes-oaklm

Use the models of [OakLM](https://oaklm.com) in [n8n](https://n8n.io). OakLM is a paid API for DeepSeek, GLM, Kimi and other language models.

This package adds two nodes:

- **OakLM Chat Model** gives an AI Agent or a chain its model. Streaming and tools work.
- **OakLM** asks one question and returns the answer, for example to sort an email or to read a receipt. In JSON mode it returns fields that the next node can use.

Both read the list of models from OakLM.

## Install

On your own n8n server, open **Settings**, then **Community nodes**, choose **Install** and enter `@oaklm/n8n-nodes-oaklm`. You need to be the owner or an admin.

Since version 3, n8n installs packages it has not verified only when the server runs with `N8N_UNVERIFIED_PACKAGES_ENABLED=true`. n8n Cloud installs verified packages only.

We tested version 0.2.0 with n8n 2.50.22 and 3.7.8.

## Setup

1. Create an API key: open [Get your API key](https://oaklm.com/#keys).
2. In n8n, create a credential of the type **OakLM API** and paste the key. n8n tests it when you save.

## Read a receipt

[examples/receipt.json](examples/receipt.json) is a whole workflow: a form takes a photo of a receipt, the **OakLM** node reads it, and you get the shop, the date, the total and `adds_up`, which says if the lines and the tax make the total.

1. Copy the file and paste it into an empty workflow in n8n.
2. Open **Read it** and choose your credential.
3. Press **Execute workflow**, open the form and upload a receipt.

A model can misread a number. Send receipts to a person where `adds_up` is false, and check a sample of the others. We measured how often that happens with [60 invented pictures](https://github.com/oaklm/receipt-test).

To use a picture from another node, such as an email attachment or a download, add the option **Picture Fields** and enter the name of its binary field, often `data`. Several names are separated by commas.

An **AI Agent** with the **OakLM Chat Model** reads pictures too. Turn on **Automatically Passthrough Binary Images** in the options of the agent.

## Build an agent

Build an agent that can calculate:

1. Add a **Chat Trigger** and connect an **AI Agent**.
2. Under the agent, press the plus at **Chat Model** and choose **OakLM Chat Model**. Select your credential and a model.
3. Press the plus at **Tool** and choose **Calculator**.
4. Open the chat and ask: "What is 12.5% of 2,480?"

## Options

| Option | What it does |
| --- | --- |
| JSON Mode | Asks the model for JSON only. Describe the fields you want in your text. |
| Picture Fields | The binary fields with the pictures the question is about. PNG, JPEG, WebP or GIF, up to 5 MB each and 6 MB together. Only in the **OakLM** node. |
| Reply Limit | The most tokens the model may write, thinking included. |
| System Text | Rules for the model that stand apart from the question. Only in the **OakLM** node, because an agent has its own field for this. |
| Temperature | Low values give similar answers each time, high values more varied ones. |
| Thinking Level | How long the model thinks before it answers. Some models ignore this. |

## What does not work

- PDF files. The **Extract From File** node of n8n reads their text, which you can put in the question. A scanned page has no text, so turn it into a picture first.
- Pictures with a model that reads text only. The list on [oaklm.com/models](https://oaklm.com/models) says which ones read pictures.
- JSON mode is an instruction and not a guarantee. The **OakLM** node checks the answer and stops with an error when it is not valid JSON. Turn on **Retry On Fail** in the settings of the node to ask again. Each try costs tokens.

## Good to know

n8n sends the text and the pictures of your question to OakLM. The page of each model on [oaklm.com/models](https://oaklm.com/models) says who else could read it.

## Help

Write to support@oaklm.com.

Not affiliated with n8n. MIT licence.
