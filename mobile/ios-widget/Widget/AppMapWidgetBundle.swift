// Entry point of the widget extension. Replaces the bundle file Xcode's
// "Widget Extension" template generates (delete the template's sample widget).
// Target membership: AppMapWidgetExtension only.

import SwiftUI
import WidgetKit

@main
struct AppMapWidgetBundle: WidgetBundle {
    var body: some Widget {
        AppMapHealthWidget()
    }
}
