import { prisma } from '../models/prisma.js';
import {
  centsToDecimalString,
  decimalToCents,
  parseAmountToCents,
} from '../utils/money.js';
import {
  computeAccountBalanceCents,
  isSavingsAccountRecord,
} from './accountService.js';

const VALID_GOAL_STATUSES = new Set(['ACTIVE', 'COMPLETED', 'PAUSED']);

function createHttpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function serializeGoal(goal) {
  const targetCents = decimalToCents(goal.targetAmount);
  const currentCents = decimalToCents(goal.currentAmount);
  const remainingCents = Math.max(targetCents - currentCents, 0);
  const progressPercent =
    targetCents > 0
      ? Math.min(Math.round((currentCents / targetCents) * 1000) / 10, 100)
      : 0;

  return {
    ...goal,
    targetAmount: centsToDecimalString(targetCents),
    currentAmount: centsToDecimalString(currentCents),
    remainingAmount: centsToDecimalString(remainingCents),
    progressPercent,
  };
}

export async function listSavingsGoals(userId) {
  const [goals, recentTransactions] = await Promise.all([
    prisma.savingsGoal.findMany({
      where: { userId },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    }),
    prisma.transaction.findMany({
      where: {
        userId,
        type: { in: ['SAVINGS_DEPOSIT', 'SAVINGS_WITHDRAWAL'] },
      },
      include: {
        account: {
          select: {
            id: true,
            name: true,
            type: true,
            bankAccountType: true,
            bank: { select: { id: true, name: true } },
          },
        },
        transferAccount: {
          select: {
            id: true,
            name: true,
            type: true,
            bankAccountType: true,
            bank: { select: { id: true, name: true } },
          },
        },
        savingsGoal: { select: { id: true, name: true } },
      },
      orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
      take: 25,
    }),
  ]);

  let totalSavedCents = 0;
  let totalTargetCents = 0;
  let activeCount = 0;
  let completedCount = 0;

  for (const goal of goals) {
    totalSavedCents += decimalToCents(goal.currentAmount);
    totalTargetCents += decimalToCents(goal.targetAmount);
    if (goal.status === 'ACTIVE') activeCount += 1;
    if (goal.status === 'COMPLETED') completedCount += 1;
  }

  return {
    goals: goals.map(serializeGoal),
    recentTransactions: recentTransactions.map((tx) => ({
      ...tx,
      amount: centsToDecimalString(decimalToCents(tx.amount)),
    })),
    summary: {
      totalSaved: centsToDecimalString(totalSavedCents),
      totalTarget: centsToDecimalString(totalTargetCents),
      activeCount,
      completedCount,
    },
  };
}

export async function createSavingsGoal(
  userId,
  { name, targetAmount, targetDate, notes },
) {
  const trimmedName = typeof name === 'string' ? name.trim() : '';
  if (!trimmedName || trimmedName.length < 2) {
    throw createHttpError(400, 'Goal name must be at least 2 characters.');
  }

  const targetCents = parseAmountToCents(targetAmount, {
    allowZero: false,
    fieldName: 'Target amount',
  });

  let parsedDate = null;
  if (targetDate) {
    parsedDate = new Date(targetDate);
    if (Number.isNaN(parsedDate.getTime())) {
      throw createHttpError(400, 'Target date must be a valid date.');
    }
  }

  const existing = await prisma.savingsGoal.findUnique({
    where: { userId_name: { userId, name: trimmedName } },
    select: { id: true },
  });
  if (existing) {
    throw createHttpError(409, 'A savings goal with this name already exists.');
  }

  const created = await prisma.savingsGoal.create({
    data: {
      userId,
      name: trimmedName,
      targetAmount: centsToDecimalString(targetCents),
      currentAmount: '0.00',
      targetDate: parsedDate,
      notes: typeof notes === 'string' && notes.trim() ? notes.trim() : null,
      status: 'ACTIVE',
    },
  });

  return serializeGoal(created);
}

export async function updateSavingsGoal(userId, goalId, updates) {
  const existing = await prisma.savingsGoal.findFirst({
    where: { id: goalId, userId },
  });
  if (!existing) {
    throw createHttpError(404, 'Savings goal not found.');
  }

  const data = {};

  if (updates.name !== undefined) {
    const trimmedName = typeof updates.name === 'string' ? updates.name.trim() : '';
    if (!trimmedName || trimmedName.length < 2) {
      throw createHttpError(400, 'Goal name must be at least 2 characters.');
    }
    if (trimmedName !== existing.name) {
      const dup = await prisma.savingsGoal.findUnique({
        where: { userId_name: { userId, name: trimmedName } },
        select: { id: true },
      });
      if (dup) {
        throw createHttpError(409, 'A savings goal with this name already exists.');
      }
    }
    data.name = trimmedName;
  }

  if (updates.targetAmount !== undefined) {
    const targetCents = parseAmountToCents(updates.targetAmount, {
      allowZero: false,
      fieldName: 'Target amount',
    });
    data.targetAmount = centsToDecimalString(targetCents);
  }

  if (updates.status !== undefined) {
    if (!VALID_GOAL_STATUSES.has(updates.status)) {
      throw createHttpError(400, 'Invalid savings goal status.');
    }
    data.status = updates.status;
  }

  if (updates.notes !== undefined) {
    data.notes =
      typeof updates.notes === 'string' && updates.notes.trim()
        ? updates.notes.trim()
        : null;
  }

  const updated = await prisma.savingsGoal.update({
    where: { id: goalId },
    data,
  });

  return serializeGoal(updated);
}

export async function deleteSavingsGoal(userId, goalId) {
  const existing = await prisma.savingsGoal.findFirst({
    where: { id: goalId, userId },
  });
  if (!existing) {
    throw createHttpError(404, 'Savings goal not found.');
  }

  const txCount = await prisma.transaction.count({
    where: { userId, savingsGoalId: goalId },
  });

  if (txCount > 0 || decimalToCents(existing.currentAmount) > 0) {
    throw createHttpError(
      409,
      'Cannot delete a savings goal that has deposits or withdrawals. Pause or withdraw funds first.',
    );
  }

  await prisma.savingsGoal.delete({ where: { id: goalId } });
}

export async function recordSavingsMovement(
  userId,
  goalId,
  direction,
  {
    accountId,
    sourceAccountId,
    savingsAccountId,
    destinationAccountId,
    transferAccountId,
    amount,
    description,
    occurredAt,
  },
) {
  if (direction !== 'DEPOSIT' && direction !== 'WITHDRAW') {
    throw createHttpError(400, 'Savings movement direction must be DEPOSIT or WITHDRAW.');
  }

  const resolvedSourceId =
    direction === 'DEPOSIT'
      ? sourceAccountId || accountId
      : savingsAccountId || sourceAccountId || accountId;

  const resolvedDestinationId =
    direction === 'DEPOSIT'
      ? savingsAccountId || destinationAccountId || transferAccountId
      : destinationAccountId || transferAccountId;

  if (!resolvedSourceId || typeof resolvedSourceId !== 'string') {
    throw createHttpError(
      400,
      direction === 'DEPOSIT'
        ? 'Source spending account is required.'
        : 'Source savings account is required.',
    );
  }

  if (!resolvedDestinationId || typeof resolvedDestinationId !== 'string') {
    throw createHttpError(
      400,
      direction === 'DEPOSIT'
        ? 'Destination savings account is required.'
        : 'Destination spending account is required.',
    );
  }

  if (resolvedSourceId === resolvedDestinationId) {
    throw createHttpError(
      400,
      'Source and destination accounts must be different.',
    );
  }

  const amountCents = parseAmountToCents(amount, {
    allowZero: false,
    fieldName: 'Amount',
  });

  const parsedDate = occurredAt ? new Date(occurredAt) : new Date();
  if (Number.isNaN(parsedDate.getTime())) {
    throw createHttpError(400, 'Transaction date must be a valid date.');
  }

  const txType =
    direction === 'DEPOSIT' ? 'SAVINGS_DEPOSIT' : 'SAVINGS_WITHDRAWAL';

  let result;
  try {
    result = await prisma.$transaction(
      async (tx) => {
      const [goal, sourceAccount, destinationAccount] = await Promise.all([
        tx.savingsGoal.findFirst({ where: { id: goalId, userId } }),
        tx.account.findFirst({
          where: { id: resolvedSourceId, userId },
          select: {
            id: true,
            name: true,
            type: true,
            bankAccountType: true,
            initialBalance: true,
            allowOverdraft: true,
            isArchived: true,
          },
        }),
        tx.account.findFirst({
          where: { id: resolvedDestinationId, userId },
          select: {
            id: true,
            name: true,
            type: true,
            bankAccountType: true,
            initialBalance: true,
            allowOverdraft: true,
            isArchived: true,
          },
        }),
      ]);

      if (!goal) {
        throw createHttpError(404, 'Savings goal not found.');
      }
      if (!sourceAccount) {
        throw createHttpError(404, 'Source account not found.');
      }
      if (!destinationAccount) {
        throw createHttpError(404, 'Destination account not found.');
      }
      if (sourceAccount.isArchived || destinationAccount.isArchived) {
        throw createHttpError(400, 'Cannot use an archived account.');
      }

      const sourceIsSavings = isSavingsAccountRecord(sourceAccount);
      const destIsSavings = isSavingsAccountRecord(destinationAccount);

      if (direction === 'DEPOSIT') {
        if (sourceIsSavings) {
          throw createHttpError(
            400,
            'Source account for a savings deposit must be a normal spending account.',
          );
        }
        if (!destIsSavings) {
          throw createHttpError(
            400,
            'Destination account for a savings deposit must be a savings account.',
          );
        }
      } else {
        if (!sourceIsSavings) {
          throw createHttpError(
            400,
            'Source account for a savings withdrawal must be a savings account.',
          );
        }
        if (destIsSavings) {
          throw createHttpError(
            400,
            'Destination account for a savings withdrawal must be a normal spending account.',
          );
        }
      }

      const currentCents = decimalToCents(goal.currentAmount);
      const targetCents = decimalToCents(goal.targetAmount);

      if (direction === 'WITHDRAW' && amountCents > currentCents) {
        throw createHttpError(
          400,
          'Withdrawal amount exceeds the current saved amount in this goal.',
        );
      }

      const sourceBalanceCents = await computeAccountBalanceCents(
        tx,
        userId,
        sourceAccount.id,
        sourceAccount.initialBalance,
      );

      if (!sourceAccount.allowOverdraft && amountCents > sourceBalanceCents) {
        throw createHttpError(
          400,
          `Insufficient balance in ${sourceAccount.name}. Available: ${centsToDecimalString(sourceBalanceCents)} ETB.`,
        );
      }

      const destBalanceCents = await computeAccountBalanceCents(
        tx,
        userId,
        destinationAccount.id,
        destinationAccount.initialBalance,
      );

      const nextCents =
        direction === 'DEPOSIT'
          ? currentCents + amountCents
          : currentCents - amountCents;

      let nextStatus = goal.status;
      if (direction === 'DEPOSIT' && nextCents >= targetCents) {
        nextStatus = 'COMPLETED';
      } else if (
        direction === 'WITHDRAW' &&
        goal.status === 'COMPLETED' &&
        nextCents < targetCents
      ) {
        nextStatus = 'ACTIVE';
      }

      const updatedGoal = await tx.savingsGoal.update({
        where: { id: goal.id },
        data: {
          currentAmount: centsToDecimalString(nextCents),
          status: nextStatus,
        },
      });

      const defaultDescription =
        direction === 'DEPOSIT'
          ? `Savings deposit: ${sourceAccount.name} → ${destinationAccount.name} (${goal.name})`
          : `Savings withdrawal: ${sourceAccount.name} → ${destinationAccount.name} (${goal.name})`;

      const transaction = await tx.transaction.create({
        data: {
          userId,
          accountId: sourceAccount.id,
          transferAccountId: destinationAccount.id,
          savingsGoalId: goal.id,
          type: txType,
          amount: centsToDecimalString(amountCents),
          description:
            typeof description === 'string' && description.trim()
              ? description.trim()
              : defaultDescription,
          occurredAt: parsedDate,
        },
        include: {
          account: {
            select: {
              id: true,
              name: true,
              type: true,
              bankAccountType: true,
              bank: { select: { id: true, name: true } },
            },
          },
          transferAccount: {
            select: {
              id: true,
              name: true,
              type: true,
              bankAccountType: true,
              bank: { select: { id: true, name: true } },
            },
          },
          savingsGoal: { select: { id: true, name: true } },
        },
      });

      return {
        goal: serializeGoal(updatedGoal),
        transaction: {
          ...transaction,
          amount: centsToDecimalString(amountCents),
        },
        sourceBalance: centsToDecimalString(sourceBalanceCents - amountCents),
        destinationBalance: centsToDecimalString(destBalanceCents + amountCents),
      };
    },
    { isolationLevel: 'Serializable' },
  );
  } catch (error) {
    if (error?.code === 'P2034') {
      throw createHttpError(
        409,
        'Concurrent savings update detected. Please retry your request.',
      );
    }
    throw error;
  }

  return result;
}
