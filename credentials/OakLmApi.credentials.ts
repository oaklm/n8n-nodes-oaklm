import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class OakLmApi implements ICredentialType {
	name = 'oakLmApi';

	displayName = 'OakLM API';

	icon: Icon = { light: 'file:../icons/oaklm.svg', dark: 'file:../icons/oaklm.dark.svg' };

	documentationUrl = 'https://github.com/oaklm/n8n-nodes-oaklm#setup';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description: 'Get one at https://oaklm.com/#keys',
		},
		{
			displayName: 'Base URL',
			name: 'url',
			type: 'hidden',
			default: 'https://api.oaklm.com/v1',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } },
	};

	test: ICredentialTestRequest = {
		request: { baseURL: '={{$credentials.url}}', url: '/models' },
	};
}
