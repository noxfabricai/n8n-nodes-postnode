import { createHash } from 'node:crypto';
import type { IDataObject, IExecuteFunctions } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

export interface SendOptions {
	attachments?: { files?: Array<{ binaryPropertyName: string; contentId?: string }> };
	bcc?: unknown;
	cc?: unknown;
	headers?: { values?: NameValue[] };
	idempotencyKey?: string;
	replyTo?: unknown;
	sendAt?: unknown;
	tags?: { values?: NameValue[] };
}

interface NameValue {
	name: string;
	value: string;
}

/**
 * Turns `ada@example.com, "Doe, Sam" <sam@example.com>` into a list. An
 * expression can also give a list.
 */
export function addressList(value: unknown): string[] {
	const texts = Array.isArray(value) ? value.map(String) : splitAtCommas(String(value ?? ''));
	return texts.map((text) => text.trim()).filter((text) => text !== '');
}

function splitAtCommas(text: string): string[] {
	const parts = [''];
	let quoted = false;
	let escaped = false;
	for (const char of text) {
		if (char === ',' && !quoted) {
			parts.push('');
			continue;
		}
		if (char === '"' && !escaped) quoted = !quoted;
		escaped = quoted && char === '\\' && !escaped;
		parts[parts.length - 1] += char;
	}
	return parts;
}

/**
 * Returns a time in the format of the API. The date picker of n8n gives a time
 * without a zone, which means the time zone of the workflow.
 */
export function toTimestamp(value: unknown, timeZone: string): string | undefined {
	const text = (value instanceof Date ? value.toISOString() : String(value)).trim();
	const local = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?)?$/.test(text);
	const time = Date.parse(
		local ? `${text.length === 10 ? `${text}T00:00` : text.replace(' ', 'T')}Z` : text,
	);
	if (Number.isNaN(time)) return undefined;
	if (!local) return new Date(time).toISOString();
	// The offset can differ between the first guess and the result, when the clocks change.
	const guess = time - zoneOffset(time, timeZone);
	return new Date(time - zoneOffset(guess, timeZone)).toISOString();
}

function zoneOffset(time: number, timeZone: string): number {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone,
		hourCycle: 'h23',
		year: 'numeric',
		month: 'numeric',
		day: 'numeric',
		hour: 'numeric',
		minute: 'numeric',
		second: 'numeric',
	}).formatToParts(time);
	const part = (type: string) => Number(parts.find((p) => p.type === type)?.value);
	const shown = Date.UTC(
		part('year'),
		part('month') - 1,
		part('day'),
		part('hour'),
		part('minute'),
		part('second'),
	);
	return shown - Math.floor(time / 1000) * 1000;
}

function record(values: NameValue[] = []): IDataObject | undefined {
	const named = values.filter(({ name }) => name !== '');
	if (named.length === 0) return undefined;
	return Object.fromEntries(named.map(({ name, value }) => [name, String(value ?? '')]));
}

/**
 * Stays the same when n8n tries a failed node again, so that Postnode sends the
 * email once. It is a hash, so it tells Postnode nothing about the workflow.
 */
function automaticKey(context: IExecuteFunctions, itemIndex: number): string | undefined {
	const executionId = context.getExecutionId();
	if (!executionId) return undefined;
	const parts = [
		context.getInstanceId(),
		context.getWorkflow().id,
		executionId,
		context.getNode().id,
		context.getWorkflowDataProxy(itemIndex).$runIndex,
		itemIndex,
	];
	return `n8n-${createHash('sha256').update(JSON.stringify(parts)).digest('hex')}`;
}

/** Reads the fields of the node and returns the request for one item. */
export async function sendRequest(
	context: IExecuteFunctions,
	itemIndex: number,
): Promise<{ body: IDataObject; idempotencyKey?: string }> {
	const text = (name: string) => String(context.getNodeParameter(name, itemIndex, '') ?? '');
	const options = context.getNodeParameter('options', itemIndex, {}) as SendOptions;

	const body: IDataObject = {
		from: text('from').trim(),
		to: addressList(context.getNodeParameter('to', itemIndex)),
		subject: text('subject'),
	};
	const content = text('content');
	if (content !== 'text') body.html = text('html');
	if (content !== 'html') body.text = text('text');

	const lists = { cc: options.cc, bcc: options.bcc, reply_to: options.replyTo };
	for (const [field, value] of Object.entries(lists)) {
		const addresses = addressList(value);
		if (addresses.length > 0) body[field] = addresses;
	}

	const headers = record(options.headers?.values);
	if (headers) body.headers = headers;
	const tags = record(options.tags?.values);
	if (tags) body.tags = tags;

	if (options.sendAt) {
		const time = toTimestamp(options.sendAt, context.getTimezone());
		if (!time) {
			throw new NodeOperationError(context.getNode(), 'Send At is not a valid date and time', {
				itemIndex,
				description:
					'Use a value such as 2027-01-31T09:00:00, or an expression such as $now.plus(1, "day").',
			});
		}
		body.scheduled_at = time;
	}

	const attachments: IDataObject[] = [];
	for (const { binaryPropertyName, contentId } of options.attachments?.files ?? []) {
		const file = context.helpers.assertBinaryData(itemIndex, binaryPropertyName);
		const content = await context.helpers.getBinaryDataBuffer(itemIndex, binaryPropertyName);
		attachments.push({
			filename:
				file.fileName ??
				`${binaryPropertyName}${file.fileExtension ? `.${file.fileExtension}` : ''}`,
			content: content.toString('base64'),
			...(file.mimeType && { content_type: file.mimeType }),
			...(contentId && { content_id: contentId }),
		});
	}
	if (attachments.length > 0) body.attachments = attachments;

	return {
		body,
		idempotencyKey: options.idempotencyKey?.trim() || automaticKey(context, itemIndex),
	};
}
