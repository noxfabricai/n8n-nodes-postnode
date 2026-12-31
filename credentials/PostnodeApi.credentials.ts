import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class PostnodeApi implements ICredentialType {
	name = 'postnodeApi';

	displayName = 'Postnode API';

	icon = {
		light: 'file:../icons/postnode.svg',
		dark: 'file:../icons/postnode.dark.svg',
	} as const;

	documentationUrl = 'https://github.com/noxfabricai/n8n-nodes-postnode#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			placeholder: 'pn_live_...',
			description:
				'Create a key with the access "Send email only" under API keys in the Postnode dashboard. The node needs no other access.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	// Works with every key, also with one that can only send. It sends no email.
	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.postnode.sh',
			url: '/v1/me',
		},
	};
}
