/**
 * Demo: Universal Connector + Gateway (catalog offline)
 *
 *   npx tsx examples/gateway-connector.ts
 */
import { OmniMCP, McpGateway } from "../packages/core/src/index.js";

async function main() {
  const omni = new OmniMCP();

  omni.registerLocal({
    name: "demo-echo",
    command: "node",
    args: ["-e", "process.stdin.resume()"], // placeholder — will fail connect, shows registry
  });

  omni.registerRemote({
    name: "termux-example",
    url: "https://example.invalid/mcp",
  });

  console.log(
    "Connectors:",
    omni.listConnectors().map((c) => `${c.id} [${c.source}]`),
  );

  const session = await omni.create("demo", {
    apps: ["github", "notion"],
    connect: false,
    includeConnectors: true,
  });

  console.log("Session servers:", session.servers.map((s) => s.name));
  console.log(
    "Catalog tools sample:",
    (await session.tools()).slice(0, 5).map((t) => t.name),
  );

  // Gateway can run with zero servers (health only)
  const gw = new McpGateway({ port: 3921 });
  gw.attach([]);
  const url = await gw.start();
  console.log("Gateway", url, gw.status());
  await gw.stop();

  await session.close();
  console.log("Sessions in store", omni.listSessions("demo").length);
}

main().catch(console.error);
