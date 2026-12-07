const mode = process.env.RND_WORKER_MODE;
if (mode === "transport") {
  const { runTransport } = await import("./transport-worker.js");
  const receipt = await runTransport(fetch, process.env.RND_API_BASE_URL ?? "", process.env.RND_WORKER_TOKEN ?? "");
  console.log(receipt ? JSON.stringify(receipt) : "No transport job available.");
} else if (!mode || mode === "generation") {
  await import("./worker.js");
} else {
  throw new Error("Unknown RND_WORKER_MODE.");
}
export {};
