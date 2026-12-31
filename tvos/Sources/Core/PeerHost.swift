import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

// The TV's side of the phones' links, speaking PeerJS 1.5.5 (vendor/peerjs.min.js) exactly as the web game's
// net.js host does: the TV signs in to PeerJS's free server (0.peerjs.com) as "beattheline-v1-<CODE>", each phone
// sends an offer through it, the TV answers, and from then on phone and TV talk directly (WebRTC data channel).

/// One phone's WebRTC connection (the app makes these with Apple TV's WebRTC library).
@MainActor public protocol RTCSession: AnyObject {
    /// Takes the phone's offer, returns the TV's answer.
    func answer(offer sdp: String) async throws -> String
    func addCandidate(_ candidate: String, sdpMid: String?, sdpMLineIndex: Int)
    func send(_ data: Data) -> Bool
    func close()
    var onCandidate: ((_ candidate: String, _ sdpMid: String?, _ sdpMLineIndex: Int) -> Void)? { get set }
    var onOpen: (() -> Void)? { get set }
    var onData: ((Data) -> Void)? { get set }
    var onClose: (() -> Void)? { get set }
}
@MainActor public protocol RTCFactory { func session() -> RTCSession }

/// PeerJS's signaling server connection.
@MainActor public final class PeerSignal {
    public var onOpen: (() -> Void)?
    public var onIdTaken: (() -> Void)?
    public var onFail: ((String) -> Void)?
    public var onDrop: (() -> Void)?
    public var onMessage: ((JV) -> Void)?
    var task: URLSessionWebSocketTask?
    var session: URLSession?
    var beat = 0
    public private(set) var id = ""
    public init() {}

    public static let version = "1.5.5"
    public func connect(id: String) {
        close()
        self.id = id
        let token = String(UUID().uuidString.lowercased().replacingOccurrences(of: "-", with: "").prefix(10))
        let url = URL(string: "wss://0.peerjs.com:443/peerjs?key=peerjs&id=\(id)&token=\(token)&version=\(PeerSignal.version)")!
        let s = URLSession(configuration: .default)
        session = s
        let t = s.webSocketTask(with: url)
        task = t
        t.resume()
        receive(t)
        beat += 1
        heartbeat(t, beat)
    }
    func heartbeat(_ t: URLSessionWebSocketTask, _ b: Int) {
        Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: 5_000_000_000)
            guard let self, self.task === t, self.beat == b else { return }
            self.send(["type": "HEARTBEAT"])
            self.heartbeat(t, b)
        }
    }
    func receive(_ t: URLSessionWebSocketTask) {
        Task { @MainActor [weak self] in
            while true {
                let m: URLSessionWebSocketTask.Message
                do { m = try await t.receive() } catch { self?.dropped(t); return }
                guard let self, self.task === t else { return }
                var data: Data? = nil
                switch m { case .string(let s): data = Data(s.utf8); case .data(let d): data = d; @unknown default: break }
                if let d = data, let v = try? JSONValue.parse(d) { self.handle(v) }
            }
        }
    }
    func handle(_ v: JV) {
        switch v["type"].string {
        case "OPEN": onOpen?()
        case "ID-TAKEN": onIdTaken?()
        case "INVALID-KEY": onFail?("invalid-key")
        case "ERROR": onFail?(v["payload"]["msg"].string ?? "server-error")
        default: onMessage?(v)
        }
    }
    func dropped(_ t: URLSessionWebSocketTask) {
        guard task === t else { return }
        task = nil
        onDrop?()
    }
    public func send(_ v: JV) {
        outbox.append(JSONValue.string(v)) // one at a time, in order (an answer must arrive before its candidates)
        pump()
    }
    var outbox: [String] = [], sending = false
    func pump() {
        guard !sending, let t = task, !outbox.isEmpty else { return }
        sending = true
        let text = outbox.removeFirst()
        Task { @MainActor [weak self] in
            try? await t.send(.string(text))
            self?.sending = false
            self?.pump()
        }
    }
    public func close() { outbox = []; sending = false; beat += 1; task?.cancel(with: .goingAway, reason: nil); task = nil; session?.invalidateAndCancel(); session = nil }
}

/// Hosts the game: hands out the code, takes phones' offers, and turns each open link into a `PhoneLink` for the game.
@MainActor public final class PeerHost {
    public static let prefix = "beattheline-v1-"
    static let letters = Array("ABCDEFGHJKLMNPQRSTUVWXYZ")
    public static func newCode() -> String { String((0..<4).map { _ in letters.randomElement()! }) }

    let factory: RTCFactory
    let signal = PeerSignal()
    public var onReady: ((String) -> Void)?
    public var onError: ((String) -> Void)?
    public var onLink: ((PhoneLink) -> Void)?
    public var onData: ((PhoneLink, JV) -> Void)?
    public var onClose: ((PhoneLink) -> Void)?

    final class Conn {
        let id: String, peer: String, serialization: String
        let rtc: RTCSession
        var answered = false, pending: [JV] = [], mine: [JV] = [] // candidates waiting for the offer to be answered
        var link: PhoneLink?
        let joiner = ChunkJoiner()
        var chunkId = 0
        init(id: String, peer: String, serialization: String, rtc: RTCSession) { self.id = id; self.peer = peer; self.serialization = serialization; self.rtc = rtc }
    }
    var conns: [String: Conn] = [:]
    var code = "", tries = 0, keepTries = 0, preferred = ""
    var open = false

    public init(factory: RTCFactory) {
        self.factory = factory
        signal.onOpen = { [weak self] in guard let self else { return }; self.open = true; self.onReady?(self.code) }
        signal.onIdTaken = { [weak self] in self?.taken() }
        signal.onFail = { [weak self] why in self?.onError?(why) }
        signal.onDrop = { [weak self] in self?.reconnect() }
        signal.onMessage = { [weak self] v in self?.message(v) }
    }

    /// preferred: last night's code, so phones can rejoin without scanning (an old session can hold it for a few seconds).
    public func start(preferred: String) {
        self.preferred = preferred.count == 4 ? preferred : ""
        tries = 0; keepTries = 0
        attempt()
    }
    func attempt() {
        code = !preferred.isEmpty && keepTries < 4 ? preferred : PeerHost.newCode()
        open = false
        signal.connect(id: PeerHost.prefix + code)
    }
    func taken() {
        signal.close()
        if !preferred.isEmpty && keepTries < 4 {
            keepTries += 1
            Task { @MainActor [weak self] in try? await Task.sleep(nanoseconds: 2_500_000_000); self?.attempt() }
        } else if tries < 5 { tries += 1; preferred = ""; keepTries = 4; attempt() }
        else { onError?("unavailable-id") }
    }
    /// The server link dropped (Wi-Fi blip): sign in again with the same code. Phones already linked stay linked.
    func reconnect() {
        Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: 2_000_000_000)
            guard let self else { return }
            self.signal.connect(id: PeerHost.prefix + self.code)
        }
    }

    func message(_ v: JV) {
        let src = v["src"].string ?? "", payload = v["payload"]
        switch v["type"].string {
        case "OFFER":
            guard payload["type"].string == "data", let cid = payload["connectionId"].string, let sdp = payload["sdp"]["sdp"].string else { return }
            conns[cid]?.rtc.close()
            let c = Conn(id: cid, peer: src, serialization: payload["serialization"].string ?? "binary", rtc: factory.session())
            conns[cid] = c
            wire(c)
            Task { @MainActor [weak self] in
                guard let self else { return }
                do {
                    let answer = try await c.rtc.answer(offer: sdp)
                    self.signal.send(["type": "ANSWER", "dst": .string(src), "payload": ["sdp": ["type": "answer", "sdp": .string(answer)], "type": "data", "connectionId": .string(cid), "browser": "appletv"]])
                    c.answered = true
                    for p in c.pending { self.addCandidate(c, p) }
                    for m in c.mine { self.signal.send(m) }
                    c.pending = []; c.mine = []
                } catch { self.drop(c) }
            }
        case "CANDIDATE":
            guard let cid = payload["connectionId"].string, let c = conns[cid] else { return }
            if c.answered { addCandidate(c, payload["candidate"]) } else { c.pending.append(payload["candidate"]) }
        case "LEAVE", "EXPIRE":
            for c in conns.values where c.peer == src { drop(c) }
        default: break
        }
    }
    func addCandidate(_ c: Conn, _ cand: JV) {
        guard let s = cand["candidate"].string, !s.isEmpty else { return }
        c.rtc.addCandidate(s, sdpMid: cand["sdpMid"].string, sdpMLineIndex: cand["sdpMLineIndex"].int ?? 0)
    }
    func wire(_ c: Conn) {
        c.rtc.onCandidate = { [weak self, weak c] cand, mid, index in
            guard let self, let c else { return }
            let m: JV = ["type": "CANDIDATE", "dst": .string(c.peer), "payload": ["candidate": ["candidate": .string(cand), "sdpMid": JV(mid), "sdpMLineIndex": .int(index)], "type": "data", "connectionId": .string(c.id)]]
            if c.answered { self.signal.send(m) } else { c.mine.append(m) }
        }
        c.rtc.onOpen = { [weak self, weak c] in
            guard let self, let c, c.link == nil else { return }
            let link = PhoneLink(id: c.id) { [weak self, weak c] v in if let c { self?.send(v, on: c) } }
            c.link = link
            self.onLink?(link)
        }
        c.rtc.onData = { [weak self, weak c] d in
            guard let self, let c, let link = c.link else { return }
            if c.serialization == "json" || c.serialization == "none" || c.serialization == "raw" {
                if let v = try? JSONValue.parse(d) { if v["__peerData"]["type"].string == "close" { self.drop(c) } else { self.onData?(link, v) } }
                return
            }
            if ChunkJoiner.isClose(d) { self.drop(c); return }
            if let v = try? c.joiner.receive(d) { self.onData?(link, v) }
        }
        c.rtc.onClose = { [weak self, weak c] in if let c { self?.drop(c) } }
    }
    func send(_ v: JV, on c: Conn) {
        if c.serialization == "json" { _ = c.rtc.send(Data(JSONValue.string(v).utf8)); return }
        let d = BinaryPack.pack(v), mtu = 16300
        if d.count <= mtu { _ = c.rtc.send(d); return }
        c.chunkId += 1
        let total = (d.count + mtu - 1) / mtu
        for n in 0..<total {
            let part = d.subdata(in: (n * mtu)..<min(d.count, (n + 1) * mtu))
            _ = c.rtc.send(BinaryPack.pack(["__peerData": .int(c.chunkId), "n": .int(n), "total": .int(total), "data": .binary(part)]))
        }
    }
    func drop(_ c: Conn) {
        guard conns[c.id] === c else { return }
        conns[c.id] = nil
        c.rtc.close()
        if let l = c.link { onClose?(l) }
    }
    public func stop() { for c in conns.values { drop(c) }; signal.close() }
}
