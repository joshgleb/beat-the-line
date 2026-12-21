# Beat the Line

A party music game for the TV. The song plays, a question appears, and players
answer on their own phones before the answer is sung. First right answer wins the
round (+1); a wrong answer costs a point and locks you out for that round.

- One device runs the TV (mirrored to an Apple TV); it can also play.
- Players join by scanning the QR code or entering the 4-letter code.
- Phones connect directly to the TV device (WebRTC via the free PeerJS service).
- Each player picks a 90s-style avatar.

- Questions: `songs.js` (90s pop, beta)
- Song timing: time-synced lyrics from lrclib.net, checked before each game
- Music: YouTube, found with your own free YouTube Data API key (saved only on your device)
