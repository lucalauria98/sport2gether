import SwiftUI

/// Gruppenchat eines Termins (E11, E21): alle, die zugesagt haben, lesen mit.
/// Keine Direktnachrichten. Lange druecken: melden oder loeschen.
struct ChatView: View {
    @Environment(Session.self) private var session
    @State private var model: ChatModel
    @State private var report: ReportTarget?
    @FocusState private var typing: Bool

    init(eventID: String) {
        _model = State(initialValue: ChatModel(eventID: eventID))
    }

    var body: some View {
        content
            .navigationTitle("Gruppenchat")
            .navigationBarTitleDisplayMode(.inline)
            .task { await model.poll() }
            // Gelesen: Zaehler auf den anderen Seiten auffrischen
            .onDisappear { session.didChange() }
            .sheet(item: $report) { ReportView(target: $0) }
    }

    @ViewBuilder
    private var content: some View {
        if model.gone {
            MessageView(text: "Nicht mehr verfügbar", retry: nil)
        } else if let thread = model.thread {
            if thread.member {
                messages(thread)
                    .safeAreaInset(edge: .bottom) { inputBar }
            } else {
                ContentUnavailableView(
                    "Nur für die Gruppe",
                    systemImage: "bubble.left.and.bubble.right",
                    description: Text("Wer zusagt, liest und schreibt im Gruppenchat mit.")
                )
            }
        } else if let error = model.error {
            MessageView(text: error) { Task { await model.load() } }
        } else {
            ProgressView()
        }
    }

    private func messages(_ thread: ChatThread) -> some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 10) {
                    if thread.series {
                        Label("Ein Chat für alle Termine der Serie", systemImage: "repeat")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                            .frame(maxWidth: .infinity)
                    }
                    if thread.messages.isEmpty {
                        Text("Noch nichts geschrieben. Kommst du später? Bringt jemand einen Ball mit? Hier ist der Platz dafür.")
                            .font(.callout)
                            .foregroundStyle(.secondary)
                            .multilineTextAlignment(.center)
                            .frame(maxWidth: .infinity)
                            .padding(.top, 40)
                            .accessibilityIdentifier("chat.empty")
                    }
                    ForEach(Array(thread.messages.enumerated()), id: \.element.id) { index, message in
                        let previous = index > 0 ? thread.messages[index - 1] : nil
                        MessageBubble(message: message, showAuthor: previous?.author?.id != message.author?.id || previous == nil)
                            .id(message.id)
                            .contextMenu { menu(message) }
                    }
                }
                .padding()
            }
            .defaultScrollAnchor(.bottom)
            .scrollDismissesKeyboard(.interactively)
            .onChange(of: thread.messages.last?.id) { _, last in
                guard let last else { return }
                withAnimation { proxy.scrollTo(last, anchor: .bottom) }
            }
        }
    }

    @ViewBuilder
    private func menu(_ message: ChatMessage) -> some View {
        Button("Kopieren", systemImage: "doc.on.doc") {
            UIPasteboard.general.string = message.body
        }
        if !message.mine {
            Button("Nachricht melden", systemImage: "flag") {
                report = .message(id: message.id, author: message.authorName)
            }
        }
        if message.canDelete {
            Button("Löschen", systemImage: "trash", role: .destructive) {
                Task { await model.delete(message) }
            }
        }
    }

    private var inputBar: some View {
        VStack(spacing: 4) {
            if let error = model.error {
                Text(error).font(.footnote).foregroundStyle(.red)
                    .accessibilityIdentifier("chat.error")
            }
            HStack(alignment: .bottom, spacing: 8) {
                TextField("Nachricht", text: $model.draft, axis: .vertical)
                    .lineLimit(1...5)
                    .focused($typing)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 18))
                    .accessibilityIdentifier("chat.input")
                Button {
                    Task { await model.send() }
                } label: {
                    Image(systemName: "arrow.up.circle.fill")
                        .font(.system(size: 32))
                }
                .disabled(!model.canSend)
                .accessibilityLabel("Senden")
                .accessibilityIdentifier("chat.send")
            }
        }
        .padding(.horizontal)
        .padding(.vertical, 8)
        .background(.bar)
    }
}

/// Eigene Nachrichten rechts in der Akzentfarbe, andere links mit Namen.
private struct MessageBubble: View {
    let message: ChatMessage
    let showAuthor: Bool

    var body: some View {
        HStack {
            if message.mine { Spacer(minLength: 48) }
            VStack(alignment: message.mine ? .trailing : .leading, spacing: 2) {
                if showAuthor && !message.mine {
                    if let author = message.author {
                        NavigationLink(value: Route.person(id: author.id, name: author.name)) {
                            Text(author.name).font(.caption.bold())
                        }
                        .buttonStyle(.plain)
                        .foregroundStyle(.tint)
                    } else {
                        Text(message.authorName).font(.caption.bold()).foregroundStyle(.secondary)
                    }
                }
                Text(message.body)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .foregroundStyle(message.mine ? Color.white : Color.primary)
                    .background(message.mine ? Color.accentColor : Color(.secondarySystemBackground),
                                in: RoundedRectangle(cornerRadius: 16))
                    .textSelection(.enabled)
                    .accessibilityIdentifier("chat.message")
                Text(message.createdAt.formatted(.dateTime.weekday(.abbreviated).hour().minute()))
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
            if !message.mine { Spacer(minLength: 48) }
        }
    }
}
