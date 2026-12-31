import type { IDataObject, INode } from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

// Errors are stored with the execution and can end up in logs. So they are made
// from chosen parts of an answer, and never contain the request, its headers or
// the values that the API complained about.

/** What to do in n8n, where the words of the API do not fit. */
const messages: Record<string, string> = {
	invalid_token: 'Postnode did not accept the API key. Check it in the Postnode credential.',
	domain_not_verified:
		'The domain of the From address is not verified. Add it under Domains in the Postnode dashboard and publish its DNS records.',
	idempotency_key_reused:
		'This idempotency key was already used for a different email. Use a key that is different for each email, such as one with the order number.',
	request_too_large:
		'The email is too large. Attachments can have 7 MB together. Link to large files instead.',
};

const maxLength = 500;

export interface Failure {
	message: string;
	status?: number;
	code?: string;
	requestId?: string;
	/** Whether the same request can work later. */
	temporary: boolean;
}

/** Reads an answer that is not a success. */
export function answerFailure(status: number, body: unknown, requestId?: string): Failure {
	const answer = (typeof body === 'object' && body !== null ? body : {}) as IDataObject;
	// Anything else does not come from the API, but from a proxy in between.
	const code =
		typeof answer.code === 'string' && /^[a-z_]{1,64}$/.test(answer.code) ? answer.code : undefined;
	const detail =
		code && typeof answer.detail === 'string' ? answer.detail.slice(0, maxLength) : undefined;
	return {
		message:
			(code && messages[code]) ||
			detail ||
			`Postnode answered with the unexpected status ${status}.`,
		status,
		code,
		requestId,
		temporary: status >= 500,
	};
}

/** Reads an error of a request that got no answer. */
export function networkFailure(error: unknown): Failure {
	const { code, cause } = (error ?? {}) as { code?: unknown; cause?: { code?: unknown } };
	const reason = [code, cause?.code].find(
		(value): value is string => typeof value === 'string' && /^[A-Z][A-Z_]{2,40}$/.test(value),
	);
	return {
		message: `Postnode did not answer${reason ? ` (${reason})` : ''}. Check the network connection of n8n.`,
		temporary: true,
	};
}

export function toNodeError(node: INode, failure: Failure, itemIndex: number): NodeApiError {
	const description = [
		failure.code && `Error code: ${failure.code}.`,
		failure.requestId && `Request ID: ${failure.requestId}.`,
		// Postnode cannot tell whose a request with an unknown key is, so it is not in the logs.
		failure.requestId &&
			failure.status !== 401 &&
			'Search for it under Request logs in the Postnode dashboard.',
		failure.temporary &&
			'Trying again can help: turn on Retry On Fail in the settings of this node. Postnode still sends the email only once.',
	]
		.filter(Boolean)
		.join(' ');
	return new NodeApiError(
		node,
		{ message: failure.message },
		{
			message: failure.message,
			description,
			httpCode: failure.status?.toString(),
			itemIndex,
		},
	);
}
