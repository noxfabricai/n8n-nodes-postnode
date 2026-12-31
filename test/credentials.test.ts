import type { IDataObject } from 'n8n-workflow';
import { expect, test } from 'vitest';
import { PostnodeApi } from '../credentials/PostnodeApi.credentials';

const credential = new PostnodeApi();

test('the key is a required password field', () => {
	expect(credential.properties).toHaveLength(1);
	expect(credential.properties[0]).toMatchObject({
		name: 'apiKey',
		required: true,
		default: '',
		typeOptions: { password: true },
	});
});

test('the key goes into the Authorization header only', () => {
	const { properties } = credential.authenticate;
	expect(Object.keys(properties)).toEqual(['headers']);
	const headers = properties.headers as IDataObject;
	expect(Object.keys(headers)).toEqual(['Authorization']);
	expect(headers.Authorization).toBe('=Bearer {{$credentials.apiKey}}');
});

test('the credential test reads the account and sends nothing', () => {
	expect(credential.test.request).toEqual({ baseURL: 'https://api.postnode.sh', url: '/v1/me' });
});
