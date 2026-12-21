// Connects player phones to the TV device.
// Normal mode: direct phone-to-TV links (WebRTC via the free PeerJS service, no account).
// Test mode (?local=1): tabs in one browser talk over BroadcastChannel.
window.Net = (() => {
  const PREFIX = "beattheline-v1-";
  const local = new URLSearchParams(location.search).has("local");
  const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const newCode = () => Array.from({ length: 4 }, () => LETTERS[Math.random() * LETTERS.length | 0]).join("");

  // ----- TV side -----
  // host({onJoin(conn), onReady(code), onError(msg)}) ; conn: {send(obj), onData(fn), onClose(fn)}
  // preferred: last night's code, so phones can rejoin without scanning.
  function host(h, preferred) {
    if (local) return localHost(h, preferred);
    let tries = 0, keepTries = 0;
    const start = () => {
      // An old session can hold the code for a few seconds after a reload, so retry it before giving up on it.
      const code = preferred && keepTries < 4 ? preferred : newCode();
      const peer = new Peer(PREFIX + code, { debug: 0 });
      peer.on("open", () => h.onReady(code));
      peer.on("connection", c => {
        const conn = wrap(c);
        c.on("open", () => h.onJoin(conn));
      });
      peer.on("error", e => {
        if (e.type === "unavailable-id") {
          peer.destroy();
          if (preferred && keepTries < 4) { keepTries++; setTimeout(start, 2500); }
          else if (tries++ < 5) start();
          else h.onError?.(e.type);
        }
        else if (e.type !== "peer-unavailable") h.onError?.(e.type);
      });
      peer.on("disconnected", () => { try { peer.reconnect(); } catch {} });
    };
    start();
  }
  function wrap(c) {
    const data = [], close = [];
    c.on("data", d => data.forEach(f => f(d)));
    c.on("close", () => close.forEach(f => f()));
    c.on("error", () => close.forEach(f => f()));
    return { send: o => { try { c.open && c.send(o); } catch {} }, onData: f => data.push(f), onClose: f => close.push(f) };
  }

  // ----- phone side -----
  // join(code, {onOpen(conn), onFail(msg)}) — keeps retrying if the link drops
  function join(code, h) {
    if (local) return localJoin(code, h);
    const peer = new Peer({ debug: 0 });
    let opened = false;
    peer.on("open", () => {
      const c = peer.connect(PREFIX + code.toUpperCase(), { reliable: true });
      c.on("open", () => { opened = true; h.onOpen(wrap(c)); });
    });
    peer.on("error", e => h.onFail?.(e.type === "peer-unavailable" ? (opened ? "lost" : "nogame") : e.type));
    return { close: () => peer.destroy() };
  }

  // ----- local test transport -----
  function localHost(h, preferred) {
    const code = preferred || newCode(), ch = new BroadcastChannel("btl-" + code), conns = {};
    ch.onmessage = ({ data: m }) => {
      if (m.to !== "host") return;
      if (m.hello) {
        const data = [], close = [];
        conns[m.from] = { data, close };
        h.onJoin({ send: o => ch.postMessage({ to: m.from, o }), onData: f => data.push(f), onClose: f => close.push(f) });
        ch.postMessage({ to: m.from, ok: true });
      } else conns[m.from]?.data.forEach(f => f(m.o));
    };
    setTimeout(() => h.onReady(code), 50);
  }
  function localJoin(code, h) {
    const id = Math.random().toString(36).slice(2), ch = new BroadcastChannel("btl-" + code.toUpperCase());
    const data = [];
    ch.onmessage = ({ data: m }) => {
      if (m.to !== id) return;
      if (m.ok) h.onOpen({ send: o => ch.postMessage({ to: "host", from: id, o }), onData: f => data.push(f), onClose() {} });
      else data.forEach(f => f(m.o));
    };
    ch.postMessage({ to: "host", from: id, hello: true });
    return { close: () => ch.close() };
  }

  return { host, join, local };
})();
