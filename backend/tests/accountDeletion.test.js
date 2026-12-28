import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { prisma } from '../src/models/prisma.js';
import {
  deleteAccount,
  listAccountsWithBalances,
  updateAccount,
} from '../src/services/accountService.js';
import { centsToDecimalString, decimalToCents } from '../src/utils/money.js';

function createStore() {
  return {
    accounts: [],
    transactions: [],
    savingsGoals: [],
    loans: [],
    loanRepayments: [],
    failOnAccountUpdate: false,
    failOnAccountDelete: false,
  };
}

function matchesWhere(row, where = {}, dbState = null) {
  for (const [key, cond] of Object.entries(where)) {
    if (key === 'OR') {
      if (!cond.some((branch) => matchesWhere(row, branch, dbState))) return false;
      continue;
    }
    if (key === 'savingsGoal' && cond && typeof cond === 'object' && 'is' in cond) {
      const goal = dbState?.savingsGoals.find((g) => g.id === row.savingsGoalId);
      if (!goal || !matchesWhere(goal, cond.is, dbState)) return false;
      continue;
    }
    const val = row[key];
    if (cond === null) {
      if (val !== null && val !== undefined) return false;
      continue;
    }
    if (typeof cond === 'object' && cond !== null && !Array.isArray(cond)) {
      if ('in' in cond && !cond.in.includes(val)) return false;
      if ('not' in cond) {
        if (cond.not === null) {
          if (val === null || val === undefined) return false;
        } else if (val === cond.not) {
          return false;
        }
      }
      if ('gt' in cond && !(Number(val) > Number(cond.gt))) return false;
      continue;
    }
    if (val !== cond) return false;
  }
  return true;
}

function pickSelect(row, select, dbState) {
  if (!select) return { ...row };
  const out = {};
  for (const [key, val] of Object.entries(select)) {
    if (val === true) {
      out[key] = row[key];
    } else if (key === 'savingsGoal' && typeof val === 'object' && val.select) {
      const goal = dbState.savingsGoals.find((g) => g.id === row.savingsGoalId);
      out.savingsGoal = goal ? pickSelect(goal, val.select, dbState) : null;
    }
  }
  return out;
}

function attachPrismaStub(store) {
  function makeClient(dbState) {
    return {
      account: {
        async findMany({ where } = {}) {
          return dbState.accounts
            .filter((a) => matchesWhere(a, where, dbState))
            .map((a) => ({ ...a, bank: null }));
        },
        async findFirst({ where, select } = {}) {
          const found = dbState.accounts.find((a) => matchesWhere(a, where, dbState));
          return found ? pickSelect(found, select, dbState) : null;
        },
        async update({ where, data }) {
          if (dbState.failOnAccountUpdate) {
            throw new Error('Simulated DB update failure');
          }
          const idx = dbState.accounts.findIndex((a) => a.id === where.id);
          if (idx === -1) throw new Error('Account not found');
          dbState.accounts[idx] = { ...dbState.accounts[idx], ...data };
          return { ...dbState.accounts[idx] };
        },
        async delete({ where }) {
          if (dbState.failOnAccountDelete) {
            throw new Error('Simulated DB delete failure');
          }
          const idx = dbState.accounts.findIndex((a) => a.id === where.id);
          if (idx === -1) throw new Error('Account not found');
          const [removed] = dbState.accounts.splice(idx, 1);
          return removed;
        },
      },
      transaction: {
        async findFirst({ where, select } = {}) {
          const found = dbState.transactions.find((t) => matchesWhere(t, where, dbState));
          return found ? pickSelect(found, select, dbState) : null;
        },
        async count({ where } = {}) {
          return dbState.transactions.filter((t) => matchesWhere(t, where, dbState)).length;
        },
        async groupBy({ by, where, _sum }) {
          const matching = dbState.transactions.filter((t) => matchesWhere(t, where, dbState));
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
      loan: {
        async count({ where } = {}) {
          return dbState.loans.filter((l) => matchesWhere(l, where, dbState)).length;
        },
      },
      loanRepayment: {
        async count({ where } = {}) {
          return dbState.loanRepayments.filter((r) => matchesWhere(r, where, dbState)).length;
        },
      },
    };
  }

  const root = makeClient(store);
  prisma.account = root.account;
  prisma.transaction = root.transaction;
  prisma.loan = root.loan;
  prisma.loanRepayment = root.loanRepayment;
  prisma.$transaction = async (fn) => {
    const snapshot = structuredClone(store);
    const result = await fn(makeClient(snapshot));
    Object.assign(store, snapshot);
    return result;
  };
}

describe('Safe account deletion & archiving (P0 #2)', () => {
  const userId = 'user-1';
  const otherUserId = 'user-2';
  let store;

  beforeEach(() => {
    store = createStore();
    store.accounts = [
      {
        id: 'acc-active-tx',
        userId,
        bankId: null,
        name: 'Cash Wallet',
        type: 'CASH',
        bankAccountType: null,
        initialBalance: '5000.00',
        isArchived: false,
      },
      {
        id: 'acc-savings',
        userId,
        bankId: 'bank-1',
        name: 'CBE Savings',
        type: 'SAVINGS',
        bankAccountType: 'SAVINGS',
        initialBalance: '10000.00',
        isArchived: false,
      },
      {
        id: 'acc-empty',
        userId,
        bankId: null,
        name: 'Unused Wallet',
        type: 'OTHER',
        bankAccountType: null,
        initialBalance: '0.00',
        isArchived: false,
      },
      {
        id: 'acc-other-user',
        userId: otherUserId,
        bankId: null,
        name: 'Other User Wallet',
        type: 'CASH',
        bankAccountType: null,
        initialBalance: '2000.00',
        isArchived: false,
      },
    ];
    store.transactions = [
      {
        id: 'tx-1',
        userId,
        accountId: 'acc-active-tx',
        transferAccountId: null,
        savingsGoalId: null,
        type: 'EXPENSE',
        amount: '500.00',
      },
    ];
    attachPrismaStub(store);
  });

  it('prevents permanently deleting an account with transaction history', async () => {
    await assert.rejects(
      () => deleteAccount(userId, 'acc-active-tx'),
      (err) => err.statusCode === 409 && /Archive it instead/i.test(err.message),
    );
    assert.equal(store.accounts.length, 4);
    assert.equal(store.transactions.length, 1);
  });

  it('prevents permanently deleting an account linked to loans or repayments', async () => {
    store.loans.push({
      id: 'loan-1',
      userId,
      accountId: 'acc-empty',
      principalAmount: '1000.00',
    });

    await assert.rejects(
      () => deleteAccount(userId, 'acc-empty'),
      (err) => err.statusCode === 409 && /1 loan/i.test(err.message),
    );
    assert.ok(store.accounts.some((a) => a.id === 'acc-empty'));
  });

  it('allows permanently deleting an account with zero financial history', async () => {
    await deleteAccount(userId, 'acc-empty');
    assert.ok(!store.accounts.some((a) => a.id === 'acc-empty'));
  });

  it('archives an account with transaction history, preserves transactions, and excludes it from selectors and totals', async () => {
    const archived = await updateAccount(userId, 'acc-active-tx', { isArchived: true });
    assert.equal(archived.isArchived, true);
    // Historical transaction must stay intact
    assert.equal(store.transactions.length, 1);

    // Default listing (used by selectors) excludes archived accounts
    const activeOnly = await listAccountsWithBalances(userId);
    assert.ok(!activeOnly.accounts.some((a) => a.id === 'acc-active-tx'));
    assert.equal(activeOnly.availableBalance, '0.00');
    assert.equal(activeOnly.savingsBalance, '10000.00');
    assert.equal(activeOnly.totalMoney, '10000.00');

    // Including archived shows the account for history without inflating totals
    const withArchived = await listAccountsWithBalances(userId, { includeArchived: true });
    assert.ok(withArchived.accounts.some((a) => a.id === 'acc-active-tx'));
    assert.equal(withArchived.availableBalance, '0.00');
    assert.equal(withArchived.savingsBalance, '10000.00');
    assert.equal(withArchived.totalMoney, '10000.00');
  });

  it('prevents unauthorized deletion or archiving of another user account', async () => {
    await assert.rejects(
      () => deleteAccount(userId, 'acc-other-user'),
      (err) => err.statusCode === 404,
    );
    await assert.rejects(
      () => updateAccount(userId, 'acc-other-user', { isArchived: true }),
      (err) => err.statusCode === 404,
    );
    assert.equal(store.accounts.find((a) => a.id === 'acc-other-user')?.isArchived, false);
  });

  it('prevents archiving an account linked to an active savings goal with saved funds', async () => {
    store.savingsGoals.push({
      id: 'goal-1',
      userId,
      name: 'Emergency Fund',
      status: 'ACTIVE',
      currentAmount: '2000.00',
    });
    store.transactions.push({
      id: 'tx-save-1',
      userId,
      accountId: 'acc-active-tx',
      transferAccountId: 'acc-savings',
      savingsGoalId: 'goal-1',
      type: 'SAVINGS_DEPOSIT',
      amount: '2000.00',
    });

    await assert.rejects(
      () => updateAccount(userId, 'acc-savings', { isArchived: true }),
      (err) => err.statusCode === 409 && /Emergency Fund/i.test(err.message),
    );
    assert.equal(store.accounts.find((a) => a.id === 'acc-savings')?.isArchived, false);
  });

  it('rolls back without partial changes on database errors', async () => {
    store.failOnAccountUpdate = true;
    await assert.rejects(
      () => updateAccount(userId, 'acc-active-tx', { isArchived: true }),
      /Simulated DB update failure/,
    );
    assert.equal(store.accounts.find((a) => a.id === 'acc-active-tx')?.isArchived, false);

    store.failOnAccountDelete = true;
    await assert.rejects(
      () => deleteAccount(userId, 'acc-empty'),
      /Simulated DB delete failure/,
    );
    assert.ok(store.accounts.some((a) => a.id === 'acc-empty'));
  });
});
