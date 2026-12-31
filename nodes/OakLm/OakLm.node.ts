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

export class OakLm implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'OakLM',
		name: 'oakLm',
		icon: 'file:../../icons/oaklm.svg',
		group: ['transform'],
		version: 1,
		subtitle: modelName,
		description: 'Ask a model of OakLM one question',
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
				const { json, maxTokens, reasoningEffort, system, temperature } = this.getNodeParameter(
					'options',
					item,
				) as Options & { system?: string };
				const reply = (await this.helpers.httpRequestWithAuthentication.call(this, 'oakLmApi', {
					method: 'POST',
					url: `${url as string}/chat/completions`,
					body: {
						model: this.getNodeParameter('model', item, '', { extractValue: true }),
						messages: [
							...(system ? [{ role: 'system', content: system }] : []),
							{ role: 'user', content: this.getNodeParameter('question', item) },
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
