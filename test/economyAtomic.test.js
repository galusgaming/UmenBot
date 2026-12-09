const assert = require('node:assert/strict');
const Module = require('node:module');
const { afterEach, beforeEach, test } = require('node:test');

const walletPath = require.resolve('../Schemas/Wallet');
const walletUtilsPath = require.resolve('../Function/walletUtils');
const originalWalletModule = require.cache[walletPath];
let wallet;
let walletUtils;

beforeEach(() => {
  wallet = { findOneAndUpdate: async () => null };
  const fakeWalletModule = new Module(walletPath);
  fakeWalletModule.filename = walletPath;
  fakeWalletModule.loaded = true;
  fakeWalletModule.exports = wallet;
  require.cache[walletPath] = fakeWalletModule;
  delete require.cache[walletUtilsPath];
  walletUtils = require('../Function/walletUtils');
});

afterEach(() => {
  delete require.cache[walletUtilsPath];
  if (originalWalletModule) {
    require.cache[walletPath] = originalWalletModule;
  } else {
    delete require.cache[walletPath];
  }
});

test('only one concurrent request can claim an eligible cooldown', async () => {
  const now = 1_800_000_000_000;
  const state = { guildID: 'guild', userID: 'user' };
  wallet.findOneAndUpdate = async (filter, update) => {
    const [missing, expired] = filter.$or;
    const isEligible =
      (missing.lastDaily.$exists === false && state.lastDaily === undefined) ||
      (state.lastDaily && state.lastDaily <= expired.lastDaily.$lte);
    if (!isEligible) return null;

    state.lastDaily = update.$set.lastDaily;
    return { ...state };
  };

  const results = await Promise.all([
    walletUtils.claimCooldown('guild', 'user', 'lastDaily', 86_400_000, now),
    walletUtils.claimCooldown('guild', 'user', 'lastDaily', 86_400_000, now),
  ]);

  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(state.lastDaily.getTime(), now);
});

test('cooldown claims reject fields outside the wallet cooldown set', async () => {
  await assert.rejects(
    walletUtils.claimCooldown('guild', 'user', 'balance', 1_000),
    TypeError
  );
});

test('an inventory item can only be removed once', async () => {
  const state = {
    guildID: 'guild',
    userID: 'user',
    inventory: [{ _id: 'item-1' }, { _id: 'item-2' }],
  };
  wallet.findOneAndUpdate = async (filter, update, options) => {
    assert.equal(filter['inventory._id'], 'item-1');
    assert.equal(options.new, true);
    const itemIndex = state.inventory.findIndex((item) => item._id === filter['inventory._id']);
    if (itemIndex === -1) return null;
    state.inventory = state.inventory.filter((item) => item._id !== update.$pull.inventory._id);
    return { ...state, inventory: [...state.inventory] };
  };

  const firstRemoval = await walletUtils.removeInventoryItem('guild', 'user', 'item-1');
  const secondRemoval = await walletUtils.removeInventoryItem('guild', 'user', 'item-1');

  assert.deepEqual(firstRemoval.inventory, [{ _id: 'item-2' }]);
  assert.equal(secondRemoval, null);
});
