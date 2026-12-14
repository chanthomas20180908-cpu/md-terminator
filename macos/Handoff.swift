import Foundation
import Darwin

struct AgentArticle: Decodable {
    let text: String
    let base: String
    let filename: String

    static func receive(_ marker: URL) throws -> AgentArticle {
        let directory = marker.deletingLastPathComponent().resolvingSymlinksInPath()
        let dirAttributes = try FileManager.default.attributesOfItem(atPath: directory.path)
        guard marker.lastPathComponent == "article.mdterm",
              ["/private/tmp","/tmp"].contains(directory.deletingLastPathComponent().path),
              directory.lastPathComponent.hasPrefix("md-terminator-app-"),
              dirAttributes[.ownerAccountID] as? NSNumber == NSNumber(value:getuid()),
              dirAttributes[.posixPermissions] as? NSNumber == 0o700 else { throw CocoaError(.fileReadNoPermission) }
        let socketPath = directory.appendingPathComponent("reader.sock").path
        var address = sockaddr_un()
        address.sun_family = sa_family_t(AF_UNIX)
        let path = socketPath.utf8CString
        guard path.count <= MemoryLayout.size(ofValue:address.sun_path) else { throw CocoaError(.fileReadInvalidFileName) }
        withUnsafeMutableBytes(of: &address.sun_path) { bytes in
            path.withUnsafeBytes { bytes.copyBytes(from:$0) }
        }
        let length = socklen_t(MemoryLayout<sockaddr_un>.size)
        address.sun_len = UInt8(length)
        let fd = socket(AF_UNIX,SOCK_STREAM,0)
        guard fd >= 0 else { throw POSIXError(.ENOTSOCK) }
        let handle = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
        defer { try? handle.close() }
        var timeout = timeval(tv_sec:30,tv_usec:0)
        setsockopt(fd,SOL_SOCKET,SO_RCVTIMEO,&timeout,socklen_t(MemoryLayout<timeval>.size))
        var yes: Int32 = 1
        setsockopt(fd,SOL_SOCKET,SO_NOSIGPIPE,&yes,socklen_t(MemoryLayout<Int32>.size))
        let status = withUnsafePointer(to:&address) {
            $0.withMemoryRebound(to:sockaddr.self,capacity:1) { connect(fd,$0,length) }
        }
        guard status == 0 else { throw POSIXError(POSIXErrorCode(rawValue:errno) ?? .ECONNREFUSED) }
        var uid = uid_t(), gid = gid_t()
        guard getpeereid(fd,&uid,&gid) == 0, uid == getuid() else { throw CocoaError(.fileReadNoPermission) }
        let payload = try JSONDecoder().decode(AgentArticle.self, from:handle.readToEnd() ?? Data())
        try handle.write(contentsOf:Data("OK".utf8))
        return payload
    }
}
