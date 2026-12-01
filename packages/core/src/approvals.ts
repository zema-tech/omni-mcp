/**
 * Approvals — gate risky tool calls before MCP execution.
 *
 * Inspired by Executor (tools and approvals: always / never / risky).
 */

export type ApprovalPolicy = "never" | "always" | "risky";

export type ApprovalStatus = "pending" | "approved" | "denied" | "expired";

export interface ApprovalRequest {
  id: string;
  sessionId: string;
  userId: string;
  toolName: string;
  appId?: string;
  args: Record<string, unknown>;
  policy: ApprovalPolicy;
  reason: string;
  status: ApprovalStatus;
  createdAt: string;
  resolvedAt?: string;
}

export interface ApprovalDecision {
  requestId: string;
  approved: boolean;
  note?: string;
}

/** Heuristic: tool names that look destructive / privileged */
const RISKY_NAME =
  /^(shell|exec|run_code|delete|remove|write|move|tap|click|long_press|sms|call|camera|ui_|execute_computer)/i;

export function isRiskyToolName(toolName: string): boolean {
  return RISKY_NAME.test(toolName);
}

export function needsApproval(
  policy: ApprovalPolicy | undefined,
  toolName: string,
): { required: boolean; reason: string } {
  const p = policy ?? "risky";
  if (p === "never") {
    return { required: false, reason: "policy=never" };
  }
  if (p === "always") {
    return { required: true, reason: "policy=always" };
  }
  // risky
  if (isRiskyToolName(toolName)) {
    return { required: true, reason: `policy=risky; tool "${toolName}" matches risk heuristic` };
  }
  return { required: false, reason: "policy=risky; tool not flagged" };
}

export class ApprovalQueue {
  private byId = new Map<string, ApprovalRequest>();
  /** Waiters: requestId → resolve */
  private waiters = new Map<
    string,
    { resolve: (ok: boolean) => void; timer?: ReturnType<typeof setTimeout> }
  >();

  create(input: {
    sessionId: string;
    userId: string;
    toolName: string;
    appId?: string;
    args: Record<string, unknown>;
    policy: ApprovalPolicy;
    reason: string;
  }): ApprovalRequest {
    const id = `apr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const req: ApprovalRequest = {
      id,
      sessionId: input.sessionId,
      userId: input.userId,
      toolName: input.toolName,
      appId: input.appId,
      args: input.args,
      policy: input.policy,
      reason: input.reason,
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    this.byId.set(id, req);
    return req;
  }

  listPending(sessionId?: string, userId?: string): ApprovalRequest[] {
    return [...this.byId.values()].filter(
      (r) =>
        r.status === "pending" &&
        (!sessionId || r.sessionId === sessionId) &&
        (!userId || r.userId === userId),
    );
  }

  get(id: string): ApprovalRequest | undefined {
    return this.byId.get(id);
  }

  /**
   * Block until approve/deny or timeout.
   * Returns true if approved.
   */
  waitForDecision(requestId: string, timeoutMs = 120_000): Promise<boolean> {
    const existing = this.byId.get(requestId);
    if (!existing) return Promise.resolve(false);
    if (existing.status === "approved") return Promise.resolve(true);
    if (existing.status === "denied" || existing.status === "expired") {
      return Promise.resolve(false);
    }

    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        const r = this.byId.get(requestId);
        if (r && r.status === "pending") {
          r.status = "expired";
          r.resolvedAt = new Date().toISOString();
        }
        this.waiters.delete(requestId);
        resolve(false);
      }, timeoutMs);

      this.waiters.set(requestId, {
        resolve: (ok) => {
          clearTimeout(timer);
          resolve(ok);
        },
        timer,
      });
    });
  }

  decide(decision: ApprovalDecision): ApprovalRequest {
    const r = this.byId.get(decision.requestId);
    if (!r) throw new Error(`Unknown approval request ${decision.requestId}`);
    if (r.status !== "pending") {
      throw new Error(`Approval ${decision.requestId} already ${r.status}`);
    }
    r.status = decision.approved ? "approved" : "denied";
    r.resolvedAt = new Date().toISOString();
    const waiter = this.waiters.get(decision.requestId);
    if (waiter) {
      if (waiter.timer) clearTimeout(waiter.timer);
      waiter.resolve(decision.approved);
      this.waiters.delete(decision.requestId);
    }
    return r;
  }
}

export const defaultApprovalQueue = new ApprovalQueue();

/** Error thrown when execute needs approval and auto-wait is disabled */
export class ApprovalRequiredError extends Error {
  readonly request: ApprovalRequest;
  constructor(request: ApprovalRequest) {
    super(
      `Approval required for tool "${request.toolName}" (${request.id}): ${request.reason}`,
    );
    this.name = "ApprovalRequiredError";
    this.request = request;
  }
}
