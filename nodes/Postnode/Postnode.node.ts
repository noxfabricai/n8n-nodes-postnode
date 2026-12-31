import type {
	IExecuteFunctions,
	IHttpRequestOptions,
	IN8nHttpFullResponse,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import { answerFailure, networkFailure, toNodeError } from './errors';
import { sendRequest } from './request';

export class Postnode implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Postnode',
		name: 'postnode',
		icon: {
			light: 'file:../../icons/postnode.svg',
			dark: 'file:../../icons/postnode.dark.svg',
		},
		group: ['output'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Send transactional email with Postnode',
		defaults: { name: 'Postnode' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: 'postnodeApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [{ name: 'Email', value: 'email' }],
				default: 'email',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['email'] } },
				options: [
					{
						name: 'Send',
						value: 'send',
						action: 'Send an email',
						description: 'Send one email for each item, now or later',
					},
				],
				default: 'send',
			},
			{
				displayName: 'From',
				name: 'from',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'Acme <hello@example.com>',
				description: 'The sender. Its domain must be verified in Postnode.',
				displayOptions: { show: { resource: ['email'], operation: ['send'] } },
			},
			{
				displayName: 'To',
				name: 'to',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'ada@example.com, Sam <sam@example.com>',
				description:
					'The recipients, separated by commas. At most 50 together with CC and BCC. Everyone in To and CC can see each other.',
				displayOptions: { show: { resource: ['email'], operation: ['send'] } },
			},
			{
				displayName: 'Subject',
				name: 'subject',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'Your order 1042',
				displayOptions: { show: { resource: ['email'], operation: ['send'] } },
			},
			{
				displayName: 'Content',
				name: 'content',
				type: 'options',
				options: [
					{ name: 'HTML', value: 'html' },
					{ name: 'HTML and Text', value: 'both' },
					{ name: 'Text', value: 'text' },
				],
				required: true,
				default: 'both',
				description:
					'What the email contains. Spam filters trust an email more if it has HTML and text.',
				displayOptions: { show: { resource: ['email'], operation: ['send'] } },
			},
			{
				displayName: 'HTML',
				name: 'html',
				type: 'string',
				typeOptions: { rows: 5, editor: 'htmlEditor' },
				required: true,
				default: '',
				description: 'The email as HTML',
				displayOptions: {
					show: { resource: ['email'], operation: ['send'], content: ['both', 'html'] },
				},
			},
			{
				displayName: 'Text',
				name: 'text',
				type: 'string',
				typeOptions: { rows: 5 },
				required: true,
				default: '',
				description: 'The email as plain text',
				displayOptions: {
					show: { resource: ['email'], operation: ['send'], content: ['both', 'text'] },
				},
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add option',
				default: {},
				displayOptions: { show: { resource: ['email'], operation: ['send'] } },
				options: [
					{
						displayName: 'Attachments',
						name: 'attachments',
						type: 'fixedCollection',
						typeOptions: { multipleValues: true },
						placeholder: 'Add attachment',
						default: {},
						description: 'Up to 20 files with 7 MB together',
						options: [
							{
								displayName: 'File',
								name: 'files',
								values: [
									{
										displayName: 'Input Data Field Name',
										name: 'binaryPropertyName',
										type: 'string',
										default: 'data',
										description: 'The name of the input field that contains the file',
										hint: 'The name of the input binary field containing the file to be attached',
									},
									{
										displayName: 'Content ID',
										name: 'contentId',
										type: 'string',
										default: '',
										placeholder: 'logo',
										description:
											'Shows an image inside the HTML. With the ID "logo", use it there as &lt;img src="cid:logo"&gt;.',
									},
								],
							},
						],
					},
					{
						displayName: 'BCC',
						name: 'bcc',
						type: 'string',
						default: '',
						description: 'Hidden recipients, separated by commas',
					},
					{
						displayName: 'CC',
						name: 'cc',
						type: 'string',
						default: '',
						description: 'Recipients of a copy, separated by commas',
					},
					{
						displayName: 'Headers',
						name: 'headers',
						type: 'fixedCollection',
						typeOptions: { multipleValues: true },
						placeholder: 'Add header',
						default: {},
						description: 'Extra email headers, up to 20',
						options: [
							{
								displayName: 'Header',
								name: 'values',
								values: [
									{ displayName: 'Name', name: 'name', type: 'string', default: '' },
									{ displayName: 'Value', name: 'value', type: 'string', default: '' },
								],
							},
						],
					},
					{
						displayName: 'Idempotency Key',
						name: 'idempotencyKey',
						type: 'string',
						default: '',
						placeholder: 'receipt-1042',
						description:
							'Repeating a key within 24 hours returns the first result and sends nothing new. Use a different key for each email, such as one with the order number. If empty, the node makes a key that stays the same when Retry On Fail tries again.',
					},
					{
						displayName: 'Reply To',
						name: 'replyTo',
						type: 'string',
						default: '',
						description: 'Where replies go. Up to 10 addresses, separated by commas.',
					},
					{
						displayName: 'Send At',
						name: 'sendAt',
						type: 'dateTime',
						default: '',
						description:
							'Send later, at most 30 days ahead. A time without a time zone is in the time zone of the workflow.',
					},
					{
						displayName: 'Tags',
						name: 'tags',
						type: 'fixedCollection',
						typeOptions: { multipleValues: true },
						placeholder: 'Add tag',
						default: {},
						description: 'Your own labels, up to 20. Do not put personal data here.',
						options: [
							{
								displayName: 'Tag',
								name: 'values',
								values: [
									{ displayName: 'Name', name: 'name', type: 'string', default: '' },
									{ displayName: 'Value', name: 'value', type: 'string', default: '' },
								],
							},
						],
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const results: INodeExecutionData[] = [];

		for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
			try {
				results.push({ json: await send(this, itemIndex), pairedItem: { item: itemIndex } });
			} catch (error) {
				if (!this.continueOnFail()) {
					// Both constructors return an error of their own kind unchanged.
					if (error instanceof NodeApiError)
						throw new NodeApiError(this.getNode(), error as unknown as JsonObject);
					throw new NodeOperationError(this.getNode(), error as Error, { itemIndex });
				}
				results.push({
					json: { error: (error as Error).message },
					error,
					pairedItem: { item: itemIndex },
				});
			}
		}
		return [results];
	}
}

async function send(context: IExecuteFunctions, itemIndex: number) {
	const { body, idempotencyKey } = await sendRequest(context, itemIndex);
	const options: IHttpRequestOptions = {
		method: 'POST',
		url: 'https://api.postnode.sh/v1/emails',
		headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
		body,
		json: true,
		timeout: 30_000,
		// Never sends the key or the email to another address.
		disableFollowRedirect: true,
		// The errors that n8n makes contain the request, so this node makes its own.
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	};

	let response: IN8nHttpFullResponse;
	try {
		response = (await context.helpers.httpRequestWithAuthentication.call(
			context,
			'postnodeApi',
			options,
		)) as IN8nHttpFullResponse;
	} catch (error) {
		throw toNodeError(context.getNode(), networkFailure(error), itemIndex);
	}

	const header = response.headers['x-request-id'];
	const requestId = typeof header === 'string' && /^[\w-]{1,64}$/.test(header) ? header : undefined;
	const id = (response.body as { id?: unknown } | undefined)?.id;
	if (response.statusCode < 200 || response.statusCode > 299 || typeof id !== 'string') {
		const failure = answerFailure(response.statusCode, response.body, requestId);
		throw toNodeError(context.getNode(), failure, itemIndex);
	}
	return { id, request_id: requestId ?? null };
}
