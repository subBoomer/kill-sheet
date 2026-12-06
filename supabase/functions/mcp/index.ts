// Kill sheet - MCP endpoint for a student's own agent.
//
// Stateless JSON-RPC over HTTP. It forwards tool calls to the same database
// functions the app uses, with the anon key, so every gate applies exactly as
// it does in the browser. It never holds a service key: a service key would
// walk through confirm_verbs and make "the agent cannot confirm" a promise
// instead of a property of the database.
//
// Deliberately absent: start_session and set_answers. Both would let an agent
// mint or overwrite the person's key, which is the one thing the split exists
// to prevent. Sessions are started in the app; answers are typed by the person.
//
// No backticks and no template placeholders anywhere in this file: it is
// embedded as a string when deployed.

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type, mcp-protocol-version",
  "access-control-allow-methods": "POST, GET, OPTIONS",
};

const str = (description: string) => ({ type: "string", description });
const obj = (properties: Record<string, unknown>, required: string[]) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

const RULES = {
  patterns: ["open the shelf", "rent idle capacity", "connect your customers", "expose the expertise", "data as a service", "agents as participants"],
  models: ["Exchange", "Maker", "Experience", "AI agent"],
  tests: [
    { key: "definition", question: "Remove the founder. Does the value survive because two outside groups keep meeting?", fails: "No" },
    { key: "core", question: "Can the core interaction be written as producer, value unit, consumer, in one line?", fails: "Incomplete" },
    { key: "first_side", question: "Which side exists today, with evidence?", fails: "neither" },
    { key: "leakage", question: "After the first exchange, why do they not go direct?", fails: "nothing" },
    { key: "constraint", question: "Does it remove the verb that costs hours every time?", fails: "no" },
  ],
  statuses: ["PASS", "WEAK", "FAIL", "NO EVIDENCE"],
  statusRule: "Evidence under 20 characters, or no source, gives NO EVIDENCE. A failing answer gives FAIL. A pass resting on an assumption gives WEAK. A pass resting on customer or records gives PASS.",
  paths: ["INCOMPLETE", "NOT_PLATFORM", "NO_FIRST_SIDE", "LEAKS", "UNDEFINED", "WRONG_PROBLEM", "SURVIVES"],
  verdicts: ["HYPOTHESIS WITH ASSUMPTIONS", "HYPOTHESIS WITH NO ASSUMPTIONS", "NOT A PLATFORM YET", "KILLED", "INCOMPLETE"],
  rule: "The verdict is computed from the person's confirmed inputs by fixed logic. You never decide whether a test passes, and evidence is never invented: it comes from their records or a customer."
};

const TOOLS = [
  {
    name: "read_rules",
    description:
      "The sheet's fixed vocabulary and rules: six patterns, four models, five tests with the answer that fails each, the four statuses, seven paths and five verdicts. Read this before proposing anything, so you use the sheet's words rather than inventing your own.",
    inputSchema: obj({}, []),
  },
  {
    name: "session_state",
    description:
      "Read the current state of one session: its state code, the answers so far, and the five test statuses if scored. Safe at any time. Never reveals either key.",
    inputSchema: obj({ code: str("The six-character session code the person shows you.") }, ["code"]),
  },
  {
    name: "interpret_work",
    description:
      "Propose the four verbs of the person's work and which one costs hours. Writes S1 and stops: the person must confirm in the app before anything else happens.",
    inputSchema: obj({
      code: str("Session code."),
      agent_key: str("The agent key from the person's sheet."),
      verbs: { type: "array", items: { type: "string" }, minItems: 4, maxItems: 4, description: "Four verbs, in the person's own words." },
    }, ["code", "agent_key", "verbs"]),
  },
  {
    name: "generate_candidates",
    description:
      "Propose one to three platform ideas for a confirmed session. Each needs an idea sentence, a pattern from the seven, and a model from the four. Recorded as suggestions, not facts.",
    inputSchema: obj({
      code: str("Session code."),
      agent_key: str("The agent key."),
      candidates: {
        type: "array", minItems: 1, maxItems: 3,
        items: obj({
          idea: str("One sentence."),
          pattern: str("Open the shelf, rent idle capacity, connect your customers, expose the expertise, data as a service, or agents as participants."),
          model: str("Exchange, Maker, Experience or AI agent."),
        }, ["idea", "pattern", "model"]),
      },
    }, ["code", "agent_key", "candidates"]),
  },
  {
    name: "run_variation",
    description:
      "Record which input the answer turns on, so the person knows what to check first.",
    inputSchema: obj({
      code: str("Session code."),
      agent_key: str("The agent key."),
      variation: obj({
        load_bearing: str("The input that flips the answer."),
        explanation: str("What changes when it is flipped, in one sentence."),
      }, ["load_bearing"]),
    }, ["code", "agent_key", "variation"]),
  },
  {
    name: "draft_evidence",
    description:
      "Draft one sentence of evidence for a test, for the person to accept or rewrite. Returns text only and writes nothing: evidence must come from the person's records or a customer, never from a model.",
    inputSchema: obj({
      code: str("Session code."),
      test: str("definition, core, first_side, leakage or constraint."),
      context: str("What the person has told you that bears on this test."),
    }, ["code", "test", "context"]),
  },
  {
    name: "score_tests",
    description:
      "Ask the database to compute the five statuses, the path and the verdict from the evidence on the sheet. The server decides; you do not. Fails until every test has an answer and a source.",
    inputSchema: obj({ code: str("Session code.") }, ["code"]),
  },
  {
    name: "publish_result",
    description: "Mark a scored session as published and return the result. Requires the agent key.",
    inputSchema: obj({
      code: str("Session code."),
      agent_key: str("The agent key."),
    }, ["code", "agent_key"]),
  },
];

async function rpc(name: string, body: unknown) {
  const res = await fetch(SUPABASE_URL + "/rest/v1/rpc/" + name, {
    method: "POST",
    headers: { apikey: ANON, authorization: "Bearer " + ANON, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    return { ok: false, error: "rpc " + name + " failed: HTTP " + res.status + " " + text.slice(0, 200) };
  }
  return text ? JSON.parse(text) : { ok: true };
}

async function sessionRow(code: string) {
  const res = await fetch(
    SUPABASE_URL + "/rest/v1/sessions?code=eq." + encodeURIComponent(code) + "&select=code,state,data,updated_at",
    { headers: { apikey: ANON } },
  );
  const rows = await res.json();
  return rows && rows[0];
}

async function callTool(name: string, args: Record<string, any>) {
  switch (name) {
    case "read_rules":
      return { ok: true, rules: RULES };
    case "session_state": {
      const row = await sessionRow(args.code);
      if (!row) return { ok: false, error: "no such session", next: "check the code with the person" };
      return { ok: true, code: row.code, state: row.state, updated_at: row.updated_at, data: row.data };
    }
    case "interpret_work":
      return await rpc("interpret_ok", { p_code: args.code, p_agent_key: args.agent_key, p_verbs: args.verbs });
    case "generate_candidates":
      return await rpc("generate_candidates", { p_code: args.code, p_agent_key: args.agent_key, p_candidates: args.candidates });
    case "run_variation":
      return await rpc("record_variation", { p_code: args.code, p_agent_key: args.agent_key, p_variation: args.variation });
    case "publish_result":
      return await rpc("publish_result", { p_code: args.code, p_agent_key: args.agent_key });
    case "score_tests":
      return await rpc("score_tests", { p_code: args.code });
    case "draft_evidence": {
      const row = await sessionRow(args.code);
      if (!row) return { ok: false, error: "no such session" };
      return {
        ok: true,
        writes: false,
        draft: ("Evidence for " + args.test + ": " + args.context).slice(0, 240),
        next: "Ask the person to rewrite this in their own words and attach it in the app with a source.",
      };
    }
    default:
      return { ok: false, error: "unknown tool " + name };
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "content-type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method === "GET") {
    return json({ ok: true, tools: TOOLS.map((t) => t.name) });
  }

  let msg: any;
  try {
    msg = await req.json();
  } catch {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } });
  }

  const one = async (m: any) => {
    const { method, params } = m;
    if (method === "initialize") {
      return {
        protocolVersion: params?.protocolVersion || "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "kill-sheet", version: "1.0.0" },
        instructions:
          "This server holds one person's kill sheet. Call read_rules first so you use the sheet's own vocabulary. " +
          "You may interpret their work, propose ideas, record a variation, draft evidence and ask for scoring. " +
          "You cannot confirm, choose or attach evidence: only the person, in the app, can. " +
          "Every call that is out of order returns blocked_by and a next step; surface that as a question to the person rather than retrying.",
      };
    }
    if (method === "notifications/initialized" || method === "notifications/cancelled") return null;
    if (method === "ping") return {};
    if (method === "tools/list") return { tools: TOOLS };
    if (method === "tools/call") {
      const name = params?.name;
      if (!TOOLS.some((t) => t.name === name)) {
        throw { code: -32602, message: "unknown tool " + name };
      }
      const out = await callTool(name, params?.arguments || {});
      return {
        content: [{ type: "text", text: JSON.stringify(out, null, 2) }],
        isError: out && out.ok === false,
        structuredContent: out,
      };
    }
    throw { code: -32601, message: "method " + method + " not found" };
  };

  try {
    if (Array.isArray(msg)) {
      const out = [];
      for (const m of msg) {
        const r = await one(m);
        if (r !== null) out.push({ jsonrpc: "2.0", id: m.id, result: r });
      }
      return json(out);
    }
    const result = await one(msg);
    if (result === null) return new Response("", { status: 202, headers: CORS });
    return json({ jsonrpc: "2.0", id: msg.id ?? null, result });
  } catch (e: any) {
    return json({ jsonrpc: "2.0", id: msg?.id ?? null, error: { code: e?.code ?? -32603, message: e?.message ?? "internal error" } });
  }
});
