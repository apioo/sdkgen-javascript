import {afterEach, describe, expect, jest, test} from '@jest/globals';
import {ApiKey, HttpBasic, MemoryTokenStore, OAuth2} from "../src";
import {ApiKeyAuthenticator, HttpBasicAuthenticator, OAuth2Authenticator, Parser} from "../src";

const originalFetch = global.fetch;

function mockFetch(...bodies: Array<string>) {
    const mock = jest.fn<typeof fetch>();
    for (const body of bodies) {
        mock.mockResolvedValueOnce(new Response(body, {status: 200}));
    }
    global.fetch = mock;

    return mock;
}

function newAuthenticator(store: MemoryTokenStore): OAuth2Authenticator {
    return new OAuth2Authenticator(new OAuth2('id', 'secret', 'https://api.acme.com/token', 'https://api.acme.com/auth', store, []));
}

describe('authenticator', () => {
    afterEach(() => {
        global.fetch = originalFetch;
    });

    test('path and array values', () => {
        const parser = new Parser('https://api.acme.com');

        expect(parser.url('/foo/:bar', {bar: 'a/b c?d#e'})).toBe('https://api.acme.com/foo/a%2Fb%20c%3Fd%23e');
        expect(parser.query({ids: [1, 2]})).toStrictEqual({ids: '1,2'});
    });

    test('api key in query', async () => {
        const authenticator = new ApiKeyAuthenticator(new ApiKey('secret', 'key', 'query'));

        expect(await authenticator.handle({})).toStrictEqual({});
        expect(authenticator.handleParams({page: '1'})).toStrictEqual({page: '1', key: 'secret'});
    });

    test('basic auth with non latin1 characters', async () => {
        const headers = await new HttpBasicAuthenticator(new HttpBasic('user', 'pässword€')).handle({});

        expect(headers['Authorization']).toBe('Basic ' + Buffer.from('user:pässword€').toString('base64'));
    });

    test('redirect url', () => {
        const url = new URL(newAuthenticator(new MemoryTokenStore()).buildRedirectUrl('https://app.acme.com', ['foo', 'bar'], 'state'));

        expect(url.searchParams.get('scope')).toBe('foo bar');
    });

    test('access token is refreshed once it expires', async () => {
        const store = new MemoryTokenStore();
        const authenticator = newAuthenticator(store);
        const fetchMock = mockFetch(
            '{"access_token": "first", "refresh_token": "refresh", "expires_in": 60}',
            '{"access_token": "second", "expires_in": 3600}',
        );

        // the first token expires within the threshold so the next request refreshes it
        expect((await authenticator.handle({}))['Authorization']).toBe('Bearer first');
        expect((await authenticator.handle({}))['Authorization']).toBe('Bearer second');
        expect((await authenticator.handle({}))['Authorization']).toBe('Bearer second');

        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(store.get()?.refresh_token).toBe('refresh');
    });

    test('access token without expiration', async () => {
        const authenticator = newAuthenticator(new MemoryTokenStore());
        const fetchMock = mockFetch('{"access_token": "foo", "refresh_token": "refresh"}');

        expect((await authenticator.handle({}))['Authorization']).toBe('Bearer foo');
        expect((await authenticator.handle({}))['Authorization']).toBe('Bearer foo');

        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});
