const assert = require('node:assert/strict');
const { test } = require('node:test');
const { refreshUserGuilds } = require('../Function/discordGuilds');

function response(status, body) {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  };
}

test('refreshes guild membership and permissions from Discord', async () => {
  const user = {
    accessToken: 'access-token',
    guilds: [{ id: 'stale-guild', permissions: '32' }],
  };

  const guilds = await refreshUserGuilds(user, {
    fetchImpl: async (url, options) => {
      assert.match(url, /\/users\/@me\/guilds$/);
      assert.equal(options.headers.Authorization, 'Bearer access-token');
      return response(200, [{ id: 'current-guild', permissions: '0' }]);
    },
  });

  assert.deepEqual(guilds, [{ id: 'current-guild', permissions: '0' }]);
  assert.equal(user.guilds[0].id, 'current-guild');
});

test('refreshes an expired OAuth token before fetching guilds', async () => {
  const user = {
    accessToken: 'expired-token',
    refreshToken: 'refresh-token',
    guilds: [{ id: 'stale-guild', permissions: '32' }],
  };
  const requests = [];

  await refreshUserGuilds(user, {
    clientId: 'client-id',
    clientSecret: 'client-secret',
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      if (url.endsWith('/users/@me/guilds') && requests.length === 1) return response(401, {});
      if (url.endsWith('/oauth2/token')) {
        return response(200, { access_token: 'new-access', refresh_token: 'new-refresh' });
      }
      return response(200, [{ id: 'current-guild', permissions: '0' }]);
    },
  });

  assert.equal(requests.length, 3);
  assert.equal(requests[2].options.headers.Authorization, 'Bearer new-access');
  assert.equal(user.accessToken, 'new-access');
  assert.equal(user.refreshToken, 'new-refresh');
  assert.equal(user.guilds[0].id, 'current-guild');
});

test('does not silently accept cached guilds when Discord is unavailable', async () => {
  const user = {
    accessToken: 'access-token',
    guilds: [{ id: 'stale-guild', permissions: '32' }],
  };

  await assert.rejects(
    refreshUserGuilds(user, {
      fetchImpl: async () => response(503, {}),
    }),
    { code: 'discord_unavailable' }
  );
  assert.equal(user.guilds[0].id, 'stale-guild');
});
