/**
 * Demo accounts + approvals without needing a live MCP server.
 *
 *   npx tsx examples/accounts-approvals.ts
 */
import {
  OmniMCP,
  ApprovalRequiredError,
} from "../packages/core/src/index.js";

async function main() {
  const omni = new OmniMCP();

  const acc = omni.linkAccount({
    userId: "demo",
    provider: "e2b",
    label: "demo-key",
    secrets: { E2B_API_KEY: "e2b_fake_for_demo" },
  });
  console.log("linked", acc);

  const session = await omni.create("demo", {
    apps: ["e2b-sandbox"],
    connect: false, // catalog only
    waitForApproval: false,
  });

  console.log("accounts", session.listAccounts());

  try {
    await session.execute("run_code", { code: "print('hi')" });
  } catch (e) {
    if (e instanceof ApprovalRequiredError) {
      console.log("pending", e.request.id, e.request.reason);
      session.approve(e.request.id);
      console.log("approved; re-run would proceed if MCP were connected");
    } else {
      console.log("expected offline MCP or other:", (e as Error).message);
    }
  }

  // Blocking style with concurrent approve
  const session2 = await omni.create("demo", {
    apps: ["e2b-sandbox"],
    connect: false,
    waitForApproval: true,
    approvalTimeoutMs: 5_000,
  });

  const execPromise = session2.execute("cleanup_sandbox", { sandboxId: "x" });
  setTimeout(() => {
    const p = session2.pendingApprovals();
    console.log("pending list", p.map((r) => r.toolName));
    if (p[0]) session2.deny(p[0].id, "demo deny");
  }, 100);

  try {
    await execPromise;
  } catch (e) {
    console.log("denied/timeout as expected:", (e as Error).message);
  }

  await session.close();
  await session2.close();
}

main().catch(console.error);
