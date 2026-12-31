import { supplyModel } from '@n8n/ai-node-sdk';
import {
	NodeConnectionTypes,
	type INodeType,
	type INodeTypeDescription,
	type ISupplyDataFunctions,
} from 'n8n-workflow';
import {
	jsonFormat,
	modelField,
	modelName,
	optionFields,
	searchModels,
	type Options,
} from '../shared';

export class LmChatOakLm implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'OakLM Chat Model',
		name: 'lmChatOakLm',
		icon: { light: 'file:../../icons/oaklm.svg', dark: 'file:../../icons/oaklm.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: modelName,
		description: 'Use a model of OakLM in an AI agent or chain',
		defaults: { name: 'OakLM Chat Model' },
		inputs: [],
		outputs: [NodeConnectionTypes.AiLanguageModel],
		outputNames: ['Model'],
		credentials: [{ name: 'oakLmApi', required: true }],
		properties: [
			modelField,
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: optionFields,
			},
		],
	};

	methods = { listSearch: { searchModels } };

	async supplyData(this: ISupplyDataFunctions, itemIndex: number) {
		const { apiKey, url } = await this.getCredentials('oakLmApi');
		const { json, maxTokens, reasoningEffort, temperature } = this.getNodeParameter(
			'options',
			itemIndex,
		) as Options;
		return supplyModel(this, {
			type: 'openai',
			baseUrl: url as string,
			apiKey: apiKey as string,
			model: this.getNodeParameter('model', itemIndex, '', { extractValue: true }) as string,
			maxTokens,
			temperature,
			maxRetries: 2,
			additionalParams: {
				reasoning_effort: reasoningEffort,
				response_format: json ? jsonFormat : undefined,
			},
		});
	}
}
