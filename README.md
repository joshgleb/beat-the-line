# Beat the Line

A party music game for the TV. The song plays, a question appears, and players
answer on their own phones before the answer is sung. Everyone gets one answer per
round: right = 500 points plus up to 500 for speed, wrong = −250, and the last round
counts double. The song keeps playing after the reveal until you tap Next round.
Levels: Easy, Medium, Hard, or Mixtape (a bit of everything).
Grown-ups can type answers or pick from four. The Kids game uses Disney, Pixar and
kid-friendly pop songs, always multiple choice, and wrong answers just score 0.
Both can switch Songs to Christmas (`songs-xmas.js`). Grown-ups also get 2000s club & dance,
80s, classic rock, and TV & movie hits (`songs-club.js`, `songs-eighties.js`, `songs-rock.js`, `songs-screen.js`).

- One device runs the TV (mirrored to an Apple TV); it can also play.
- Players join by scanning the QR code or entering the 4-letter code.
- Phones connect directly to the TV device (WebRTC via the free PeerJS service).
- Each player picks a 90s-style avatar.

- Questions: `songs.js` (90s pop, beta), `songs-choices.js` (their wrong choices), `songs-kids.js` (kids)
- Song timing: time-synced lyrics from lrclib.net, checked before each game
- Music: YouTube, found with your own free YouTube Data API key (saved only on your device)
