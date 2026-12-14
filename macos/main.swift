import AppKit
import WebKit
import ImageIO
import UniformTypeIdentifiers

final class ReaderView: WKWebView {
    var dragChanged: (Bool) -> Void = { _ in }
    var openDocuments: ([URL]) -> Void = { _ in }
    private func documents(_ sender: NSDraggingInfo) -> [URL] {
        let options: [NSPasteboard.ReadingOptionKey: Any] = [.urlReadingFileURLsOnly: true]
        let files = sender.draggingPasteboard.readObjects(forClasses: [NSURL.self], options: options) as? [URL] ?? []
        return files.filter { ["md", "markdown"].contains($0.pathExtension.lowercased()) }
    }
    override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation {
        guard !documents(sender).isEmpty else { return super.draggingEntered(sender) }
        dragChanged(true)
        return .copy
    }
    override func draggingExited(_ sender: NSDraggingInfo?) {
        dragChanged(false)
        super.draggingExited(sender)
    }
    override func draggingUpdated(_ sender: NSDraggingInfo) -> NSDragOperation {
        documents(sender).isEmpty ? super.draggingUpdated(sender) : .copy
    }
    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
        let files = documents(sender)
        guard !files.isEmpty else { return super.performDragOperation(sender) }
        dragChanged(false)
        openDocuments(files)
        return true
    }
}

final class Reader: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKScriptMessageHandler {
    private var window: NSWindow!
    private var view: ReaderView!
    private var titlebarMouseDown: NSEvent?
    private var mouseMonitor: Any?
    private var ready = false
    private var pending: [(String, String, String, String)] = []
    private var systemAppearanceObserver: NSKeyValueObservation?
    private let index = Bundle.main.resourceURL!.appendingPathComponent("web/index.html")

    func applicationDidFinishLaunching(_ notification: Notification) {
        let config = WKWebViewConfiguration()
        let prefs = AppearancePreferences.validated(UserDefaults.standard.dictionary(forKey:AppearancePreferences.key) ?? [:])
        let json = (try? JSONSerialization.data(withJSONObject:prefs)).flatMap { String(data:$0,encoding:.utf8) } ?? "{}"
        config.userContentController.addUserScript(WKUserScript(source:"window.macInitialPreferences = " + json, injectionTime:.atDocumentStart, forMainFrameOnly:true))
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self, name: "mac")
        view = ReaderView(frame: .zero, configuration: config)
        view.dragChanged = { [weak self] active in self?.notify("macDragState", active) }
        view.navigationDelegate = self
        view.openDocuments = { [weak self] urls in self?.receive(urls) }
        view.registerForDraggedTypes([.fileURL])
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1100, height: 750),
                          styleMask: [.titled,.closable,.miniaturizable,.resizable,.fullSizeContentView], backing: .buffered, defer: false)
        window.titlebarAppearsTransparent = true
        window.titleVisibility = .hidden
        window.minSize = NSSize(width:720,height:520)
        window.isRestorable = false
        window.title = "MD Terminator"
        window.isReleasedWhenClosed = false
        window.contentView = view
        // The WK message arrives asynchronously; retain the real mouse-down event
        // so performDrag can follow the gesture even after AppKit dispatches it.
        mouseMonitor = NSEvent.addLocalMonitorForEvents(matching:[.leftMouseDown,.leftMouseUp]) { [weak self] event in
            guard let self else { return event }
            if event.type == .leftMouseDown, event.window === self.window,
               event.locationInWindow.y >= self.window.contentView!.bounds.height - 36 {
                self.titlebarMouseDown = event
            } else { self.titlebarMouseDown = nil }
            return event
        }
        if !window.setFrameUsingName("MDTerminatorMainWindow") { window.center() }
        window.setFrameAutosaveName("MDTerminatorMainWindow")
        systemAppearanceObserver = NSApp.observe(\.effectiveAppearance) { [weak self] _,_ in
            DispatchQueue.main.async { self?.notifySystemTheme() }
        }
        buildMenus()
        show()
        view.loadFileURL(index, allowingReadAccessTo: index.deletingLastPathComponent())
    }
    private func show() {
        window?.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        show()
        return true
    }
    func application(_ application: NSApplication, open urls: [URL]) { receive(urls) }
    private func receive(_ urls: [URL]) {
        for url in urls {
            do {
                if url.pathExtension == "mdterm" {
                    let payload = try AgentArticle.receive(url)
                    enqueue(payload.text, payload.base, "cli", payload.filename)
                } else if ["md","markdown"].contains(url.pathExtension.lowercased()) {
                    enqueue(try String(contentsOf: url, encoding: .utf8), url.deletingLastPathComponent().path, "file", url.lastPathComponent)
                }
            } catch { NSApp.presentError(error) }
        }
        show()
    }
    private func enqueue(_ text: String, _ base: String, _ source: String, _ filename: String) {
        if ready { deliver(text, base, source, filename) } else { pending.append((text,base,source,filename)) }
    }
    private func deliver(_ text: String, _ base: String, _ source: String, _ filename: String) {
        view.callAsyncJavaScript("window.macOpen(text,base,meta)", arguments: ["text":text,"base":base,"meta":["source":source,"filename":filename]], in: nil, in: .page, completionHandler: nil)
    }
    @objc func choose() {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = ["md","markdown"].compactMap { UTType(filenameExtension: $0) }
        panel.allowsMultipleSelection = true
        if panel.runModal() == .OK { receive(panel.urls) }
    }
    @objc func pasteArticle() {
        if let text = NSPasteboard.general.string(forType: .string) { enqueue(text,"","paste","") }
    }
    private func notify(_ callback: String, _ value: Any) {
        guard ready else { return }
        view.callAsyncJavaScript("window[callback]?.(value)", arguments:["callback":callback,"value":value], in:nil, in:.page, completionHandler:nil)
    }
    private func notifySystemTheme() {
        notify("macSystemTheme", NSApp.effectiveAppearance.bestMatch(from:[.darkAqua,.aqua]) == .darkAqua ? "dark" : "light")
    }
    @objc private func menuCommand(_ item: NSMenuItem) {
        if let name = item.representedObject as? String { notify("macCommand", name) }
    }
    private func buildMenus() {
        let bar = NSMenu()
        func menu(_ name: String) -> NSMenu {
            let item = NSMenuItem()
            bar.addItem(item)
            let result = NSMenu(title: name)
            item.submenu = result
            return result
        }
        menu("MD Terminator").addItem(withTitle: "退出 MD Terminator", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        func command(_ menu: NSMenu, _ title: String, _ key: String, _ name: String, _ modifiers: NSEvent.ModifierFlags = [.command]) {
            let item = menu.addItem(withTitle:title,action:#selector(menuCommand(_:)),keyEquivalent:key)
            item.keyEquivalentModifierMask = modifiers
            item.representedObject = name
            item.target = self
        }
        let file = menu("文件")
        command(file,"新建","n","new")
        file.addItem(withTitle: "打开 Markdown…", action: #selector(choose), keyEquivalent: "o").target = self
        command(file,"导出 Markdown…","e","export",[.shift,.command])
        file.addItem(withTitle: "关闭窗口", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        let edit = menu("编辑")
        for (title, action, key) in [("撤销","undo:","z"),("剪切","cut:","x"),("复制","copy:","c"),("粘贴","paste:","v"),("全选","selectAll:","a")] {
            edit.addItem(withTitle: title, action: NSSelectorFromString(action), keyEquivalent: key)
        }
        let paste = edit.addItem(withTitle: "粘贴 Markdown 并阅读", action: #selector(pasteArticle), keyEquivalent: "V")
        paste.target = self
        command(edit,"页内查找","f","find")
        let viewMenu = menu("视图")
        command(viewMenu,"折叠或展开侧栏","\\","sidebar")
        command(viewMenu,"外观设置…",",","appearance")
        command(viewMenu,"放大字号","=","larger")
        command(viewMenu,"缩小字号","-","smaller")
        command(viewMenu,"重置字号","0","reset")
        NSApp.mainMenu = bar
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let url = action.request.url, url.isFileURL, url.standardizedFileURL.path == index.standardizedFileURL.path, action.targetFrame?.isMainFrame == true {
            decisionHandler(.allow)
        } else {
            if action.navigationType == .linkActivated, let url = action.request.url, ["http","https"].contains(url.scheme?.lowercased() ?? "") {
                NSWorkspace.shared.open(url)
            }
            decisionHandler(.cancel)
        }
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.standardizedFileURL.path == index.standardizedFileURL.path,
              let body = message.body as? [String:Any], let op = body["op"] as? String else { return }
        switch op {
        case "ready":
            ready = true
            notifySystemTheme()
            for (text,base,source,filename) in pending { deliver(text,base,source,filename) }
            pending.removeAll()
        case "preferences":
            if let values = body["values"] as? [String:Any] {
                UserDefaults.standard.set(AppearancePreferences.validated(values),forKey:AppearancePreferences.key)
            }
        case "theme":
            guard let mode = body["mode"] as? String, ["light","dark"].contains(mode) else { return }
            window.appearance = NSAppearance(named: mode == "dark" ? .darkAqua : .aqua)
            if let bg = body["bg"] as? String, bg.count == 7, bg.first == "#", let rgb = UInt32(bg.dropFirst(),radix:16) {
                window.backgroundColor = NSColor(srgbRed:CGFloat((rgb >> 16) & 255)/255,green:CGFloat((rgb >> 8) & 255)/255,blue:CGFloat(rgb & 255)/255,alpha:1)
            }
        case "dragWindow":
            if let event = titlebarMouseDown, NSEvent.pressedMouseButtons & 1 != 0 {
                titlebarMouseDown = nil
                window.performDrag(with:event)
            }
        case "open": choose()
        case "paste": pasteArticle()
        case "copy":
            if let text = body["text"] as? String {
                NSPasteboard.general.clearContents()
                NSPasteboard.general.setString(text, forType: .string)
            }
        case "export":
            guard let text = body["text"] as? String else { return }
            let panel = NSSavePanel()
            panel.nameFieldStringValue = body["name"] as? String ?? "Markdown.md"
            if panel.runModal() == .OK, let url = panel.url {
                do { try text.write(to: url, atomically: true, encoding: .utf8) } catch { NSApp.presentError(error) }
            }
        case "images":
            guard let id = body["id"] as? String, let urls = body["urls"] as? [String] else { return }
            let base = body["base"] as? String ?? ""
            var map = [String:Any]()
            for raw in urls {
                map[raw] = NSNull()
                guard let path = raw.removingPercentEncoding, !path.hasPrefix("//"), URLComponents(string:raw)?.scheme == nil else { continue }
                let file: URL
                if path.hasPrefix("/") { file = URL(fileURLWithPath:path) }
                else if base.hasPrefix("/") { file = URL(fileURLWithPath:base).appendingPathComponent(path) }
                else { continue }
                guard (try? file.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile) == true,
                      let data = try? Data(contentsOf:file), let source = CGImageSourceCreateWithData(data as CFData,nil),
                      let type = CGImageSourceGetType(source) as String?,
                      let mime = ["public.png":"image/png","public.jpeg":"image/jpeg","org.webmproject.webp":"image/webp","com.compuserve.gif":"image/gif"][type] else { continue }
                map[raw] = "data:" + mime + ";base64," + data.base64EncodedString()
            }
            view.callAsyncJavaScript("window.macImages(id,map)",arguments:["id":id,"map":map],in:nil,in:.page,completionHandler:nil)
        default: break
        }
    }
}
let app = NSApplication.shared
let reader = Reader()
app.setActivationPolicy(.regular)
app.delegate = reader
app.run()
