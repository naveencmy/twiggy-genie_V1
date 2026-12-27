const BASE_URL = (process.env.MCP_BASE_URL || "http://localhost:4000").replace(/\/$/, "");

async function main() {
  // 1. Unauthenticated /mcp must return 401
  const unauth = await fetch(`${BASE_URL}/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  });
  if (unauth.status !== 401) {
    throw new Error(`Expected 401 for unauthenticated /mcp, got ${unauth.status}`);
  }
  console.log("SMOKE_UNAUTH_401: PASS");

  // 2. Mint scoped eval token
  const tokenRes = await fetch(`${BASE_URL}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500,
    }),
  });
  if (!tokenRes.ok) {
    throw new Error(`Failed to mint eval token: ${tokenRes.status}`);
  }
  const { token } = await tokenRes.json();

  // 3. Verify tools/list via /mcp
  const toolsRes = await fetch(`${BASE_URL}/mcp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
  });
  if (!toolsRes.ok) {
    throw new Error(`tools/list failed: ${toolsRes.status}`);
  }
  const toolsText = await toolsRes.text();
  if (!toolsText.includes("search_restaurants") || !toolsText.includes("place_order")) {
    throw new Error("tools/list missing expected MCP tools");
  }
  console.log("SMOKE_TOOLS_LIST: PASS");

  // 4. Verify "Find safe veg dishes in Bengaluru under ₹300"
  const chatRes = await fetch(`${BASE_URL}/api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ message: "Find safe veg dishes in Bengaluru under ₹300" }),
  });
  if (!chatRes.ok) {
    throw new Error(`/api/chat failed: ${chatRes.status}`);
  }
  const chatText = await chatRes.text();
  if (!chatText.includes('"type":"dishes"')) {
    throw new Error("Expected dishes for 'Find safe veg dishes in Bengaluru under ₹300'");
  }
  console.log("SMOKE_BENGALURU_VEG_300: PASS");
}

main().catch((err) => {
  console.error("SMOKE_FAILED:", err);
  process.exit(1);
});
