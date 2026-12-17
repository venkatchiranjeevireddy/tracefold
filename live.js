// Send invalidations only. Every data fetch still passes through the API guards.
export function createLiveUpdates() {
  const streams = new Set();
  function send(peer, event) {
    if (peer.res.destroyed || peer.res.writableEnded) return;
    if (!peer.res.write("event: " + event + "\ndata: {}\n\n")) peer.res.end();
  }
  function connect(req, res, identify) {
    if (req.method !== "GET") return res.sendStatus(405);
    res.set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-store, no-transform",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    const peer = { res, key: req.key, user: req.user };
    streams.add(peer);
    const timer = setInterval(async () => {
      try {
        const current = await identify(peer.key);
        if (!current || current.role !== peer.user.role) {
          send(peer, "account");
          res.end();
        } else send(peer, "pulse");
      } catch {
        res.end();
      }
    }, 15000);
    timer.unref();
    res.on("close", () => {
      clearInterval(timer);
      streams.delete(peer);
    });
    send(peer, "ready");
  }
  function publish(event, include = () => true) {
    for (const peer of streams) {
      if (!include(peer)) continue;
      send(peer, event);
      if (event === "account") peer.res.end();
    }
  }
  return {
    connect,
    publish,
    close() {
      for (const peer of streams) peer.res.end();
    },
  };
}
