"use server";

import { requireActor } from "@/lib/auth/session";
import { runAction } from "@/lib/auth/action-wrapper";
import {
  approveRequest,
  confirmChanges,
  getRequest,
  getUseCase,
  listPendingApprovals,
  listUseCaseHistory,
  listUseCases,
  previewChanges,
  rejectRequest,
  requestRollback,
  searchRecords,
} from "@/engine/correction-service";

export async function listUseCasesAction() {
  const { actor, ctx } = await requireActor();
  return runAction(ctx.requestId, () => listUseCases(actor));
}

export async function getUseCaseAction(id: string) {
  const { actor, ctx } = await requireActor();
  return runAction(ctx.requestId, () => getUseCase(actor, id));
}

export async function searchRecordsAction(input: {
  useCaseId: string;
  filters: Record<string, unknown>;
  page?: number;
  operationId?: string;
  requestId?: string;
}) {
  const { actor, ctx } = await requireActor();
  return runAction(ctx.requestId, () => searchRecords(actor, input));
}

export async function previewChangesAction(input: {
  requestId: string;
  useCaseId: string;
  operations?: Record<
    string,
    { recordIds: string[]; proposedByRecord: Record<string, Record<string, unknown>> }
  >;
  recordIds?: string[];
  proposedByRecord?: Record<string, Record<string, unknown>>;
  operationId?: string;
}) {
  const { actor, ctx } = await requireActor();
  return runAction(ctx.requestId, () => previewChanges(actor, input));
}

export async function confirmChangesAction(input: { requestId: string; reason: string }) {
  const { actor, ctx } = await requireActor();
  return runAction(ctx.requestId, () => confirmChanges(actor, ctx, input));
}

export async function approveRequestAction(requestId: string) {
  const { actor, ctx } = await requireActor();
  return runAction(ctx.requestId, () => approveRequest(actor, ctx, requestId));
}

export async function rejectRequestAction(requestId: string, reason: string) {
  const { actor, ctx } = await requireActor();
  return runAction(ctx.requestId, () => rejectRequest(actor, requestId, reason));
}

export async function getRequestAction(requestId: string) {
  const { actor, ctx } = await requireActor();
  return runAction(ctx.requestId, () => getRequest(actor, requestId));
}

export async function listPendingApprovalsAction() {
  const { actor, ctx } = await requireActor();
  return runAction(ctx.requestId, () => listPendingApprovals(actor));
}

export async function listUseCaseHistoryAction(useCaseId: string) {
  const { actor, ctx } = await requireActor();
  return runAction(ctx.requestId, () => listUseCaseHistory(actor, useCaseId));
}

export async function requestRollbackAction(input: { requestId: string; reason: string }) {
  const { actor, ctx } = await requireActor();
  return runAction(ctx.requestId, () => requestRollback(actor, ctx, input));
}
