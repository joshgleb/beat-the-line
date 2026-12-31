import Foundation

// Text matching and answer judging, the same as the web game's common.js (norm, judge): a phone's answer must be
// judged the same on the Apple TV as on the laptop. tools/test checks the two agree (Tests/CoreCheck).

public enum Answers {
    static let digits = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"]

    /// Lower case, no punctuation, "nothing" == "nothin'", digits as words; padded with a space each side.
    public static func norm(_ s: String) -> String {
        var t = s.lowercased()
        t.removeAll { $0 == "’" || $0 == "'" || $0 == "`" }
        t = t.replacingOccurrences(of: "&", with: " and ")
        var cleaned = ""
        cleaned.reserveCapacity(t.unicodeScalars.count)
        var lastSpace = false
        for u in t.unicodeScalars {
            let ok = (u.value >= 97 && u.value <= 122) || (u.value >= 48 && u.value <= 57)
            if ok { cleaned.unicodeScalars.append(u); lastSpace = false }
            else if !lastSpace { cleaned.append(" "); lastSpace = true }
        }
        let tokens = cleaned.split(separator: " ").map { tok -> String in
            var w = String(tok)
            if w.count == 1, let d = Int(w) { w = digits[d] } else if w == "10" { w = "ten" }
            if w.hasSuffix("ing") { w.removeLast() }
            return w
        }
        return " " + tokens.joined(separator: " ") + " "
    }

    // ---------- judging a spoken or typed answer ----------
    static let stop: Set<String> = ["the", "a", "an", "my", "your", "in", "on", "of", "to", "uh", "um", "its"]
    static let ones = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(separator: " ").map(String.init)
    static let tens = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split(separator: " ").map(String.init)
    /// Numbers count whether typed as digits or words: "25" = "twenty five", "1999" = "nineteen ninety nine".
    static func say(_ n: Int) -> String {
        if n < 20 { return ones[n] }
        if n < 100 { return tens[n / 10] + (n % 10 != 0 ? " " + ones[n % 10] : "") }
        if n % 1000 == 0 && n < 10000 { return ones[n / 1000] + " thousand" }
        if n >= 1100 && n < 2100 && n % 100 != 0 { return say(n / 100) + " " + say(n % 100) }
        return String(n)
    }
    static func words(_ s: String) -> [String] {
        norm(s).trimmingCharacters(in: .whitespaces).split(separator: " ").map(String.init).flatMap { w -> [String] in
            if w.count <= 4, w.allSatisfy({ $0.isASCII && $0.isNumber }), let n = Int(w) { return say(n).split(separator: " ").map(String.init) }
            return [w]
        }.filter { !$0.isEmpty && !stop.contains($0) }
    }
    /// Edit distance, with swapped letters counting as one slip.
    static func lev(_ a: String, _ b: String) -> Int {
        let a = Array(a.utf16), b = Array(b.utf16), m = a.count, n = b.count
        if m == 0 { return n }
        if n == 0 { return m }
        var d = [[Int]](repeating: [Int](repeating: 0, count: n + 1), count: m + 1)
        for i in 0...m { d[i][0] = i }
        for j in 0...n { d[0][j] = j }
        for i in 1...m {
            for j in 1...n {
                d[i][j] = min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] == b[j - 1] ? 0 : 1))
                if i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1] { d[i][j] = min(d[i][j], d[i - 2][j - 2] + 1) }
            }
        }
        return d[m][n]
    }
    /// Spelling shouldn't cost anyone a point: about one slip per 3-4 letters.
    static func tol(_ n: Int) -> Int { n <= 3 ? 0 : n <= 5 ? 1 : n <= 8 ? 2 : 3 }
    static func re(_ p: String) -> NSRegularExpression { try! NSRegularExpression(pattern: p) }
    static let rPh = re("ph"), rDouble = re("(.)\\1+"), rCKQ = re("[ckq]+"), rSZ = re("[sz]+"), rGJ = re("[gj]"), rVowel = re("(?!^)[aeiouyhw]+"), rNgEnd = re("ng$")
    static func sub(_ r: NSRegularExpression, _ s: String, _ with: String) -> String {
        r.stringByReplacingMatches(in: s, range: NSRange(s.startIndex..., in: s), withTemplate: with)
    }
    /// Spellings that sound the same.
    static func sound(_ w: String) -> String {
        var s = sub(rPh, w, "f"); s = sub(rDouble, s, "$1"); s = sub(rCKQ, s, "k"); s = sub(rSZ, s, "s"); s = sub(rGJ, s, "j")
        return sub(rVowel, s, "")
    }
    static func close(_ g: String, _ t: String) -> Bool {
        let n = t.utf16.count
        return g == t || lev(g, t) <= tol(n) || lev(sub(rNgEnd, g, "n"), t) <= tol(n) ||
            (n >= 4 && sound(g) == sound(t)) || (n >= 7 && lev(sound(g), sound(t)) <= 1)
    }

    /// Right if every important word of the answer is in the guess (small typos and sound-alikes allowed;
    /// extra words are fine, so singing the whole line counts). A guess nearer one of the wrong choices doesn't count.
    public static func judge(_ guess: String, _ song: Song) -> Bool {
        let g = words(guess), rights = [song.a] + song.alt
        if g.isEmpty {
            let ng = norm(guess)
            return !ng.trimmingCharacters(in: .whitespaces).isEmpty && rights.contains { words($0).isEmpty && ng == norm($0) }
        }
        let gJoined = g.joined()
        let ok = rights.contains { ans in
            let t = words(ans)
            if t.isEmpty { return norm(guess) == norm(ans) }
            if t.allSatisfy({ tw in g.contains { close($0, tw) } }) { return true }
            let tj = t.joined()
            return gJoined == tj || lev(gJoined, tj) <= tol(tj.utf16.count)
        }
        if !ok { return false }
        func gap(_ x: String) -> Int { lev(gJoined, words(x).joined()) }
        let best = rights.map(gap).min() ?? 0
        return !song.c.contains { words($0).joined() == gJoined || gap($0) < best }
    }
}
