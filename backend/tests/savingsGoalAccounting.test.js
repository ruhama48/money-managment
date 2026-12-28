import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { prisma } from '../src/models/prisma.js';
import { listAccountsWithBalances } from '../src/services/accountService.js';
import { recordSavingsMovement } from '../src/services/savingsGoalService.js';
import { centsToDecimalString, decimalToCents } from '../src/utils/money.js';

/**
 * Lightweight in-memory Prisma stub that faithfully executes the exact queries
 * used by `accountService` and `savingsGoalService` (including transactional
 * snapshot/rollback and serialization conflict simulation).
 */
function createInMemoryStore() {
  return {
    accounts: [],
    savingsGoals: [],
    transactions: [],
    nextTxId: 1,
    failOnTransactionCreate: false,
    simulateSerializationConflict: false,
  };
}

function matchesWhere(row, where = {}) {
  for (const [key, cond] of Object.entries(where)) {
    const val = row[key];
    if (cond === null) {
      if (val !== null && val !== undefined) return false;
      continue;
    }
    if (typeof cond === 'object' && cond !== null && !Array.isArray(cond)) {
      if ('in' in cond) {
        if (!cond.in.includes(val)) return false;
      } else if ('not' in cond) {
        if (cond.not === null) {
          if (val === null || val === undefined) return false;
        } else if (val === cond.not) {
          return false;
        }
      }
      continue;
    }
    if (val !== cond) return false;
  }
  return true;
}

function pickSelect(row, select) {
  if (!select) return { ...row };
  const out = {};
  for (const [key, enabled] of Object.entries(select)) {
    if (enabled) out[key] = row[key];
  }
  return out;
}

function attachPrismaStub(store) {
  function makeClient(dbState) {
    return {
      account: {
        async findMany({ where } = {}) {
          return dbState.accounts
            .filter((a) => matchesWhere(a, where))
            .map((a) => ({ ...a, bank: null }));
        },
        async findFirst({ where, select } = {}) {
          const found = dbState.accounts.find((a) => matchesWhere(a, where));
          return found ? pickSelect(found, select) : null;
        },
      },
      savingsGoal: {
        async findFirst({ where } = {}) {
          const found = dbState.savingsGoals.find((g) => matchesWhere(g, where));
          return found ? { ...found } : null;
        },
        async update({ where, data }) {
          const idx = dbState.savingsGoals.findIndex((g) => g.id === where.id);
          if (idx === -1) throw new Error('Goal not found');
          dbState.savingsGoals[idx] = { ...dbState.savingsGoals[idx], ...data };
          return { ...dbState.savingsGoals[idx] };
        },
      },
      transaction: {
        async create({ data }) {
          if (dbState.failOnTransactionCreate) {
            throw new Error('Simulated DB write failure');
          }
          const created = {
            id: `tx-${dbState.nextTxId++}`,
            createdAt: new Date(),
            updatedAt: new Date(),
            transferAccountId: null,
            categoryId: null,
            savingsGoalId: null,
            loanId: null,
            description: null,
            referenceNumber: null,
            ...data,
          };
          dbState.transactions.push(created);
          return {
            ...created,
            account: dbState.accounts.find((a) => a.id === created.accountId) ?? null,
            transferAccount: created.transferAccountId
              ? dbState.accounts.find((a) => a.id === created.transferAccountId) ?? null
              : null,
            savingsGoal: created.savingsGoalId
              ? dbState.savingsGoals.find((g) => g.id === created.savingsGoalId) ?? null
              : null,
          };
        },
        async aggregate({ where, _sum }) {
          const matching = dbState.transactions.filter((t) => matchesWhere(t, where));
          let totalCents = 0;
          for (const tx of matching) {
            totalCents += decimalToCents(tx.amount);
          }
          return {
            _sum: _sum?.amount ? { amount: matching.length ? centsToDecimalString(totalCents) : null } : {},
          };
        },
        async groupBy({ by, where, _sum }) {
          const matching = dbState.transactions.filter((t) => matchesWhere(t, where));
          const buckets = new Map();
          for (const tx of matching) {
            const key = by.map((k) => tx[k] ?? '__NULL__').join('|');
            const existing = buckets.get(key) ?? {
              keyObj: Object.fromEntries(by.map((k) => [k, tx[k] ?? null])),
              totalCents: 0,
            };
            existing.totalCents += decimalToCents(tx.amount);
            buckets.set(key, existing);
          }
          return Array.from(buckets.values()).map(({ keyObj, totalCents }) => ({
            ...keyObj,
            _sum: _sum?.amount ? { amount: centsToDecimalString(totalCents) } : {},
          }));
        },
      },
    };
  }

  const rootClient = makeClient(store);
  prisma.account = rootClient.account;
  prisma.savingsGoal = rootClient.savingsGoal;
  prisma.transaction = rootClient.transaction;
  prisma.$transaction = async (fn) => {
    if (store.simulateSerializationConflict) {
      const err = new Error('could not serialize access due to concurrent update');
      err.code = 'P2034';
      throw err;
    }

    // Clone state for atomic rollback on error
    const snapshot = {
      accounts: structuredClone(store.accounts),
      savingsGoals: structuredClone(store.savingsGoals),
      transactions: structuredClone(store.transactions),
      nextTxId: store.nextTxId,
      failOnTransactionCreate: store.failOnTransactionCreate,
    };

    const txClient = makeClient(snapshot);
    const result = await fn(txClient);

    // Commit snapshot on success
    store.accounts = snapshot.accounts;
    store.savingsGoals = snapshot.savingsGoals;
    store.transactions = snapshot.transactions;
    store.nextTxId = snapshot.nextTxId;
    return result;
  };
}

describe('SavingsGoal balance accounting (P0 #1)', () => {
  const userId = 'user-1';
  const otherUserId = 'user-2';
  let store;

  beforeEach(() => {
    store = createInMemoryStore();
    store.accounts = [
      {
        id: 'acc-normal',
        userId,
        bankId: null,
        name: 'Cash Wallet',
        type: 'CASH',
        bankAccountType: null,
        initialBalance: '10000.00',
        allowOverdraft: false,
        isArchived: false,
      },
      {
        id: 'acc-savings',
        userId,
        bankId: 'bank-1',
        name: 'CBE Savings',
        type: 'SAVINGS',
        bankAccountType: 'SAVINGS',
        initialBalance: '5000.00',
        allowOverdraft: false,
        isArchived: false,
      },
      {
        id: 'acc-other-user',
        userId: otherUserId,
        bankId: null,
        name: 'Other User Savings',
        type: 'SAVINGS',
        bankAccountType: 'SAVINGS',
        initialBalance: '9000.00',
        allowOverdraft: false,
        isArchived: false,
      },
    ];
    store.savingsGoals = [
      {
        id: 'goal-1',
        userId,
        name: 'Emergency Fund',
        targetAmount: '10000.00',
        currentAmount: '0.00',
        status: 'ACTIVE',
      },
    ];
    attachPrismaStub(store);
  });

  it('handles full deposit & withdrawal scenario while keeping total money unchanged', async () => {
    // Initial state: Normal 10,000, Savings 5,000, Total 15,000
    const initial = await listAccountsWithBalances(userId);
    assert.equal(initial.availableBalance, '10000.00');
    assert.equal(initial.savingsBalance, '5000.00');
    assert.equal(initial.totalMoney, '15000.00');

    // Deposit 2,000 ETB from normal account into savings account for goal-1
    const depositRes = await recordSavingsMovement(userId, 'goal-1', 'DEPOSIT', {
      sourceAccountId: 'acc-normal',
      savingsAccountId: 'acc-savings',
      amount: '2000.00',
    });

    assert.equal(depositRes.goal.currentAmount, '2000.00');
    assert.equal(depositRes.sourceBalance, '8000.00');
    assert.equal(depositRes.destinationBalance, '7000.00');
    assert.equal(depositRes.transaction.accountId, 'acc-normal');
    assert.equal(depositRes.transaction.transferAccountId, 'acc-savings');

    const afterDeposit = await listAccountsWithBalances(userId);
    assert.equal(afterDeposit.availableBalance, '8000.00');
    assert.equal(afterDeposit.savingsBalance, '7000.00');
    assert.equal(afterDeposit.totalMoney, '15000.00');

    // Withdraw 500 ETB from goal-1 (savings account -> normal account)
    const withdrawRes = await recordSavingsMovement(userId, 'goal-1', 'WITHDRAW', {
      savingsAccountId: 'acc-savings',
      destinationAccountId: 'acc-normal',
      amount: '500.00',
    });

    assert.equal(withdrawRes.goal.currentAmount, '1500.00');
    assert.equal(withdrawRes.sourceBalance, '6500.00');
    assert.equal(withdrawRes.destinationBalance, '8500.00');
    assert.equal(withdrawRes.transaction.accountId, 'acc-savings');
    assert.equal(withdrawRes.transaction.transferAccountId, 'acc-normal');

    const afterWithdraw = await listAccountsWithBalances(userId);
    assert.equal(afterWithdraw.availableBalance, '8500.00');
    assert.equal(afterWithdraw.savingsBalance, '6500.00');
    assert.equal(afterWithdraw.totalMoney, '15000.00');
  });

  it('rejects insufficient balance on deposit unless allowOverdraft is true', async () => {
    await assert.rejects(
      () =>
        recordSavingsMovement(userId, 'goal-1', 'DEPOSIT', {
          sourceAccountId: 'acc-normal',
          savingsAccountId: 'acc-savings',
          amount: '15000.00',
        }),
      (err) => err.statusCode === 400 && /Insufficient balance/i.test(err.message),
    );

    // Enable overdraft and verify deposit succeeds
    store.accounts[0].allowOverdraft = true;
    const res = await recordSavingsMovement(userId, 'goal-1', 'DEPOSIT', {
      sourceAccountId: 'acc-normal',
      savingsAccountId: 'acc-savings',
      amount: '12000.00',
    });
    assert.equal(res.sourceBalance, '-2000.00');
    assert.equal(res.destinationBalance, '17000.00');
    const overview = await listAccountsWithBalances(userId);
    assert.equal(overview.totalMoney, '15000.00');
  });

  it('rejects unauthorized account access', async () => {
    await assert.rejects(
      () =>
        recordSavingsMovement(userId, 'goal-1', 'DEPOSIT', {
          sourceAccountId: 'acc-normal',
          savingsAccountId: 'acc-other-user',
          amount: '1000.00',
        }),
      (err) => err.statusCode === 404,
    );
  });

  it('rejects wrong account types and identical accounts', async () => {
    // Deposit into a non-savings account
    store.accounts.push({
      id: 'acc-normal-2',
      userId,
      bankId: null,
      name: 'Telebirr',
      type: 'MOBILE_MONEY',
      bankAccountType: null,
      initialBalance: '0.00',
      allowOverdraft: false,
      isArchived: false,
    });

    await assert.rejects(
      () =>
        recordSavingsMovement(userId, 'goal-1', 'DEPOSIT', {
          sourceAccountId: 'acc-normal',
          savingsAccountId: 'acc-normal-2',
          amount: '100.00',
        }),
      (err) => err.statusCode === 400 && /must be a savings account/i.test(err.message),
    );

    // Deposit from a savings account
    await assert.rejects(
      () =>
        recordSavingsMovement(userId, 'goal-1', 'DEPOSIT', {
          sourceAccountId: 'acc-savings',
          savingsAccountId: 'acc-savings',
          amount: '100.00',
        }),
      (err) => err.statusCode === 400 && /must be different/i.test(err.message),
    );

    // Withdraw from a normal account
    store.savingsGoals[0].currentAmount = '500.00';
    await assert.rejects(
      () =>
        recordSavingsMovement(userId, 'goal-1', 'WITHDRAW', {
          savingsAccountId: 'acc-normal',
          destinationAccountId: 'acc-normal-2',
          amount: '100.00',
        }),
      (err) => err.statusCode === 400 && /must be a savings account/i.test(err.message),
    );
  });

  it('preserves legacy single-account SAVINGS_WITHDRAWAL history accurately', async () => {
    // Legacy row where transferAccountId is null (credited accountId)
    store.transactions.push({
      id: 'tx-legacy-w',
      userId,
      accountId: 'acc-normal',
      transferAccountId: null,
      type: 'SAVINGS_WITHDRAWAL',
      amount: '400.00',
    });

    const overview = await listAccountsWithBalances(userId);
    assert.equal(overview.availableBalance, '10400.00');
    assert.equal(overview.savingsBalance, '5000.00');
  });

  it('maps concurrent serialization conflicts (P2034) to HTTP 409', async () => {
    store.simulateSerializationConflict = true;
    await assert.rejects(
      () =>
        recordSavingsMovement(userId, 'goal-1', 'DEPOSIT', {
          sourceAccountId: 'acc-normal',
          savingsAccountId: 'acc-savings',
          amount: '1000.00',
        }),
      (err) => err.statusCode === 409 && /Concurrent savings update/i.test(err.message),
    );
  });

  it('rolls back goal progress if transaction creation fails', async () => {
    store.failOnTransactionCreate = true;
    await assert.rejects(
      () =>
        recordSavingsMovement(userId, 'goal-1', 'DEPOSIT', {
          sourceAccountId: 'acc-normal',
          savingsAccountId: 'acc-savings',
          amount: '2000.00',
        }),
      /Simulated DB write failure/,
    );

    assert.equal(store.savingsGoals[0].currentAmount, '0.00');
    assert.equal(store.transactions.length, 0);
    const overview = await listAccountsWithBalances(userId);
    assert.equal(overview.totalMoney, '15000.00');
  });

  it('rejects withdrawing more than the saved amount in the goal', async () => {
    store.savingsGoals[0].currentAmount = '300.00';
    await assert.rejects(
      () =>
        recordSavingsMovement(userId, 'goal-1', 'WITHDRAW', {
          savingsAccountId: 'acc-savings',
          destinationAccountId: 'acc-normal',
          amount: '500.00',
        }),
      (err) => err.statusCode === 400 && /exceeds the current saved amount/i.test(err.message),
    );
  });
});
