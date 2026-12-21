import AppKit

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let statusMenu = StatusMenu()
statusMenu.start()
app.run()
