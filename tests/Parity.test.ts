/**
 * The behaviour which is tested here is identical in all SDKgen client libraries
 */
import {afterEach, describe, expect, jest, test} from '@jest/globals';
import {
    AccessTokenRequestException,
    HttpClientFactory,
    AuthenticatorFactory,
    Anonymous,
    InvalidAccessTokenException,
    MemoryTokenStore,
    OAuth2,
    OAuth2Authenticator,
    Parser,
    ParserException
} from "../src";

const originalFetch = global.fetch;

function mockFetch(...responses: Array<[number, string]>) {
    const mock = jest.fn<typeof fetch>();
    for (const [status, body] of responses) {
        mock.mockResolvedValueOnce(new Response(body, {status: status}));
    }
    global.fetch = mock;

    return mock;
}

function newAuthenticator(): OAuth2Authenticator {
    return new OAuth2Authenticator(new OAuth2('id', 'secret', 'https://api.acme.com/token', 'https://api.acme.com/auth?tenant=1', new MemoryTokenStore(), ['a', 'b']));
}

async function bearer(authenticator: OAuth2Authenticator): Promise<string> {
    return (await authenticator.handle({}))['Authorization'];
}

describe('parity', () => {
    afterEach(() => {
        global.fetch = originalFetch;
    });

    test('query', () => {
        const query = new Parser('https://api.acme.com').query({float: 13.0, list: ['a', 'b'], empty: '', missing: null});

        expect(query).toStrictEqual({float: '13', list: 'a,b', empty: ''});
    });

    test('redirect url uses the configured scopes', () => {
        const url = new URL(newAuthenticator().buildRedirectUrl());

        expect(url.searchParams.get('tenant')).toBe('1');
        expect(url.searchParams.get('scope')).toBe('a b');
    });

    test('token without lifetime is reused', async () => {
        const mock = mockFetch([200, '{"access_token": "first"}']);
        const authenticator = newAuthenticator();

        expect(await bearer(authenticator)).toBe('Bearer first');
        expect(await bearer(authenticator)).toBe('Bearer first');
        expect(mock).toHaveBeenCalledTimes(1);
    });

    test('token which expires soon is replaced', async () => {
        mockFetch([200, '{"access_token": "first", "expires_in": 60}'], [200, '{"access_token": "second", "expires_in": 3600}']);
        const authenticator = newAuthenticator();

        expect(await bearer(authenticator)).toBe('Bearer first');
        expect(await bearer(authenticator)).toBe('Bearer second');
    });

    test('token errors', async () => {
        for (const response of [[500, '<html>'], [200, '<html>'], [200, '{}']] as Array<[number, string]>) {
            mockFetch(response);
            await expect(newAuthenticator().fetchAccessTokenByClientCredentials()).rejects.toThrow(InvalidAccessTokenException);
        }

        global.fetch = jest.fn<typeof fetch>().mockRejectedValue(new Error('refused'));
        await expect(newAuthenticator().fetchAccessTokenByClientCredentials()).rejects.toThrow(AccessTokenRequestException);
    });

    test('invalid json and accept header', async () => {
        const mock = mockFetch([200, '<html>'], [200, '{}']);
        const client = new HttpClientFactory(AuthenticatorFactory.factory(new Anonymous())).factory();

        const response = await client.request({url: 'https://api.acme.com', method: 'GET', headers: {Accept: 'text/plain'}});
        await expect(response.json()).rejects.toThrow(ParserException);

        await client.request({url: 'https://api.acme.com', method: 'GET'});

        expect((mock.mock.calls[0][1]?.headers as Record<string, string>)['Accept']).toBe('text/plain');
        expect((mock.mock.calls[1][1]?.headers as Record<string, string>)['Accept']).toBe('application/json');
    });
});
