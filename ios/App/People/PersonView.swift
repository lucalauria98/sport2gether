import SwiftUI

/// Eine Person (GET /api/v1/users/:id): Name, Folgen, was sie vorhat.
struct Person: Decodable, Equatable, Sendable {
    let id: String
    let name: String
    let isMe: Bool
    let iFollow: Bool
    let followsMe: Bool
    /// Folgen sich gegenseitig (E6)
    let friends: Bool
    let followers: Int
    let following: Int
    let events: [EventListItem]
    /// Vertrauen (E22)
    var trust: Trust? = nil

    struct Trust: Decodable, Equatable, Sendable {
        let memberSince: Date
        /// Bestaetigte Treffen
        let meetings: Int
        /// Wahrgenommen von bestaetigten Zusagen
        let attended: Int
        let confirmed: Int
        let kudos: [String: Int]

        func count(_ kind: KudosKind) -> Int { kudos[kind.rawValue] ?? 0 }

        enum CodingKeys: String, CodingKey {
            case meetings, attended, confirmed, kudos
            case memberSince = "member_since"
        }
    }

    enum CodingKeys: String, CodingKey {
        case id, name, friends, followers, following, events, trust
        case isMe = "is_me"
        case iFollow = "i_follow"
        case followsMe = "follows_me"
    }
}

/// Eintrag in den Listen "Du folgst" und "Folgen dir".
struct PersonCard: Decodable, Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    let friends: Bool
}

struct FollowLists: Decodable, Equatable, Sendable {
    let following: [PersonCard]
    let followers: [PersonCard]
}

@MainActor
@Observable
final class PersonModel {
    var state: LoadState<Person> = .loading
    var busy = false
    var actionError: String?

    let id: String
    private let client: APIClient

    init(id: String, client: APIClient = .shared) {
        self.id = id
        self.client = client
    }

    var person: Person? {
        if case .loaded(let person) = state { return person }
        return nil
    }

    func load() async {
        if person == nil { state = .loading }
        do {
            state = .loaded(try await client.get("/api/v1/users/\(id)"))
        } catch {
            if person == nil { state = .from(error) }
        }
    }

    /// Folgen oder nicht mehr folgen, ohne Anfrage (E6).
    func setFollowing(_ follow: Bool) async -> Bool {
        guard !busy else { return false }
        busy = true
        defer { busy = false }
        do {
            let path = "/api/v1/users/\(id)/follow"
            let updated: Person = follow ? try await client.post(path) : try await client.delete(path)
            state = .loaded(updated)
            actionError = nil
            return true
        } catch {
            actionError = error.localizedDescription
            return false
        }
    }
}

struct PersonView: View {
    let fallbackName: String
    @Environment(Session.self) private var session
    @State private var model: PersonModel
    @State private var showLogin = false
    @State private var report: ReportTarget?

    init(id: String, name: String) {
        fallbackName = name
        _model = State(initialValue: PersonModel(id: id))
    }

    var body: some View {
        Group {
            switch model.state {
            case .loading:
                ProgressView()
            case .gone:
                MessageView(text: "Diese Person gibt es nicht mehr.", retry: nil)
            case .failed(let message):
                MessageView(text: message) { Task { await model.load() } }
            case .loaded(let person):
                content(person)
            }
        }
        .navigationTitle(model.person?.name ?? fallbackName)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if let person = model.person, !person.isMe {
                ToolbarItem(placement: .primaryAction) {
                    Menu {
                        Button("\(person.name) melden", systemImage: "flag") {
                            report = .user(id: person.id, name: person.name)
                        }
                    } label: {
                        Label("Mehr", systemImage: "ellipsis.circle")
                    }
                }
            }
        }
        .task(id: session.changes) { await model.load() }
        .loginSheet(isPresented: $showLogin, reason: "Melde dich an, um Leuten zu folgen.") {
            Task { if await model.setFollowing(true) { session.didChange() } }
        }
        .sheet(item: $report) { ReportView(target: $0) }
    }

    private func content(_ person: Person) -> some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 6) {
                    Text(person.name).font(.title2.bold())
                    HStack(spacing: 8) {
                        if person.friends {
                            Badge(text: "Freunde", color: .green)
                                .accessibilityIdentifier("person.friends")
                        } else if person.followsMe {
                            Badge(text: "Folgt dir", color: .secondary)
                        }
                        Text("\(person.followers) Follower · folgt \(person.following)")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                }
                if let trust = person.trust {
                    TrustSummary(trust: trust)
                }
                if !person.isMe {
                    followButton(person)
                }
            } footer: {
                if !person.isMe {
                    Text(person.iFollow
                         ? "Du bekommst Bescheid, wenn \(person.name) einen Termin anlegt oder zusagt."
                         : "Wer folgt, bekommt Bescheid, wenn \(person.name) einen Termin anlegt oder zusagt. Ohne Anfrage, folgt ihr euch gegenseitig, seid ihr Freunde.")
                }
            }
            if let error = model.actionError {
                Section { Text(error).foregroundStyle(.red) }
            }

            Section("Demnächst") {
                if person.events.isEmpty {
                    Text("Gerade nichts Öffentliches geplant.").foregroundStyle(.secondary)
                }
                ForEach(person.events) { event in
                    NavigationLink(value: Route.event(event.id)) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(event.title).font(.headline)
                            Text("\(event.startsAt.formatted(.dateTime.weekday(.abbreviated).day().month().hour().minute())) · \(event.place.name)")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        }
                    }
                }
            }
        }
        .refreshable { await model.load() }
    }

    @ViewBuilder
    private func followButton(_ person: Person) -> some View {
        if person.iFollow {
            Button {
                Task { if await model.setFollowing(false) { session.didChange() } }
            } label: {
                Label("Du folgst", systemImage: "checkmark")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
            .disabled(model.busy)
            .accessibilityIdentifier("person.unfollow")
        } else {
            Button {
                if session.isSignedIn {
                    Task { if await model.setFollowing(true) { session.didChange() } }
                } else {
                    showLogin = true
                }
            } label: {
                Label(person.followsMe ? "Zurückfolgen" : "Folgen", systemImage: "person.badge.plus")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .disabled(model.busy)
            .accessibilityIdentifier("person.follow")
        }
    }
}

/// Vertrauen auf einen Blick (E22): Mitglied seit, bestaetigte Treffen,
/// Zuverlaessigkeit, Abzeichen. Keine Sterne, nichts Negatives.
struct TrustSummary: View {
    let trust: Person.Trust

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Label("Mitglied seit \(trust.memberSince.formatted(.dateTime.month(.wide).year()))", systemImage: "calendar")
                .accessibilityIdentifier("person.memberSince")
            if trust.meetings == 0 {
                Label("Neu dabei, noch keine bestätigten Treffen", systemImage: "sparkles")
            } else {
                Label(trust.meetings == 1 ? "1 bestätigtes Treffen" : "\(trust.meetings) bestätigte Treffen",
                      systemImage: "person.2.fill")
            }
            if trust.confirmed > 0 {
                Label("Zuverlässig: \(trust.attended) von \(trust.confirmed) wahrgenommen", systemImage: "checkmark.circle")
            }
            let kinds = KudosKind.allCases.filter { trust.count($0) > 0 }
            if !kinds.isEmpty {
                HStack(spacing: 6) {
                    ForEach(kinds) { kind in
                        Badge(text: "\(trust.count(kind))× \(kind.label)", color: .orange)
                    }
                }
            }
        }
        .font(.subheadline)
        .foregroundStyle(.secondary)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("person.trust")
    }
}

/// Kleines Etikett wie "Freunde"
struct Badge: View {
    let text: String
    let color: Color

    var body: some View {
        Text(text)
            .font(.caption.bold())
            .padding(.horizontal, 8)
            .padding(.vertical, 2)
            .foregroundStyle(color)
            .background(color.opacity(0.15), in: Capsule())
    }
}

/// "Du folgst" und "Folgen dir" im Profil.
struct FollowListView: View {
    var client: APIClient = .shared
    @Environment(Session.self) private var session
    @State private var lists: FollowLists?
    @State private var error: String?
    @State private var showFollowers = false

    var body: some View {
        List {
            Picker("Liste", selection: $showFollowers) {
                Text("Du folgst").tag(false)
                Text("Folgen dir").tag(true)
            }
            .pickerStyle(.segmented)
            .listRowBackground(Color.clear)
            .listRowInsets(EdgeInsets())

            if let lists {
                let people = showFollowers ? lists.followers : lists.following
                if people.isEmpty {
                    Text(showFollowers
                         ? "Noch folgt dir niemand."
                         : "Du folgst noch niemandem. Tipp bei einem Termin auf einen Namen, dann auf „Folgen“.")
                        .foregroundStyle(.secondary)
                }
                ForEach(people) { person in
                    NavigationLink(value: Route.person(id: person.id, name: person.name)) {
                        HStack {
                            Text(person.name)
                            Spacer()
                            if person.friends { Badge(text: "Freunde", color: .green) }
                        }
                    }
                }
            } else if let error {
                Text(error).foregroundStyle(.red)
            } else {
                ProgressView()
            }
        }
        .navigationTitle("Leute")
        .task(id: session.changes) {
            do {
                lists = try await client.get("/api/v1/me/follows")
            } catch {
                self.error = error.localizedDescription
            }
        }
    }
}
