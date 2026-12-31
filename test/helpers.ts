import type { IExecuteFunctions, IHttpRequestOptions, INode } from 'n8n-workflow';
import { vi } from 'vitest';

export const node: INode = {
	id: 'node-1',
	name: 'Postnode',
	type: 'n8n-nodes-postnode.postnode',
	typeVersion: 1,
	position: [0, 0],
	parameters: {},
};

export const accepted = {
	statusCode: 202,
	headers: { 'x-request-id': '0197a0c0-5b1e-7c3a-9f42-6d1f0a7be210' },
	body: { id: '0197a0c0-0000-7000-8000-000000000001' },
};

export const email = {
	from: 'Acme <hello@example.com>',
	to: 'ada@example.net',
	subject: 'Your order 1042',
	content: 'both',
	html: '<p>Thank you</p>',
	text: 'Thank you',
	options: {},
};

interface Setup {
	/** The parameters of each item. */
	items: Array<Record<string, unknown>>;
	answer?: unknown;
	failure?: unknown;
	continueOnFail?: boolean;
	executionId?: string;
	runIndex?: number;
	timeZone?: string;
	files?: Record<
		string,
		{ fileName?: string; fileExtension?: string; mimeType?: string; data: string }
	>;
}

/** Stands in for n8n, and records the requests of the node. */
export function n8n(setup: Setup) {
	const requests: IHttpRequestOptions[] = [];
	const context = {
		getInputData: () => setup.items.map(() => ({ json: {} })),
		getNodeParameter: (name: string, item: number, fallback?: unknown) =>
			setup.items[item][name] ?? fallback,
		getNode: () => node,
		getWorkflow: () => ({ id: 'workflow-1' }),
		getExecutionId: () => ('executionId' in setup ? setup.executionId : '15'),
		getInstanceId: () => 'instance-1',
		getTimezone: () => setup.timeZone ?? 'Europe/Berlin',
		getWorkflowDataProxy: () => ({ $runIndex: setup.runIndex ?? 0 }),
		continueOnFail: () => setup.continueOnFail ?? false,
		helpers: {
			assertBinaryData: (_: number, name: string) => {
				const file = setup.files?.[name];
				if (!file) throw new Error(`No binary field ${name}`);
				return file;
			},
			getBinaryDataBuffer: async (_: number, name: string) =>
				Buffer.from(setup.files?.[name].data ?? ''),
			httpRequestWithAuthentication: vi.fn(async (_: string, options: IHttpRequestOptions) => {
				requests.push(options);
				if (setup.failure) throw setup.failure;
				return setup.answer ?? accepted;
			}),
		},
	};
	return { context: context as unknown as IExecuteFunctions, requests };
}
