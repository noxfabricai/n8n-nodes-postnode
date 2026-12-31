import { expect, test } from 'vitest';
import { Postnode } from '../nodes/Postnode/Postnode.node';
import { addressList, toTimestamp } from '../nodes/Postnode/request';
import { accepted, email, n8n } from './helpers';

const execute = new Postnode().execute;

test('sends the required fields and returns both ids', async () => {
	const { context, requests } = n8n({ items: [email] });
	expect(await execute.call(context)).toEqual([
		[
			{
				json: { id: accepted.body.id, request_id: accepted.headers['x-request-id'] },
				pairedItem: { item: 0 },
			},
		],
	]);
	expect(requests).toHaveLength(1);
	expect(requests[0]).toMatchObject({
		method: 'POST',
		url: 'https://api.postnode.sh/v1/emails',
		disableFollowRedirect: true,
		body: {
			from: 'Acme <hello@example.com>',
			to: ['ada@example.net'],
			subject: 'Your order 1042',
			html: '<p>Thank you</p>',
			text: 'Thank you',
		},
	});
	// The credential adds the key, so the node never has it.
	expect(Object.keys(requests[0].headers ?? {})).toEqual(['Idempotency-Key']);
});

test('sends only the kind of content that was chosen', async () => {
	const { context, requests } = n8n({
		items: [
			{ ...email, content: 'html' },
			{ ...email, content: 'text' },
		],
	});
	await execute.call(context);
	const fields = requests.map(({ body }) => Object.keys(body as object));
	expect(fields).toEqual([
		['from', 'to', 'subject', 'html'],
		['from', 'to', 'subject', 'text'],
	]);
});

test('maps every option to the field of the API', async () => {
	const { context, requests } = n8n({
		items: [
			{
				...email,
				options: {
					cc: 'cc@example.net',
					bcc: 'b1@example.net, b2@example.net',
					replyTo: 'support@example.com',
					headers: {
						values: [
							{ name: 'X-Order', value: '1042' },
							{ name: '', value: 'x' },
						],
					},
					tags: { values: [{ name: 'order_id', value: 1042 }] },
					sendAt: '2027-01-31T09:00:00',
					idempotencyKey: ' receipt-1042 ',
					attachments: {
						files: [
							{ binaryPropertyName: 'invoice', contentId: '' },
							{ binaryPropertyName: 'logo', contentId: 'logo' },
						],
					},
				},
			},
		],
		files: {
			invoice: { fileName: 'invoice.pdf', mimeType: 'application/pdf', data: 'pdf' },
			logo: { fileExtension: 'png', mimeType: 'image/png', data: 'png' },
		},
	});
	await execute.call(context);
	expect(requests[0].headers).toEqual({ 'Idempotency-Key': 'receipt-1042' });
	expect(requests[0].body).toMatchObject({
		cc: ['cc@example.net'],
		bcc: ['b1@example.net', 'b2@example.net'],
		reply_to: ['support@example.com'],
		headers: { 'X-Order': '1042' },
		tags: { order_id: '1042' },
		scheduled_at: '2027-01-31T08:00:00.000Z',
		attachments: [
			{ filename: 'invoice.pdf', content: 'cGRm', content_type: 'application/pdf' },
			{ filename: 'logo.png', content: 'cG5n', content_type: 'image/png', content_id: 'logo' },
		],
	});
});

test('the automatic key stays the same for a retry and differs for each email', async () => {
	const keyOf = async (setup: object) => {
		const { context, requests } = n8n({ items: [email, email], ...setup });
		await execute.call(context);
		return requests.map(({ headers }) => headers?.['Idempotency-Key']);
	};
	const first = await keyOf({});
	expect(first[0]).toMatch(/^n8n-[0-9a-f]{64}$/);
	expect(await keyOf({})).toEqual(first);
	const all = [
		...first,
		...(await keyOf({ executionId: '16' })),
		...(await keyOf({ runIndex: 1 })),
	];
	expect(new Set(all).size).toBe(6);
	expect(await keyOf({ executionId: undefined })).toEqual([undefined, undefined]);
});

test('refuses a time it cannot read before it sends anything', async () => {
	const { context, requests } = n8n({ items: [{ ...email, options: { sendAt: 'soon' } }] });
	await expect(execute.call(context)).rejects.toThrow('Send At is not a valid date and time');
	expect(requests).toHaveLength(0);
});

test.each([
	['ada@example.net', ['ada@example.net']],
	[' a@example.net ,, b@example.net,', ['a@example.net', 'b@example.net']],
	['"Doe, Sam" <s@example.net>, a@example.net', ['"Doe, Sam" <s@example.net>', 'a@example.net']],
	['"A \\", B" <a@example.net>, b@example.net', ['"A \\", B" <a@example.net>', 'b@example.net']],
	[
		['a@example.net', ' b@example.net'],
		['a@example.net', 'b@example.net'],
	],
	['', []],
	[undefined, []],
])('reads the addresses %j', (value, expected) => {
	expect(addressList(value)).toEqual(expected);
});

test.each([
	['2027-07-01T09:00:00', 'Europe/Berlin', '2027-07-01T07:00:00.000Z'],
	['2027-07-01 09:00', 'America/New_York', '2027-07-01T13:00:00.000Z'],
	['2027-07-01', 'Asia/Kolkata', '2027-06-30T18:30:00.000Z'],
	// The night the clocks change in Berlin, one hour before and after.
	['2027-03-28T01:30:00', 'Europe/Berlin', '2027-03-28T00:30:00.000Z'],
	['2027-03-28T03:30:00', 'Europe/Berlin', '2027-03-28T01:30:00.000Z'],
	// A time with a zone is not changed.
	['2027-07-01T09:00:00Z', 'Europe/Berlin', '2027-07-01T09:00:00.000Z'],
	['2027-07-01T09:00:00.000+02:00', 'America/New_York', '2027-07-01T07:00:00.000Z'],
	[new Date('2027-07-01T09:00:00Z'), 'Europe/Berlin', '2027-07-01T09:00:00.000Z'],
	['tomorrow', 'Europe/Berlin', undefined],
])('reads the time %s in %s', (value, zone, expected) => {
	expect(toTimestamp(value, zone)).toBe(expected);
});
