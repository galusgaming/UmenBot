const DISCORD_API_URL = 'https://discord.com/api/v10';
const DISCORD_TOKEN_URL = 'https://discord.com/api/oauth2/token';

class DiscordGuildsError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'DiscordGuildsError';
    this.code = code;
  }
}

async function refreshAccessToken(user, fetchImpl, clientId, clientSecret) {
  if (!user.refreshToken || !clientId || !clientSecret) {
    throw new DiscordGuildsError('Discord authorization expired', 'discord_auth_expired');
  }

  const response = await fetchImpl(DISCORD_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'refresh_token',
      refresh_token: user.refreshToken,
    }),
  });

  if (!response.ok) {
    const code = response.status < 500 ? 'discord_auth_expired' : 'discord_unavailable';
    throw new DiscordGuildsError('Could not refresh Discord authorization', code);
  }

  const tokens = await response.json();
  if (!tokens.access_token || !tokens.refresh_token) {
    throw new DiscordGuildsError('Discord returned an invalid token response', 'discord_unavailable');
  }

  user.accessToken = tokens.access_token;
  user.refreshToken = tokens.refresh_token;
}

async function fetchGuilds(user, fetchImpl) {
  return fetchImpl(`${DISCORD_API_URL}/users/@me/guilds`, {
    headers: { Authorization: `Bearer ${user.accessToken}` },
  });
}

async function refreshUserGuilds(
  user,
  {
    fetchImpl = globalThis.fetch,
    clientId = process.env.DISCORD_CLIENT_ID,
    clientSecret = process.env.DISCORD_CLIENT_SECRET,
  } = {}
) {
  if (!user?.accessToken || typeof fetchImpl !== 'function') {
    throw new DiscordGuildsError('Discord authorization is unavailable', 'discord_auth_expired');
  }

  let response = await fetchGuilds(user, fetchImpl);
  if (response.status === 401) {
    await refreshAccessToken(user, fetchImpl, clientId, clientSecret);
    response = await fetchGuilds(user, fetchImpl);
  }

  if (!response.ok) {
    const code = response.status === 401 ? 'discord_auth_expired' : 'discord_unavailable';
    throw new DiscordGuildsError('Could not fetch current Discord guilds', code);
  }

  const guilds = await response.json();
  if (!Array.isArray(guilds)) {
    throw new DiscordGuildsError('Discord returned an invalid guild list', 'discord_unavailable');
  }

  user.guilds = guilds;
  return guilds;
}

module.exports = { DiscordGuildsError, refreshUserGuilds };
