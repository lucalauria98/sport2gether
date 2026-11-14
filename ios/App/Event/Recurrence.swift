import Foundation

// Wiederholen wie im Apple-Kalender (KONZEPT E13). Die Regeln prueft der
// Server (src/lib/series.ts), hier stehen Auswahl und Vorschau.

/// Haeufigkeit unter "Eigene"
enum Frequency: String, CaseIterable, Identifiable, Sendable {
    case daily, weekly, monthly, yearly

    var id: Self { self }

    var label: String {
        switch self {
        case .daily: "Täglich"
        case .weekly: "Wöchentlich"
        case .monthly: "Monatlich"
        case .yearly: "Jährlich"
        }
    }

    /// "Tag" oder "Tage" fuer "Alle 3 Tage"
    func unit(_ n: Int) -> String {
        switch self {
        case .daily: n == 1 ? "Tag" : "Tage"
        case .weekly: n == 1 ? "Woche" : "Wochen"
        case .monthly: n == 1 ? "Monat" : "Monate"
        case .yearly: n == 1 ? "Jahr" : "Jahre"
        }
    }

    /// Wie auf dem Server
    var maxEvery: Int {
        switch self {
        case .daily: 30
        case .weekly, .monthly: 12
        case .yearly: 5
        }
    }
}

/// Monatlich und jaehrlich: am gleichen Tag, am n-ten oder letzten Wochentag
enum MonthRule: String, Sendable {
    case day, nth, last
}

/// Die Auswahl unter "Wiederholen", wie im Kalender
enum RepeatPreset: String, CaseIterable, Identifiable {
    case never, daily, weekly, biweekly, monthly, yearly, custom

    var id: Self { self }

    var label: String {
        switch self {
        case .never: "Nie"
        case .daily: "Täglich"
        case .weekly: "Wöchentlich"
        case .biweekly: "Alle 2 Wochen"
        case .monthly: "Monatlich"
        case .yearly: "Jährlich"
        case .custom: "Eigene"
        }
    }
}

/// Fuer POST /api/v1/events als "recurrence"
struct RecurrencePayload: Encodable, Equatable {
    let freq: String
    let every: Int
    var weekdays: [Int]?
    var monthRule: String?
    /// Letzter Tag, "YYYY-MM-DD"
    var until: String?

    enum CodingKeys: String, CodingKey {
        case freq, every, weekdays, until
        case monthRule = "month_rule"
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(freq, forKey: .freq)
        try c.encode(every, forKey: .every)
        try c.encodeIfPresent(weekdays, forKey: .weekdays)
        try c.encodeIfPresent(monthRule, forKey: .monthRule)
        try c.encodeIfPresent(until, forKey: .until)
    }
}

/// Wochentage wie auf dem Server: ISO, 1 Montag bis 7 Sonntag.
enum Weekday {
    static let names = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"]
    static let short = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"]

    static func iso(of date: Date, calendar: Calendar = .current) -> Int {
        // Calendar: 1 Sonntag bis 7 Samstag
        let day = calendar.component(.weekday, from: date)
        return day == 1 ? 7 : day - 1
    }

    static func joined(_ days: [Int]) -> String {
        let list = days.map { names[$0 - 1] }
        return list.count <= 1 ? (list.first ?? "") : list.dropLast().joined(separator: ", ") + " und " + list.last!
    }

    /// "Jeden Dienstag", "Jeden Montag und Mittwoch", "Alle zwei Wochen Montag und Mittwoch"
    static func label(days: [Int], every: Int) -> String {
        let joined = joined(days)
        switch every {
        case 1:
            return days.count == 7 ? "Jeden Tag" : "Jeden \(joined)"
        case 2:
            if days.count == 1 { return "Jeden zweiten \(joined)" }
            return days.count == 7 ? "Jeden Tag, alle zwei Wochen" : "Alle zwei Wochen \(joined)"
        default:
            return "Alle \(every) Wochen am \(joined)"
        }
    }
}

/// Beschriftung wie auf dem Server, fuer die Vorschau im Formular.
enum RecurrenceText {
    static let months = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli",
                         "August", "September", "Oktober", "November", "Dezember"]
    static let ordinals = ["ersten", "zweiten", "dritten", "vierten"]

    /// Welche Monatsregeln zum ersten Termin passen. "am 31." geht immer,
    /// "am fuenften Samstag" nie, "am letzten" nur in der letzten Woche.
    static func monthRules(for start: Date, calendar: Calendar = .current) -> [MonthRule] {
        let day = calendar.component(.day, from: start)
        let days = calendar.range(of: .day, in: .month, for: start)?.count ?? 31
        var rules: [MonthRule] = [.day]
        if day <= 28 { rules.append(.nth) }
        if day + 7 > days { rules.append(.last) }
        return rules
    }

    /// "Am 7.", "Am ersten Samstag", "Am letzten Samstag"
    static func monthRuleLabel(_ rule: MonthRule, start: Date, calendar: Calendar = .current) -> String {
        let day = calendar.component(.day, from: start)
        let weekday = Weekday.names[Weekday.iso(of: start, calendar: calendar) - 1]
        switch rule {
        case .day: return "Am \(day)."
        case .nth: return "Am \(ordinals[min(max((day + 6) / 7, 1), 4) - 1]) \(weekday)"
        case .last: return "Am letzten \(weekday)"
        }
    }

    /// Rhythmus ohne Uhrzeit, etwa "Jeden ersten Samstag im Monat"
    static func rhythm(freq: Frequency, every: Int, days: [Int], monthRule: MonthRule,
                       start: Date, calendar: Calendar = .current) -> String {
        switch freq {
        case .daily:
            return every == 1 ? "Jeden Tag" : "Alle \(every) Tage"
        case .weekly:
            return Weekday.label(days: days, every: every)
        case .monthly, .yearly:
            let day = calendar.component(.day, from: start)
            let month = months[calendar.component(.month, from: start) - 1]
            let weekday = Weekday.names[Weekday.iso(of: start, calendar: calendar) - 1]
            let ordinal = monthRule == .last ? "letzten" : (day <= 28 ? ordinals[(day + 6) / 7 - 1] : "fünften")
            if freq == .monthly {
                if monthRule == .day {
                    return every == 1 ? "Jeden Monat am \(day)." : "Alle \(every) Monate am \(day)."
                }
                return every == 1 ? "Jeden \(ordinal) \(weekday) im Monat" : "Alle \(every) Monate am \(ordinal) \(weekday)"
            }
            let when = monthRule == .day ? "am \(day). \(month)" : "am \(ordinal) \(weekday) im \(month)"
            return every == 1 ? "Jedes Jahr \(when)" : "Alle \(every) Jahre \(when)"
        }
    }

    /// ", bis 31. März 2027"
    static func until(_ date: Date?, calendar: Calendar = .current) -> String {
        guard let date else { return "" }
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        return ", bis \(c.day!). \(months[c.month! - 1]) \(c.year!)"
    }

    /// "2027-03-31" fuer den Server
    static func dayString(_ date: Date, calendar: Calendar = .current) -> String {
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }
}
