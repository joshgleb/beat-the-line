#if WEBRTC
import Foundation
import LiveKitWebRTC

// Each phone's direct link (WebRTC data channel), made with LiveKit's build of Google's WebRTC library.
// The phone (PeerJS in the browser) makes the offer and opens the channel; the TV answers.

@MainActor final class WebRTCFactory: RTCFactory {
    static let shared = WebRTCFactory()
    let factory: LKRTCPeerConnectionFactory
    let config: LKRTCConfiguration
    private init() {
        LKRTCInitializeSSL()
        factory = LKRTCPeerConnectionFactory()
        config = LKRTCConfiguration()
        // the same servers PeerJS 1.5.5 gives the phones
        config.iceServers = [
            LKRTCIceServer(urlStrings: ["stun:stun.l.google.com:19302"]),
            LKRTCIceServer(urlStrings: ["turn:eu-0.turn.peerjs.com:3478", "turn:us-0.turn.peerjs.com:3478"], username: "peerjs", credential: "peerjsp"),
        ]
        config.sdpSemantics = .unifiedPlan
        config.continualGatheringPolicy = .gatherContinually
    }
    func session() -> RTCSession { WebRTCSession(factory: factory, config: config) }
}

@MainActor final class WebRTCSession: NSObject, RTCSession {
    var onCandidate: ((String, String?, Int) -> Void)?
    var onOpen: (() -> Void)?
    var onData: ((Data) -> Void)?
    var onClose: (() -> Void)?
    private var pc: LKRTCPeerConnection?
    private var channel: LKRTCDataChannel?
    private let relay = Relay()
    private var closed = false

    init(factory: LKRTCPeerConnectionFactory, config: LKRTCConfiguration) {
        super.init()
        relay.owner = self
        let c = LKRTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil)
        pc = factory.peerConnection(with: config, constraints: c, delegate: relay)
    }

    func answer(offer sdp: String) async throws -> String {
        guard let pc else { throw URLError(.cannotConnectToHost) }
        try await withCheckedThrowingContinuation { (k: CheckedContinuation<Void, Error>) in
            pc.setRemoteDescription(LKRTCSessionDescription(type: .offer, sdp: sdp)) { e in if let e { k.resume(throwing: e) } else { k.resume() } }
        }
        let answer: LKRTCSessionDescription = try await withCheckedThrowingContinuation { k in
            pc.answer(for: LKRTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil)) { d, e in
                if let d { k.resume(returning: d) } else { k.resume(throwing: e ?? URLError(.cannotConnectToHost)) }
            }
        }
        try await withCheckedThrowingContinuation { (k: CheckedContinuation<Void, Error>) in
            pc.setLocalDescription(answer) { e in if let e { k.resume(throwing: e) } else { k.resume() } }
        }
        return answer.sdp
    }
    func addCandidate(_ candidate: String, sdpMid: String?, sdpMLineIndex: Int) {
        pc?.add(LKRTCIceCandidate(sdp: candidate, sdpMLineIndex: Int32(sdpMLineIndex), sdpMid: sdpMid)) { _ in }
    }
    func send(_ data: Data) -> Bool {
        guard let ch = channel, ch.readyState == .open else { return false }
        return ch.sendData(LKRTCDataBuffer(data: data, isBinary: true))
    }
    func close() {
        guard !closed else { return }
        closed = true
        channel?.delegate = nil; channel?.close(); channel = nil
        pc?.delegate = nil; pc?.close(); pc = nil
    }

    // called on the main queue by the relay, in the order WebRTC reported them
    fileprivate func gotCandidate(_ c: LKRTCIceCandidate) { onCandidate?(c.sdp, c.sdpMid, Int(c.sdpMLineIndex)) }
    fileprivate func gotChannel(_ ch: LKRTCDataChannel) {
        channel = ch
        ch.delegate = relay
        if ch.readyState == .open { onOpen?() }
    }
    fileprivate func channelState(_ s: LKRTCDataChannelState) {
        if s == .open { onOpen?() }
        else if s == .closed { finish() }
    }
    fileprivate func iceState(_ s: LKRTCIceConnectionState) {
        // "disconnected" can recover by itself (a Wi-Fi blip); "failed" and "closed" can't
        if s == .failed || s == .closed { finish() }
    }
    fileprivate func got(_ d: Data) { onData?(d) }
    private func finish() {
        guard !closed else { return }
        let done = onClose
        close()
        done?()
    }
}

/// WebRTC calls its delegates on its own threads: this hands each event to the main queue, in order.
private final class Relay: NSObject, LKRTCPeerConnectionDelegate, LKRTCDataChannelDelegate, @unchecked Sendable {
    weak var owner: WebRTCSession?
    private func main(_ f: @escaping @MainActor (WebRTCSession) -> Void) {
        DispatchQueue.main.async { [weak self] in MainActor.assumeIsolated { if let o = self?.owner { f(o) } } }
    }
    func peerConnection(_ peerConnection: LKRTCPeerConnection, didChange stateChanged: LKRTCSignalingState) {}
    func peerConnection(_ peerConnection: LKRTCPeerConnection, didAdd stream: LKRTCMediaStream) {}
    func peerConnection(_ peerConnection: LKRTCPeerConnection, didRemove stream: LKRTCMediaStream) {}
    func peerConnectionShouldNegotiate(_ peerConnection: LKRTCPeerConnection) {}
    func peerConnection(_ peerConnection: LKRTCPeerConnection, didChange newState: LKRTCIceConnectionState) { main { $0.iceState(newState) } }
    func peerConnection(_ peerConnection: LKRTCPeerConnection, didChange newState: LKRTCIceGatheringState) {}
    func peerConnection(_ peerConnection: LKRTCPeerConnection, didGenerate candidate: LKRTCIceCandidate) { main { $0.gotCandidate(candidate) } }
    func peerConnection(_ peerConnection: LKRTCPeerConnection, didRemove candidates: [LKRTCIceCandidate]) {}
    func peerConnection(_ peerConnection: LKRTCPeerConnection, didOpen dataChannel: LKRTCDataChannel) { main { $0.gotChannel(dataChannel) } }
    func dataChannelDidChangeState(_ dataChannel: LKRTCDataChannel) { let s = dataChannel.readyState; main { $0.channelState(s) } }
    func dataChannel(_ dataChannel: LKRTCDataChannel, didReceiveMessageWith buffer: LKRTCDataBuffer) { let d = buffer.data; main { $0.got(d) } }
}
#endif
