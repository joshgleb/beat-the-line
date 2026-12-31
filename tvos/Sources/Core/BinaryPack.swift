import Foundation

// The phones talk to the TV with PeerJS's default "binary" format: BinaryPack, a MessagePack cousin
// (vendor/peerjs.min.js, PeerJS 1.5.5). Messages bigger than 16300 bytes (a selfie) arrive in chunks:
// {__peerData: n, n: index, total: count, data: bytes}, put back together before decoding.

/// A value as JavaScript sees it: what the phones send and receive.
public enum JV: Equatable {
    case null
    case bool(Bool)
    case int(Int)
    case double(Double)
    case string(String)
    case array([JV])
    case object([String: JV])
    case binary(Data)

    public subscript(key: String) -> JV {
        if case .object(let o) = self { return o[key] ?? .null }
        return .null
    }
    public var string: String? { if case .string(let s) = self { return s }; return nil }
    public var bool: Bool? { if case .bool(let b) = self { return b }; return nil }
    public var int: Int? {
        switch self {
        case .int(let i): return i
        case .double(let d) where d.rounded() == d && abs(d) < 9e15: return Int(d)
        default: return nil
        }
    }
    public var number: Double? {
        switch self { case .int(let i): return Double(i); case .double(let d): return d; default: return nil }
    }
    public var array: [JV]? { if case .array(let a) = self { return a }; return nil }
    public var object: [String: JV]? { if case .object(let o) = self { return o }; return nil }
    public var isNull: Bool { self == .null }
    /// JavaScript's `"key" in obj`
    public func has(_ key: String) -> Bool { object?[key] != nil }
}

extension JV: ExpressibleByStringLiteral, ExpressibleByIntegerLiteral, ExpressibleByBooleanLiteral, ExpressibleByArrayLiteral, ExpressibleByDictionaryLiteral, ExpressibleByNilLiteral, ExpressibleByFloatLiteral {
    public init(stringLiteral v: String) { self = .string(v) }
    public init(integerLiteral v: Int) { self = .int(v) }
    public init(booleanLiteral v: Bool) { self = .bool(v) }
    public init(arrayLiteral v: JV...) { self = .array(v) }
    public init(dictionaryLiteral v: (String, JV)...) { self = .object(Dictionary(v, uniquingKeysWith: { $1 })) }
    public init(nilLiteral: ()) { self = .null }
    public init(floatLiteral v: Double) { self = .double(v) }
}

public extension JV {
    init(_ s: String?) { self = s.map { .string($0) } ?? .null }
    init(_ i: Int?) { self = i.map { .int($0) } ?? .null }
    init(_ b: Bool) { self = .bool(b) }
    init(_ a: [String]) { self = .array(a.map { .string($0) }) }
}

public enum BinaryPackError: Error { case outOfRange, badType(UInt8) }

public enum BinaryPack {
    // ---------- decoding ----------
    public static func unpack(_ data: Data) throws -> JV {
        var r = Reader(bytes: [UInt8](data))
        return try r.value()
    }

    struct Reader {
        let bytes: [UInt8]
        var i = 0
        mutating func take(_ n: Int) throws -> ArraySlice<UInt8> {
            guard n >= 0, i + n <= bytes.count else { throw BinaryPackError.outOfRange }
            defer { i += n }
            return bytes[i..<(i + n)]
        }
        mutating func u8() throws -> UInt64 { UInt64(try take(1).first!) }
        mutating func uint(_ n: Int) throws -> UInt64 { try take(n).reduce(0) { $0 << 8 | UInt64($1) } }
        mutating func int(_ n: Int) throws -> Int {
            let u = try uint(n), bits = UInt64(n * 8)
            if bits == 64 { return Int(Int64(bitPattern: u)) }
            let sign = UInt64(1) << (bits - 1)
            return u & sign != 0 ? Int(Int64(u) - Int64(1 << bits)) : Int(u)
        }
        mutating func str(_ n: Int) throws -> String { String(decoding: try take(n), as: UTF8.self) }
        mutating func raw(_ n: Int) throws -> Data { Data(try take(n)) }
        mutating func arr(_ n: Int) throws -> JV { var a: [JV] = []; a.reserveCapacity(n); for _ in 0..<n { a.append(try value()) }; return .array(a) }
        mutating func map(_ n: Int) throws -> JV {
            var o: [String: JV] = [:]
            for _ in 0..<n {
                let k = try value(), v = try value()
                o[keyString(k)] = v
            }
            return .object(o)
        }
        func keyString(_ k: JV) -> String {
            switch k { case .string(let s): return s; case .int(let i): return String(i); case .bool(let b): return b ? "true" : "false"; case .double(let d): return String(d); default: return "null" }
        }
        mutating func value() throws -> JV {
            let t = UInt8(try u8())
            if t < 0x80 { return .int(Int(t)) }
            if t ^ 0xe0 < 0x20 { return .int(Int(t ^ 0xe0) - 0x20) }
            if t ^ 0xa0 <= 0x0f { return .binary(try raw(Int(t ^ 0xa0))) }
            if t ^ 0xb0 <= 0x0f { return .string(try str(Int(t ^ 0xb0))) }
            if t ^ 0x90 <= 0x0f { return try arr(Int(t ^ 0x90)) }
            if t ^ 0x80 <= 0x0f { return try map(Int(t ^ 0x80)) }
            switch t {
            case 0xc0, 0xc1, 0xd4, 0xd5, 0xd6, 0xd7: return .null
            case 0xc2: return .bool(false)
            case 0xc3: return .bool(true)
            case 0xca: return .double(Double(Float(bitPattern: UInt32(try uint(4)))))
            case 0xcb: return .double(Double(bitPattern: try uint(8)))
            case 0xcc: return .int(Int(try uint(1)))
            case 0xcd: return .int(Int(try uint(2)))
            case 0xce: return .int(Int(try uint(4)))
            case 0xcf: let u = try uint(8); return u <= UInt64(Int.max) ? .int(Int(u)) : .double(Double(u))
            case 0xd0: return .int(try int(1))
            case 0xd1: return .int(try int(2))
            case 0xd2: return .int(try int(4))
            case 0xd3: return .int(try int(8))
            case 0xd8: return .string(try str(Int(try uint(2))))
            case 0xd9: return .string(try str(Int(try uint(4))))
            case 0xda: return .binary(try raw(Int(try uint(2))))
            case 0xdb: return .binary(try raw(Int(try uint(4))))
            case 0xdc: return try arr(Int(try uint(2)))
            case 0xdd: return try arr(Int(try uint(4)))
            case 0xde: return try map(Int(try uint(2)))
            case 0xdf: return try map(Int(try uint(4)))
            default: throw BinaryPackError.badType(t)
            }
        }
    }

    // ---------- encoding ----------
    public static func pack(_ v: JV) -> Data {
        var out: [UInt8] = []
        write(v, &out)
        return Data(out)
    }

    static func be(_ v: UInt64, _ n: Int, _ out: inout [UInt8]) { for k in stride(from: n - 1, through: 0, by: -1) { out.append(UInt8(truncatingIfNeeded: v >> (UInt64(k) * 8))) } }
    static func len(_ n: Int, small: UInt8, w16: UInt8, w32: UInt8, _ out: inout [UInt8]) {
        if n <= 0x0f { out.append(small + UInt8(n)) } else if n <= 0xffff { out.append(w16); be(UInt64(n), 2, &out) } else { out.append(w32); be(UInt64(n), 4, &out) }
    }
    static func write(_ v: JV, _ out: inout [UInt8]) {
        switch v {
        case .null: out.append(0xc0)
        case .bool(let b): out.append(b ? 0xc3 : 0xc2)
        case .int(let n):
            if n >= -0x20 && n <= 0x7f { out.append(UInt8(truncatingIfNeeded: n)) }
            else if n >= 0 && n <= 0xff { out.append(0xcc); out.append(UInt8(n)) }
            else if n >= -0x80 && n <= 0x7f { out.append(0xd0); be(UInt64(bitPattern: Int64(n)), 1, &out) }
            else if n >= 0 && n <= 0xffff { out.append(0xcd); be(UInt64(n), 2, &out) }
            else if n >= -0x8000 && n <= 0x7fff { out.append(0xd1); be(UInt64(bitPattern: Int64(n)), 2, &out) }
            else if n >= 0 && n <= 0xffff_ffff { out.append(0xce); be(UInt64(n), 4, &out) }
            else if n >= -0x8000_0000 && n <= 0x7fff_ffff { out.append(0xd2); be(UInt64(bitPattern: Int64(n)), 4, &out) }
            else { out.append(0xd3); be(UInt64(bitPattern: Int64(n)), 8, &out) }
        case .double(let d):
            if d.rounded() == d && abs(d) < 9e15 { write(.int(Int(d)), &out) } // JavaScript has one number type: whole numbers go as integers
            else { out.append(0xcb); be(d.bitPattern, 8, &out) }
        case .string(let s):
            let u = Array(s.utf8); len(u.count, small: 0xb0, w16: 0xd8, w32: 0xd9, &out); out += u
        case .binary(let d):
            len(d.count, small: 0xa0, w16: 0xda, w32: 0xdb, &out); out += [UInt8](d)
        case .array(let a):
            len(a.count, small: 0x90, w16: 0xdc, w32: 0xdd, &out); for x in a { write(x, &out) }
        case .object(let o):
            len(o.count, small: 0x80, w16: 0xde, w32: 0xdf, &out)
            for k in o.keys.sorted() { write(.string(k), &out); write(o[k]!, &out) }
        }
    }
}

/// Puts chunked messages back together (PeerJS splits anything over 16300 bytes).
public final class ChunkJoiner {
    private var parts: [Int: (data: [Int: Data], total: Int)] = [:]
    public init() {}
    /// Returns a whole message, or nil while chunks are still coming. Close requests come back as nil too (see `isClose`).
    public func receive(_ raw: Data) throws -> JV? {
        let v = try BinaryPack.unpack(raw)
        let tag = v["__peerData"]
        if tag.isNull { return v }
        guard let id = tag.int, let n = v["n"].int, let total = v["total"].int else { return nil } // {__peerData:{type:"close"}}
        var p = parts[id] ?? (data: [:], total: total)
        if case .binary(let d) = v["data"] { p.data[n] = d }
        parts[id] = p
        guard p.data.count == p.total else { return nil }
        parts[id] = nil
        var all = Data()
        for k in 0..<p.total { all.append(p.data[k] ?? Data()) }
        return try receive(all)
    }
    public static func isClose(_ raw: Data) -> Bool {
        (try? BinaryPack.unpack(raw))?["__peerData"]["type"].string == "close"
    }
}

// ---------- JSON (signaling messages, the game's data file) ----------
/// JSON in and out, done by hand so true/false, whole numbers and text read the same on every system
/// (Foundation's reader hands back NSNumber, which can't always tell true from 1).
public enum JSONValue {
    struct Bad: Error { let at: Int }
    public static func parse(_ data: Data) throws -> JV {
        var p = Parser(b: [UInt8](data))
        p.space()
        let v = try p.value()
        p.space()
        if p.i != p.b.count { throw Bad(at: p.i) }
        return v
    }
    struct Parser {
        let b: [UInt8]; var i = 0
        init(b: [UInt8]) { self.b = b }
        mutating func space() { while i < b.count, b[i] == 0x20 || b[i] == 0x0a || b[i] == 0x0d || b[i] == 0x09 { i += 1 } }
        mutating func word(_ w: String, _ v: JV) throws -> JV {
            let u = Array(w.utf8)
            guard i + u.count <= b.count, Array(b[i..<i + u.count]) == u else { throw Bad(at: i) }
            i += u.count; return v
        }
        mutating func value() throws -> JV {
            guard i < b.count else { throw Bad(at: i) }
            switch b[i] {
            case UInt8(ascii: "{"):
                i += 1; var o: [String: JV] = [:]; space()
                if i < b.count, b[i] == UInt8(ascii: "}") { i += 1; return .object(o) }
                while true {
                    space(); guard i < b.count, b[i] == UInt8(ascii: "\"") else { throw Bad(at: i) }
                    let k = try string(); space()
                    guard i < b.count, b[i] == UInt8(ascii: ":") else { throw Bad(at: i) }
                    i += 1; space(); o[k] = try value(); space()
                    guard i < b.count else { throw Bad(at: i) }
                    if b[i] == UInt8(ascii: ",") { i += 1; continue }
                    if b[i] == UInt8(ascii: "}") { i += 1; return .object(o) }
                    throw Bad(at: i)
                }
            case UInt8(ascii: "["):
                i += 1; var a: [JV] = []; space()
                if i < b.count, b[i] == UInt8(ascii: "]") { i += 1; return .array(a) }
                while true {
                    space(); a.append(try value()); space()
                    guard i < b.count else { throw Bad(at: i) }
                    if b[i] == UInt8(ascii: ",") { i += 1; continue }
                    if b[i] == UInt8(ascii: "]") { i += 1; return .array(a) }
                    throw Bad(at: i)
                }
            case UInt8(ascii: "\""): return .string(try string())
            case UInt8(ascii: "t"): return try word("true", .bool(true))
            case UInt8(ascii: "f"): return try word("false", .bool(false))
            case UInt8(ascii: "n"): return try word("null", .null)
            default: return try number()
            }
        }
        mutating func number() throws -> JV {
            let s = i
            while i < b.count, (b[i] >= 0x30 && b[i] <= 0x39) || b[i] == UInt8(ascii: "-") || b[i] == UInt8(ascii: "+") || b[i] == UInt8(ascii: ".") || b[i] == UInt8(ascii: "e") || b[i] == UInt8(ascii: "E") { i += 1 }
            let t = String(decoding: b[s..<i], as: UTF8.self)
            if let n = Int(t) { return .int(n) }
            guard let d = Double(t) else { throw Bad(at: s) }
            return d.rounded() == d && abs(d) < 9e15 ? .int(Int(d)) : .double(d)
        }
        mutating func hex4() throws -> UInt32 {
            guard i + 4 <= b.count, let n = UInt32(String(decoding: b[i..<i + 4], as: UTF8.self), radix: 16) else { throw Bad(at: i) }
            i += 4; return n
        }
        mutating func string() throws -> String {
            i += 1
            var out = [UInt8]()
            while true {
                guard i < b.count else { throw Bad(at: i) }
                let c = b[i]; i += 1
                if c == UInt8(ascii: "\"") { break }
                if c != UInt8(ascii: "\\") { out.append(c); continue }
                guard i < b.count else { throw Bad(at: i) }
                let e = b[i]; i += 1
                switch e {
                case UInt8(ascii: "n"): out.append(0x0a)
                case UInt8(ascii: "t"): out.append(0x09)
                case UInt8(ascii: "r"): out.append(0x0d)
                case UInt8(ascii: "b"): out.append(0x08)
                case UInt8(ascii: "f"): out.append(0x0c)
                case UInt8(ascii: "u"):
                    var u = try hex4()
                    if u >= 0xD800 && u < 0xDC00, i + 6 <= b.count, b[i] == UInt8(ascii: "\\"), b[i + 1] == UInt8(ascii: "u") {
                        i += 2; let lo = try hex4()
                        if lo >= 0xDC00 && lo < 0xE000 { u = 0x10000 + ((u - 0xD800) << 10) + (lo - 0xDC00) } else { out.append(contentsOf: Array("\u{FFFD}".utf8)); u = lo }
                    }
                    let scalar: Unicode.Scalar = Unicode.Scalar(u) ?? "\u{FFFD}"
                    var one = String.UnicodeScalarView(); one.append(scalar)
                    out.append(contentsOf: Array(String(one).utf8))
                default: out.append(e) // \" \\ \/
                }
            }
            return String(decoding: out, as: UTF8.self)
        }
    }
    public static func string(_ v: JV) -> String { var o = ""; write(v, &o); return o }
    static func write(_ v: JV, _ o: inout String) {
        switch v {
        case .null: o += "null"
        case .bool(let b): o += b ? "true" : "false"
        case .int(let n): o += String(n)
        case .double(let d): o += d.isFinite ? "\(d)" : "null"
        case .string(let s): quote(s, &o)
        case .binary(let d): quote(d.base64EncodedString(), &o)
        case .array(let a): o += "["; for (k, x) in a.enumerated() { if k > 0 { o += "," }; write(x, &o) }; o += "]"
        case .object(let m):
            o += "{"
            for (k, key) in m.keys.sorted().enumerated() { if k > 0 { o += "," }; quote(key, &o); o += ":"; write(m[key]!, &o) }
            o += "}"
        }
    }
    static func quote(_ s: String, _ o: inout String) {
        o += "\""
        for u in s.unicodeScalars {
            switch u {
            case "\"": o += "\\\""
            case "\\": o += "\\\\"
            case "\n": o += "\\n"
            case "\r": o += "\\r"
            case "\t": o += "\\t"
            default:
                if u.value < 0x20 { o += String(format: "\\u%04x", u.value) } else { o.unicodeScalars.append(u) }
            }
        }
        o += "\""
    }
}
