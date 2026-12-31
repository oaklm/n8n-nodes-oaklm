import {
	NodeApiError,
	NodeConnectionTypes,
	NodeOperationError,
	type IExecuteFunctions,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
	type JsonObject,
} from 'n8n-workflow';
import {
	jsonFormat,
	modelField,
	modelName,
	optionFields,
	searchModels,
	type Options,
} from '../shared';

type Reply = {
	model: string;
	choices: Array<{ message: { content: string | null }; finish_reason: string }>;
	usage: JsonObject;
};

// The formats and the size that OakLM takes for one picture.
const pictureTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const pictureBytes = 5_000_000;

// The pictures of one item as parts of the question. `fields` names the binary fields, separated by commas.
async function picturesOf(context: IExecuteFunctions, item: number, fields: string) {
	const parts = [];
	for (const field of fields.split(',').map((name) => name.trim())) {
		if (!field) continue;
		const { fileName, mimeType } = context.helpers.assertBinaryData(item, field);
		const refuse = (problem: string, description: string) => {
			throw new NodeOperationError(context.getNode(), `${fileName ?? field} ${problem}`, {
				itemIndex: item,
				description,
			});
		};
		if (!pictureTypes.includes(mimeType))
			refuse(
				'is not a PNG, JPEG, WebP or GIF picture',
				mimeType === 'application/pdf'
					? 'The Extract From File node reads the text of a PDF. Put that text in the question.'
					: `The file is of the type ${mimeType}.`,
			);
		const picture = await context.helpers.getBinaryDataBuffer(item, field);
		if (picture.length > pictureBytes)
			refuse('is larger than 5 MB', 'Make it smaller with the Edit Image node first.');
		const url = `data:${mimeType};base64,${picture.toString('base64')}`;
		parts.push({ type: 'image_url', image_url: { url } });
	}
	return parts;
}

export class OakLm implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'OakLM',
		name: 'oakLm',
		icon: { light: 'file:../../icons/oaklm.svg', dark: 'file:../../icons/oaklm.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: modelName,
		description: 'Ask a model of OakLM one question, also about a picture',
		defaults: { name: 'OakLM' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'oakLmApi', required: true }],
		properties: [
			modelField,
			{
				displayName: 'Question',
				name: 'question',
				type: 'string',
				typeOptions: { rows: 4 },
				required: true,
				default: '',
				placeholder: 'e.g. Sort this email into invoice, question or spam',
				description: 'The text the model answers',
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'Picture Fields',
						name: 'pictures',
						type: 'string',
						default: 'data',
						placeholder: 'e.g. data',
						description:
							'The input fields with the pictures the question is about, separated by commas. Choose a model that reads pictures. PNG, JPEG, WebP or GIF, up to 5 MB each.',
					},
					{
						displayName: 'System Text',
						name: 'system',
						type: 'string',
						typeOptions: { rows: 2 },
						default: '',
						placeholder: 'e.g. Answer in one short sentence',
						description: 'Rules for the model that stand apart from the question',
					},
					...optionFields,
				],
			},
		],
	};

	methods = { listSearch: { searchModels } };

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const { url } = await this.getCredentials('oakLmApi');
		const output: INodeExecutionData[] = [];

		for (let item = 0; item < this.getInputData().length; item++) {
			try {
				const { json, maxTokens, pictures, reasoningEffort, system, temperature } =
					this.getNodeParameter('options', item) as Options & {
						pictures?: string;
						system?: string;
					};
				const question = this.getNodeParameter('question', item) as string;
				const parts = await picturesOf(this, item, pictures ?? '');
				const reply = (await this.helpers.httpRequestWithAuthentication.call(this, 'oakLmApi', {
					method: 'POST',
					url: `${url as string}/chat/completions`,
					body: {
						model: this.getNodeParameter('model', item, '', { extractValue: true }),
						messages: [
							...(system ? [{ role: 'system', content: system }] : []),
							{
								role: 'user',
								content: parts.length ? [{ type: 'text', text: question }, ...parts] : question,
							},
						],
						max_tokens: maxTokens,
						reasoning_effort: reasoningEffort,
						response_format: json ? jsonFormat : undefined,
						temperature,
					},
				})) as Reply;

				const [{ message, finish_reason: finishReason }] = reply.choices;
				let answer: unknown = message.content ?? '';
				if (json) {
					try {
						// Some models put a code fence around JSON.
						answer = JSON.parse((answer as string).trim().replace(/^```(?:json)?|```$/g, ''));
					} catch {
						throw new NodeOperationError(this.getNode(), 'The answer is not valid JSON', {
							itemIndex: item,
							description:
								finishReason === 'length'
									? 'The answer reached the reply limit before it was complete. Raise the reply limit.'
									: `Describe the JSON you want in the question, or turn on Retry On Fail. The model wrote: ${answer as string}`,
						});
					}
				}
				output.push({
					json: { answer, finishReason, model: reply.model, usage: reply.usage } as JsonObject,
					pairedItem: { item },
				});
			} catch (error) {
				if (this.continueOnFail()) {
					output.push({ json: { error: (error as Error).message }, pairedItem: { item } });
					continue;
				}
				if (error instanceof NodeOperationError)
					throw new NodeOperationError(this.getNode(), error);
				throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: item });
			}
		}
		return [output];
	}
}
