const portFields = [
  "Interface", "Port", "Role", "Status", "SpeedMbps",
  "RX_Mbps", "TX_Mbps", "RX_Use", "TX_Use", "Errors", "Drops",
];

function pick(value, fields) {
  return Object.fromEntries(fields
    .filter((key) => ["string", "number", "boolean"].includes(typeof value?.[key]))
    .map((key) => [key, value[key]]));
}

const jsonViews = new Map([
  ["/data/router_data.json", (data) => ({
    Router: "Cisco 1841",
    ...pick(data, ["Uptime", "ManagementIP"]),
    Interfaces: (data.Interfaces ?? []).map((port) => pick(port, portFields)),
  })],
  ["/data/switch_data.json", (data) => ({
    value: (data.value ?? []).map((port) => pick(port, portFields)),
  })],
  ["/data/b1_data.json", (data) => ({
    ...pick(data, ["status", "ip"]),
    system: pick(data.system, ["cpu_usage_percent", "ram_used_percent", "disk_used_percent"]),
    cpu: pick(data.cpu, ["cpu_usage_percent"]), processes: {
  top_processes: Array.isArray(data.processes?.top_processes)
    ? data.processes.top_processes.slice(0, 10).map((p) =>
        pick(p, ["pid", "name", "cpu_percent", "memory_percent"])
      )
    : [],
},
    
    network: pick(data.network, ["upload_mbps", "download_mbps"]),
    temperature: pick(data.temperature, ["core_average_c", "cpu_package_c"]),
  })],
  ["/data/alerts.json", (data) => ({
    ...pick(data, ["updated_at"]),
    alerts: (data.alerts ?? []).map((alert) => pick(alert, [
      "device_name", "device_key", "alert_type", "severity",
      "current_value", "threshold_value", "created_at",
    ])),
  })],
]);

const historyPaths = new Set([
  "/api/history/router",
  "/api/history/switch",
  "/api/history/b1",
  "/api/history/network-resources/router",
  "/api/history/network-resources/switch",
]);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/live/")) return env.ASSETS.fetch(request);

    const path = url.pathname.slice("/live".length);
    const filter = jsonViews.get(path);
    if (!filter && !historyPaths.has(path)) {
      return new Response("Not Found", { status: 404 });
    }
    if (request.method !== "GET") {
      return new Response("Method Not Allowed", {
        status: 405, headers: { Allow: "GET" },
      });
    }

    const headers = new Headers({ "Cache-Control": "private, no-store" });
    try {
      const target = new URL(env.LAB_ORIGIN);
      if (target.protocol !== "https:" || !env.LAB_CLIENT_ID || !env.LAB_CLIENT_SECRET) {
        throw new Error("Invalid origin configuration");
      }

      target.pathname = filter ? "/AI-LAB" + path : path;
      target.search = url.search;

      const upstream = await fetch(target, {
        cache: "no-store",
        redirect: "manual",
        headers: {
          "CF-Access-Client-Id": env.LAB_CLIENT_ID,
          "CF-Access-Client-Secret": env.LAB_CLIENT_SECRET,
        },
      });

      if (!upstream.ok) throw new Error("Origin request failed");
      const data = await upstream.json();
      const modified = upstream.headers.get("Last-Modified");
      if (modified) headers.set("Last-Modified", modified);

      return Response.json(filter ? filter(data) : data, { headers });
    } catch {
      return Response.json({ error: "Không đọc được dữ liệu từ Laptop A." }, {
        status: 502, headers,
      });
    }
  },
};
