import { NodeApiError } from 'n8n-workflow';
import { expect, test } from 'vitest';
import { Postnode } from '../nodes/Postnode/Postnode.node';
import { email, n8n } from './helpers';

const execute = new Postnode().execute;
const requestId = '0197a0c0-5b1e-7c3a-9f42-6d1f0a7be210';

const secrets = ['pn_live_secret', 'ada@example.net', 'Thank you', 'Your order 1042'];

/** Everything that n8n could store or log about an error, also in hidden fields. */
function everything(value: unknown, seen = new Set<unknown>()): string {
	if (typeof value !== 'object' || value === null) return String(value);
	if (seen.has(value)) return '';
	seen.add(value);
	return Reflect.ownKeys(value)
		.map((key) => `${String(key)}: ${everything(Reflect.get(value, key), seen)}`)
		.join('\n');
}

const refusal = (statusCode: number, body: unknown) => ({
	statusCode,
	headers: { 'x-request-id': requestId },
	body,
});

async function errorOf(setup: { answer?: unknown; failure?: unknown }): Promise<NodeApiError> {
	const { context } = n8n({ items: [email], ...setup });
	const error = await execute.call(context).then(
		() => undefined,
		(e: unknown) => e,
	);
	expect(error).toBeInstanceOf(NodeApiError);
	return error as NodeApiError;
}

test('shows the words of the API with the code and the request id', async () => {
	const detail = 'You have reached your hourly or daily sending limit. Try again later.';
	const error = await errorOf({
		answer: refusal(429, { status: 429, code: 'quota_exceeded', detail }),
	});
	expect(error.message).toBe(detail);
	expect(error.httpCode).toBe('429');
	expect(error.description).toContain('Error code: quota_exceeded.');
	expect(error.description).toContain(requestId);
	expect(error.context.itemIndex).toBe(0);
});

test('explains a wrong key in the terms of n8n', async () => {
	const error = await errorOf({
		answer: refusal(401, {
			code: 'invalid_token',
			detail: 'Send a valid API key as: Authorization',
		}),
	});
	expect(error.message).toBe(
		'Postnode did not accept the API key. Check it in the Postnode credential.',
	);
	expect(error.description).not.toContain('Request logs');
});

test('leaves out the values that the API repeats', async () => {
	const error = await errorOf({
		answer: refusal(422, {
			code: 'invalid_request',
			detail: 'Check to[0]: it must be an email address.',
			errors: [{ location: 'body.to[0]', message: 'bad', value: secrets.join(' ') }],
		}),
	});
	expect(error.message).toBe('Check to[0]: it must be an email address.');
	for (const secret of secrets) expect(everything(error)).not.toContain(secret);
});

test('does not repeat an answer that is not from the API', async () => {
	for (const body of [
		`<html>${secrets.join(' ')}</html>`,
		{ detail: secrets.join(' ') },
		undefined,
	]) {
		const error = await errorOf({ answer: refusal(502, body) });
		expect(error.message).toBe('Postnode answered with the unexpected status 502.');
		expect(error.description).toContain('Retry On Fail');
		for (const secret of secrets) expect(everything(error)).not.toContain(secret);
	}
});

test('a redirect or a success without an id is an error', async () => {
	expect((await errorOf({ answer: refusal(302, '') })).message).toContain('status 302');
	expect((await errorOf({ answer: refusal(200, 'ok') })).message).toContain('status 200');
});

test('keeps the key and the email out of a network error', async () => {
	const failure = Object.assign(new Error(`connect failed ${secrets.join(' ')}`), {
		code: 'ECONNREFUSED',
		config: { headers: { Authorization: 'Bearer pn_live_secret' }, data: email },
		request: { body: email },
	});
	const error = await errorOf({ failure });
	expect(everything(error)).toContain('ECONNREFUSED');
	expect(error.description).toContain('Retry On Fail');
	for (const secret of secrets) expect(everything(error)).not.toContain(secret);
});

test('continues with the other items if the node is set to', async () => {
	const { context, requests } = n8n({
		items: [email, { ...email, options: { sendAt: 'soon' } }, email],
		continueOnFail: true,
	});
	const [results] = await execute.call(context);
	expect(requests).toHaveLength(2);
	expect(results.map(({ pairedItem }) => pairedItem)).toEqual([
		{ item: 0 },
		{ item: 1 },
		{ item: 2 },
	]);
	expect(results[1].json).toEqual({ error: 'Send At is not a valid date and time' });
	expect(results[2].json.id).toBeTypeOf('string');
});

test('stops at the first error otherwise', async () => {
	const { context, requests } = n8n({
		items: [email, email],
		answer: refusal(403, { code: 'sending_paused', detail: 'Sending is paused.' }),
	});
	await expect(execute.call(context)).rejects.toThrow('Sending is paused.');
	expect(requests).toHaveLength(1);
});
