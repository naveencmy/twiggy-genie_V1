import serverlessExpress from "@codegenie/serverless-express";
import { GetParametersCommand, SSMClient } from "@aws-sdk/client-ssm";
import { app } from "./app.js";

type ServerlessHandler = (event: unknown, context: unknown) => Promise<unknown>;
type ServerlessExpressFn = (opts: { app: typeof app }) => ServerlessHandler;

const createServerlessExpress: ServerlessExpressFn =
  (serverlessExpress as unknown as { default?: ServerlessExpressFn }).default ??
  (serverlessExpress as unknown as ServerlessExpressFn);

let ssmHydrated = false;
let ssmClient: SSMClient | null = null;
let cachedHandler: ServerlessHandler | null = null;

async function ensureSsmLoaded(): Promise<void> {
  if (ssmHydrated) return;
  if (process.env.DATABASE_URL && process.env.JWT_SECRET) {
    ssmHydrated = true;
    return;
  }

  const prefix = (process.env.SSM_PREFIX || "/twiggy-genie/prod").replace(/\/$/, "");
  const names = [
    process.env.DATABASE_URL_PARAM || `${prefix}/DATABASE_URL`,
    process.env.JWT_SECRET_PARAM || `${prefix}/JWT_SECRET`,
    process.env.LLM_API_KEY_PARAM || `${prefix}/GROQ_API_KEY`,
    `${prefix}/GOOGLE_CLIENT_ID`,
    `${prefix}/GOOGLE_CLIENT_SECRET`,
    `${prefix}/GOOGLE_CALLBACK_URL`,
    `${prefix}/NEXT_PUBLIC_APP_URL`,
  ];

  const endpoint = process.env.AWS_ENDPOINT_URL?.trim();
  if (!ssmClient) {
    ssmClient = new SSMClient({
      region: process.env.AWS_REGION || "ap-south-1",
      ...(endpoint ? { endpoint } : {}),
    });
  }

  const res = await ssmClient.send(
    new GetParametersCommand({ Names: names, WithDecryption: true })
  );
  for (const p of res.Parameters ?? []) {
    if (!p.Name || !p.Value) continue;
    const key = p.Name.split("/").pop();
    if (key && !process.env[key]) {
      process.env[key] = p.Value;
    }
  }
  ssmHydrated = true;
}

export async function handler(event: unknown, context: unknown) {
  await ensureSsmLoaded();
  if (!cachedHandler) {
    cachedHandler = createServerlessExpress({ app });
  }
  const ev = event as {
    rawPath?: string;
    requestContext?: { stage?: string; http?: { path?: string } };
  };
  const stage = ev?.requestContext?.stage;
  if (stage && stage !== "$default") {
    const prefix = `/${stage}`;
    if (typeof ev.rawPath === "string" && ev.rawPath.startsWith(`${prefix}/`)) {
      ev.rawPath = ev.rawPath.slice(prefix.length);
    } else if (ev.rawPath === prefix) {
      ev.rawPath = "/";
    }
    if (ev.requestContext?.http?.path?.startsWith(`${prefix}/`)) {
      ev.requestContext.http.path = ev.requestContext.http.path.slice(prefix.length);
    } else if (ev.requestContext?.http?.path === prefix) {
      ev.requestContext.http.path = "/";
    }
  }
  return (cachedHandler as (e: unknown, c: unknown) => Promise<unknown>)(ev, context);
}
