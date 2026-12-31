import type {
	ILoadOptionsFunctions,
	INodeListSearchResult,
	INodeProperties,
	INodePropertyCollection,
	INodePropertyOptions,
} from 'n8n-workflow';

export type Options = {
	json?: boolean;
	maxTokens?: number;
	reasoningEffort?: string;
	temperature?: number;
};

export const modelName =
	'={{ $parameter["model"]["cachedResultName"] || $parameter["model"]["value"] }}';

export const modelField: INodeProperties = {
	displayName: 'Model',
	name: 'model',
	type: 'resourceLocator',
	default: {
		mode: 'list',
		value: 'deepseek-v4.1-flash-1214',
		cachedResultName: 'DeepSeek V4.1 Flash 1214',
	},
	required: true,
	description: 'The model that answers. The list comes from OakLM.',
	modes: [
		{
			displayName: 'From List',
			name: 'list',
			type: 'list',
			typeOptions: { searchListMethod: 'searchModels', searchable: true },
		},
		{
			displayName: 'ID',
			name: 'id',
			type: 'string',
			placeholder: 'e.g. deepseek-v4.1-flash-1214',
		},
	],
};

export const optionFields: Array<INodePropertyOptions | INodeProperties | INodePropertyCollection> =
	[
		{
			displayName: 'JSON Mode',
			name: 'json',
			type: 'boolean',
			default: true,
			description:
				'Whether to ask the model for JSON only. Describe the fields you want in your text. OakLM passes this on as an instruction and does not enforce it.',
		},
		{
			displayName: 'Reply Limit',
			name: 'maxTokens',
			type: 'number',
			typeOptions: { minValue: 1 },
			default: 4096,
			description:
				'The most tokens the model may write, thinking included. Without it, the limit of the model counts.',
		},
		{
			displayName: 'Temperature',
			name: 'temperature',
			type: 'number',
			typeOptions: { minValue: 0, maxValue: 2, numberPrecision: 1 },
			default: 0.7,
			description: 'Low values give similar answers each time, high values more varied ones',
		},
		{
			displayName: 'Thinking Level',
			name: 'reasoningEffort',
			type: 'options',
			options: [
				{ name: 'High', value: 'high' },
				{ name: 'Low', value: 'low' },
				{ name: 'Medium', value: 'medium' },
			],
			default: 'medium',
			description: 'How long the model thinks before it answers. Some models ignore this.',
		},
	];

export const jsonFormat = { type: 'json_object' };

export async function searchModels(
	this: ILoadOptionsFunctions,
	filter = '',
): Promise<INodeListSearchResult> {
	const { url } = await this.getCredentials('oakLmApi');
	const { data } = (await this.helpers.httpRequestWithAuthentication.call(this, 'oakLmApi', {
		url: `${url as string}/models`,
	})) as { data: Array<{ id: string; name: string }> };
	return {
		results: data
			.filter(({ id, name }) => `${id} ${name}`.toLowerCase().includes(filter.toLowerCase()))
			.map(({ id, name }) => ({ name, value: id })),
	};
}
