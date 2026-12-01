/**
 * Minimal session example — requires built core + e2b server + E2B_API_KEY
 *
 *   pnpm build
 *   E2B_API_KEY=e2b_xxx npx tsx examples/session-e2b.ts
 */
import { OmniMCP } from "../packages/core/src/index.js";

async function main() {
  const omni = new OmniMCP({
    env: { E2B_API_KEY: process.env.E2B_API_KEY ?? "" },
  });

  const session = await omni.create("demo", {
    apps: ["e2b-sandbox"],
    // connect: false  → catalog-only, no subprocess
  });

  console.log("apps", session.apps);
  console.log("connectionErrors", session.connectionErrors);

  const tools = await session.tools();
  console.log(
    "tools",
    tools.map((t) => t.name),
  );

  const found = await session.searchTools("sandbox");
  console.log(
    "search sandbox",
    found.map((t) => t.name),
  );

  // Uncomment when E2B_API_KEY is set and server builds:
  // const result = await session.execute("create_sandbox", {
  //   resolution: [1024, 768],
  // });
  // console.log(result);

  await session.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
