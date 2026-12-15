import { validate } from "./trace.js";
function sample(name, records) {
  return validate({
    name,
    spans: records.map(
      ([parent, service, operation, start, duration, error], i) => ({
        id: String(i),
        parent: parent === null ? null : String(parent),
        service,
        operation,
        start,
        duration,
        error,
      }),
    ),
  });
}
function checkout(failed) {
  const extra = failed ? 900 : 0;
  return sample("POST /checkout", [
    [null, "gateway", "POST /checkout", 0, 380 + extra],
    [0, "auth", "Verify session", 12, 54],
    [0, "orders", "Create order", 76, 292 + extra],
    [2, "inventory", "Reserve stock", 90, 92],
    [2, "pricing", "Calculate tax", 96, 63],
    [
      2,
      "payments",
      "Authorize card",
      196,
      120 + extra,
      failed ? "Upstream timeout after 1,000 ms" : undefined,
    ],
    [5, "vault", "Read token", 205, 32],
    [2, "postgres", "Write order state", 322 + extra, 31],
  ]);
}
export const examples = [
  checkout(true),
  sample("GET /products", [
    [null, "gateway", "GET /products", 0, 184],
    [0, "catalog", "List products", 20, 139],
    [1, "redis", "Cache lookup", 28, 17],
    [1, "postgres", "Fetch products", 49, 98],
  ]),
  sample("POST /login", [
    [null, "gateway", "POST /login", 0, 712],
    [0, "auth", "Validate credentials", 10, 667],
    [1, "postgres", "Read user", 17, 34],
    [1, "auth", "Check hash", 60, 595],
  ]),
  sample("GET /orders/:id", [
    [null, "gateway", "GET /orders/:id", 0, 243],
    [0, "orders", "Find order", 12, 194],
    [1, "postgres", "Read order", 26, 142],
  ]),
  sample("POST /webhooks", [
    [null, "gateway", "POST /webhooks", 0, 506],
    [0, "events", "Publish event", 12, 480, "Broker unavailable"],
  ]),
  checkout(false),
];
