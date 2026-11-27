import AppKit
import WebKit
import ImageIO
import UniformTypeIdentifiers

final class ReaderView: WKWebView {
    var openDocuments: ([URL]) -> Void = { _ in }
    private func documents(_ sender: NSDraggingInfo) -> [URL] {
        let options: [NSPasteboard.ReadingOptionKey: Any] = [.urlReadingFileURLsOnly: true]
        let files = sender.draggingPasteboard.readObjects(forClasses: [NSURL.self], options: options) as? [URL] ?? []
        return files.filter { ["md", "markdown"].contains($0.pathExtension.lowercased()) }
    }
    override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation {
        documents(sender).isEmpty ? super.draggingEntered(sender) : .copy
    }
    override func draggingUpdated(_ sender: NSDraggingInfo) -> NSDragOperation {
        documents(sender).isEmpty ? super.draggingUpdated(sender) : .copy
    }
    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
        let files = documents(sender)
        guard !files.isEmpty else { return super.performDragOperation(sender) }
        openDocuments(files)
        return true
    }
}

final class Reader: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKScriptMessageHandler {
    private var window: NSWindow!
    private var view: ReaderView!
    private var ready = false
    private var pending: [(String, String)] = []
    private let index = Bundle.main.resourceURL!.appendingPathComponent("web/index.html")

    func applicationDidFinishLaunching(_ notification: Notification) {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self, name: "mac")
        view = ReaderView(frame: .zero, configuration: config)
        view.navigationDelegate = self
        view.openDocuments = { [weak self] urls in self?.receive(urls) }
        view.registerForDraggedTypes([.fileURL])
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1100, height: 750),
                          styleMask: [.titled,.closable,.miniaturizable,.resizable], backing: .buffered, defer: false)
        window.title = "MD Terminator"
        window.isReleasedWhenClosed = false
        window.contentView = view
        window.center()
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
                    struct Payload: Decodable { let text: String; let base: String }
                    let payload = try JSONDecoder().decode(Payload.self, from: Data(contentsOf: url))
                    enqueue(payload.text, payload.base)
                    let dir = url.deletingLastPathComponent().resolvingSymlinksInPath()
                    let tmp = FileManager.default.temporaryDirectory.resolvingSymlinksInPath()
                    if url.lastPathComponent == "article.mdterm", dir.lastPathComponent.hasPrefix("md-terminator-app-"),
                       dir.deletingLastPathComponent().standardizedFileURL.path == tmp.standardizedFileURL.path {
                        try? FileManager.default.removeItem(at: url)
                        _ = rmdir(dir.path)
                    }
                } else if ["md","markdown"].contains(url.pathExtension.lowercased()) {
                    enqueue(try String(contentsOf: url, encoding: .utf8), url.deletingLastPathComponent().path)
                }
            } catch { NSApp.presentError(error) }
        }
        show()
    }
    private func enqueue(_ text: String, _ base: String) {
        if ready { deliver(text, base) } else { pending.append((text,base)) }
    }
    private func deliver(_ text: String, _ base: String) {
        view.callAsyncJavaScript("window.macOpen(text,base)", arguments: ["text":text,"base":base], in: nil, in: .page, completionHandler: nil)
    }
    @objc func choose() {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = ["md","markdown"].compactMap { UTType(filenameExtension: $0) }
        panel.allowsMultipleSelection = true
        if panel.runModal() == .OK { receive(panel.urls) }
    }
    @objc func pasteArticle() {
        if let text = NSPasteboard.general.string(forType: .string) { enqueue(text,"") }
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
        let file = menu("文件")
        file.addItem(withTitle: "打开 Markdown…", action: #selector(choose), keyEquivalent: "o").target = self
        file.addItem(withTitle: "关闭窗口", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        let edit = menu("编辑")
        for (title, action, key) in [("撤销","undo:","z"),("剪切","cut:","x"),("复制","copy:","c"),("粘贴","paste:","v"),("全选","selectAll:","a")] {
            edit.addItem(withTitle: title, action: NSSelectorFromString(action), keyEquivalent: key)
        }
        let paste = edit.addItem(withTitle: "粘贴 Markdown 并阅读", action: #selector(pasteArticle), keyEquivalent: "V")
        paste.target = self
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
            for (text,base) in pending { deliver(text,base) }
            pending.removeAll()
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
