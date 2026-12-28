import SwiftUI

// Beat the Line on Apple TV. This first version only proves the pipeline: it builds on a GitHub Mac,
// runs on an Apple TV, and answers the Siri Remote. The game screens come next.
@main
struct BeatTheLineApp: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
        }
    }
}
