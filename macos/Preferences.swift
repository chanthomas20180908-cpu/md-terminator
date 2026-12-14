import Foundation
import CoreFoundation

enum AppearancePreferences {
    static let key = "ReaderAppearance"
    static func validated(_ input: [String:Any]) -> [String:Any] {
        var valid: [String:Any] = [:]
        let enums = ["theme":["system","editorial","editorial-dark","solarized","nord","mocha"], "font":["sans","serif","mono"]]
        for (key, choices) in enums {
            if let value = input[key] as? String, choices.contains(value) { valid[key] = value }
        }
        let ranges: [String:ClosedRange<Double>] = ["size":10...32,"line":1...3,"sidebarWidth":190...360]
        for (key, range) in ranges {
            if let number = input[key] as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID(), range.contains(number.doubleValue) { valid[key] = number }
        }
        if let width = input["width"] as? Int, [680,820,980].contains(width) { valid["width"] = width }
        if let open = input["sidebarOpen"] as? NSNumber, CFGetTypeID(open) == CFBooleanGetTypeID() { valid["sidebarOpen"] = open.boolValue }
        return valid
    }
}
