-- sport2gether — Schema
--
-- Gewoehnliches Postgres. Kein PostGIS, weil der MVP nur Rechteck-Abfragen
-- ueber den Kartenausschnitt braucht und die mit einem normalen Index laufen.
-- PostGIS kommt erst mit den Umkreis-Abos aus KONZEPT.md E8 dazu.
--
-- Kein anbieterspezifisches Feature. Siehe KONZEPT.md Abschnitt 7.

-- ---------------------------------------------------------------------------
-- Nutzer
--
-- WICHTIG (KONZEPT.md Abschnitt 7, Regel 3): id ist UNSERE eigene Kennung.
-- Alles andere im System zeigt auf diese id. Die Kennung beim Anmeldedienst
-- steht nur als Feld daneben. Wechselt der Anmeldedienst, aendert sich genau
-- dieses Feld und sonst nichts.
-- ---------------------------------------------------------------------------
create table if not exists app_user (
  id                uuid primary key default gen_random_uuid(),
  email             text not null unique,
  display_name      text not null,
  bio               text,
  photo_url         text,
  sports            text[] not null default '{}',
  auth_provider     text,
  auth_provider_id  text,
  is_admin          boolean not null default false,
  blocked_at        timestamptz,
  created_at        timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Anmeldung: Magic Link und Sitzungen
-- ---------------------------------------------------------------------------
create table if not exists login_token (
  token       text primary key,
  email       text not null,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
-- IP-Adresse der Anfrage, fuer die Begrenzung der Anmeldelinks
alter table login_token add column if not exists ip text;
-- Sechsstelliger Code fuer die App, in derselben Mail wie der Link. Nur der
-- Hash steht hier, damit er nicht im Klartext in Sicherungen landet.
-- Nach fuenf Fehlversuchen gilt der Code nicht mehr.
alter table login_token add column if not exists code_hash text;
alter table login_token add column if not exists code_attempts integer not null default 0;
create index if not exists login_token_email_idx on login_token(email, created_at);
create index if not exists login_token_ip_idx on login_token(ip, created_at);

create table if not exists user_session (
  id          text primary key,
  user_id     uuid not null references app_user(id) on delete cascade,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);
create index if not exists user_session_user_idx on user_session(user_id);

-- ---------------------------------------------------------------------------
-- Orte (KONZEPT.md E2, E3, E4)
--
-- features = Ausstattung aus der festen Liste. Was dort STEHT, nicht was man
-- dort tut. Die Aktivitaet eines Events ist davon unabhaengig.
-- ---------------------------------------------------------------------------
create table if not exists place (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  lat           double precision not null,
  lon           double precision not null,
  source        text not null check (source in ('osm', 'user')),
  osm_type      text,
  osm_id        bigint,
  features      text[] not null default '{}',
  description   text,
  street        text,
  -- Sobald ein Mensch den Namen angefasst hat, laesst der OSM-Import ihn in
  -- Ruhe. Ohne dieses Feld wuerde der naechste Import jede Korrektur wieder
  -- ueberschreiben.
  name_edited   boolean not null default false,
  is_paid       boolean not null default false,
  operator_url  text,
  created_by    uuid references app_user(id) on delete set null,
  hidden_at     timestamptz,
  created_at    timestamptz not null default now()
);
create unique index if not exists place_osm_idx on place(osm_type, osm_id)
  where osm_id is not null;
create index if not exists place_bbox_idx on place(lat, lon);

-- Detailangaben aus OSM: Untergrund, Beleuchtung, Oeffnungszeiten, Hinweise.
-- Nur eine feste Auswahl von Tags (DETAIL_TAGS in activities.ts), als jsonb,
-- damit neue Tags keine Schemaaenderung brauchen.
alter table place add column if not exists details jsonb not null default '{}'::jsonb;

-- Wie viele Einheiten je Ausstattung: {"tennis": 11, "tischtennis": 2}.
-- OSM fuehrt jeden Tennisplatz einzeln. Fuer uns ist die Anlage der Ort und
-- die Anzahl eine Eigenschaft davon.
alter table place add column if not exists feature_counts jsonb not null default '{}'::jsonb;

-- ---------------------------------------------------------------------------
-- Welches Importgebiet diesen Ort besitzt.
--
-- WICHTIG: Der Import raeumt nur innerhalb seines eigenen Gebiets auf. Frueher
-- geschah das ueber ein Rechteck, aber Stadtrechtecke ueberlappen sich stark
-- (Koeln reicht weiter nach Osten als Solingens Westrand). Dadurch hat der
-- letzte Lauf die Orte der Nachbarstadt ausgeblendet.
alter table place add column if not exists import_area text;
create index if not exists place_import_area_idx on place(import_area);

-- Wie zugaenglich ist der Ort? 'public' | 'school' | 'club' | 'commercial'.
-- Schulhoefe und Vereinsgelaende sind oft nur geduldet oder gar nicht offen.
-- Die Karte zeigt standardmaessig nur 'public'.
alter table place add column if not exists access_level text not null default 'public';
alter table place add column if not exists access_edited boolean not null default false;
create index if not exists place_access_idx on place(access_level);

-- ---------------------------------------------------------------------------
-- Welche Gebiete importiert sind, mit Rechteck. Die Karte sagt damit, wenn
-- man in einem Bereich ist, fuer den noch nichts geladen wurde.
-- ---------------------------------------------------------------------------
create table if not exists import_area (
  name         text primary key,
  south        double precision not null,
  west         double precision not null,
  north        double precision not null,
  east         double precision not null,
  place_count  integer not null default 0,
  imported_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Welche OSM-Objekte in welchem Ort aufgegangen sind.
--
-- Ein Ort kann aus vielen OSM-Objekten bestehen: die Sportanlage als Flaeche
-- plus elf Tennisplaetze darin, oder sieben Fitnessgeraete ohne Flaeche
-- drumherum. Diese Tabelle macht die Zuordnung nachvollziehbar und den
-- Import wiederholbar.
-- ---------------------------------------------------------------------------
create table if not exists place_member (
  osm_type   text not null,
  osm_id     bigint not null,
  place_id   uuid not null references place(id) on delete cascade,
  feature    text,
  primary key (osm_type, osm_id)
);
create index if not exists place_member_place_idx on place_member(place_id);

-- Lage der Einzelobjekte, damit die Karte beim Heranzoomen zeigt, wo auf dem
-- Gelaende der Fussballplatz und wo die Tischtennisplatte steht.
alter table place_member add column if not exists lat double precision;
alter table place_member add column if not exists lon double precision;

-- Umriss einer Anlage als GeoJSON-Polygon, fuer die Umrandung auf der Karte.
-- Leer bei Einzelobjekten und Nutzer-Orten.
alter table place add column if not exists outline jsonb;

-- Treffpunkt (KONZEPT.md E20): ein frei gewaehlter Punkt fuer einen Termin,
-- etwa eine Wiese oder jemandes Wohnung. Kein Sportplatz: erscheint nicht auf
-- der Karte aller Orte, nicht in der Suche und nicht in der Sitemap, nur ueber
-- seine Termine.
alter table place add column if not exists is_meetpoint boolean not null default false;

-- Hat ein Mensch die Ausstattung korrigiert, laesst der Import sie in Ruhe.
-- Sonst kaeme der falsche zweite Fussballplatz beim naechsten Lauf zurueck.
alter table place add column if not exists features_edited boolean not null default false;

-- ---------------------------------------------------------------------------
-- Abos (KONZEPT.md E8): ein Gebiet, entweder ein Ort oder ein Umkreis,
-- kombiniert mit Aktivitaeten. Leere Aktivitaetenliste heisst: alle.
-- Jeder Nutzer kann beliebig viele anlegen und einzeln abschalten.
-- ---------------------------------------------------------------------------
create table if not exists subscription (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references app_user(id) on delete cascade,
  place_id    uuid references place(id) on delete cascade,
  lat         double precision,
  lon         double precision,
  radius_m    integer,
  activities  text[] not null default '{}',
  created_at  timestamptz not null default now(),
  check (place_id is not null or (lat is not null and lon is not null and radius_m is not null))
);
create index if not exists subscription_user_idx on subscription(user_id);
-- Gegenden aus der App ("Zuhause", "Arbeit"): Name und Herkunft. Die App
-- ersetzt beim Speichern nur ihre eigenen Abos (origin = 'app'), die der
-- Webseite bleiben. Punkte aus der App sind auf zwei Stellen gerundet
-- (etwa 1 km), es ist ein selbst gewaehlter Ort, kein Aufenthalt (L4).
alter table subscription add column if not exists label text;
alter table subscription add column if not exists origin text not null default 'web';
create index if not exists subscription_place_idx on subscription(place_id);

-- ---------------------------------------------------------------------------
-- Folgen (KONZEPT.md E6 Ergaenzung): einseitig, ohne Bestaetigung.
-- Wer jemandem folgt, erfaehrt, wenn die Person einen oeffentlichen Termin
-- anlegt oder zusagt. Gegenseitiges Folgen kann spaeter "Freunde" heissen.
-- ---------------------------------------------------------------------------
create table if not exists user_follow (
  follower_id  uuid not null references app_user(id) on delete cascade,
  followed_id  uuid not null references app_user(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (follower_id, followed_id),
  check (follower_id <> followed_id)
);
create index if not exists user_follow_followed_idx on user_follow(followed_id);

-- ---------------------------------------------------------------------------
-- Posteingang in der App. Jede Benachrichtigung landet hier und zusaetzlich
-- als E-Mail im Postausgang. So laesst sich alles ohne Versanddienst pruefen.
-- ---------------------------------------------------------------------------
create table if not exists notification (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references app_user(id) on delete cascade,
  kind        text not null,
  title       text not null,
  body        text,
  url         text,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
-- actor_id: die Person, die das ausgeloest hat ("Anna hat einen Termin angelegt").
-- Wird ihr Konto geloescht, verschwindet auch die Benachrichtigung ueber sie.
alter table notification add column if not exists actor_id uuid references app_user(id) on delete cascade;
create index if not exists notification_user_idx on notification(user_id, read_at, created_at desc);

-- ---------------------------------------------------------------------------
-- Vorschlaege fuer fehlende Aktivitaeten oder Ausstattung.
-- Die Listen bleiben fest (KONZEPT.md E4). Wer etwas vermisst, schlaegt es
-- vor, und es wird zentral ergaenzt.
-- ---------------------------------------------------------------------------
create table if not exists activity_suggestion (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references app_user(id) on delete set null,
  text        text not null,
  handled_at  timestamptz,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Klicks auf den Betreiber-Link eines Bezahlplatzes.
--
-- Pflicht laut KONZEPT.md E5: ohne diese Zahl gibt es spaeter kein Argument
-- gegenueber den Betreibern, sondern nur eine Behauptung.
-- ---------------------------------------------------------------------------
create table if not exists outbound_click (
  id          uuid primary key default gen_random_uuid(),
  place_id    uuid not null references place(id) on delete cascade,
  user_id     uuid references app_user(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists outbound_click_place_idx on outbound_click(place_id);

-- ---------------------------------------------------------------------------
-- Events (KONZEPT.md E6, E12, E14)
-- ---------------------------------------------------------------------------
create table if not exists event (
  id                uuid primary key default gen_random_uuid(),
  place_id          uuid not null references place(id) on delete cascade,
  creator_id        uuid references app_user(id) on delete set null,
  activity          text not null,
  title             text,
  description       text,
  starts_at         timestamptz not null,
  duration_min      integer not null default 90 check (duration_min > 0),
  max_participants  integer check (max_participants is null or max_participants > 0),
  min_participants  integer check (min_participants is null or min_participants > 0),
  visibility        text not null default 'public' check (visibility in ('public', 'link')),
  share_slug        text not null unique,
  status            text not null default 'active' check (status in ('active', 'cancelled')),
  cancel_reason     text,
  created_at        timestamptz not null default now()
);
create index if not exists event_place_time_idx on event(place_id, starts_at);
create index if not exists event_time_idx on event(starts_at);

-- Konto loeschen (DSGVO Art. 17): Termine der Person bleiben ohne Ersteller
-- stehen, damit Absagen und Verweise darauf nicht ins Leere laufen. Fuer
-- Datenbanken, die vor dieser Aenderung angelegt wurden.
alter table event alter column creator_id drop not null;
alter table event drop constraint if exists event_creator_id_fkey;
alter table event add constraint event_creator_id_fkey
  foreign key (creator_id) references app_user(id) on delete set null;

-- ---------------------------------------------------------------------------
-- Serien (KONZEPT.md E13): "jeden Dienstag", "jeden zweiten Dienstag".
--
-- Die Serie ist die Vorlage. Sie erzeugt immer nur die naechsten zwei Termine,
-- jeder ist ein normales Event mit eigener Zusagenliste. series_index zaehlt
-- die Termine ab 0, damit ein einzeln verschobener Termin nicht doppelt
-- entsteht. Die Uhrzeit gilt in time_zone, auch ueber die Zeitumstellung.
-- ---------------------------------------------------------------------------
create table if not exists series (
  id                uuid primary key default gen_random_uuid(),
  place_id          uuid not null references place(id) on delete cascade,
  creator_id        uuid references app_user(id) on delete set null,
  activity          text not null,
  title             text,
  description       text,
  first_starts_at   timestamptz not null,
  time_zone         text not null default 'Europe/Berlin',
  interval_weeks    integer not null default 1 check (interval_weeks in (1, 2)),
  duration_min      integer not null check (duration_min > 0),
  max_participants  integer,
  min_participants  integer,
  status            text not null default 'active' check (status in ('active', 'paused', 'ended')),
  -- Nach einer Selbstpause zaehlen nur Termine ab dem Neustart
  resumed_at        timestamptz,
  created_at        timestamptz not null default now()
);
-- Mehrere Wochentage (ISO 1 = Montag bis 7 = Sonntag), etwa Montag und
-- Dienstag. Leer heisst: nur der Wochentag des ersten Termins.
alter table series add column if not exists weekdays integer[];
-- Wiederholen wie im Kalender (E13, ergaenzt 2026-11-13): taeglich,
-- woechentlich, monatlich, jaehrlich, alle N Einheiten, optional mit Ende.
-- every leer heisst: interval_weeks (aeltere Serien, nur woechentlich).
alter table series add column if not exists freq text not null default 'weekly';
alter table series add column if not exists every integer;
-- Monatlich und jaehrlich: 'day' am gleichen Tag, 'nth' am n-ten Wochentag
-- (erster Samstag), 'last' am letzten Wochentag des Monats.
alter table series add column if not exists month_rule text;
-- Letzter Tag der Wiederholung in Ortszeit, 'YYYY-MM-DD', leer ohne Ende
alter table series add column if not exists until_date text;

create index if not exists series_status_idx on series(status);
-- Serien "nur mit Link" erzeugen auch nur solche Termine
alter table series add column if not exists visibility text not null default 'public';

alter table event add column if not exists series_id uuid references series(id) on delete set null;
alter table event add column if not exists series_index integer;
create unique index if not exists event_series_index_idx on event(series_id, series_index)
  where series_id is not null;

-- ---------------------------------------------------------------------------
-- Zusagen mit Warteliste (KONZEPT.md E12)
--
-- queued_at bestimmt die Reihenfolge. Wer absagt und spaeter wieder zusagt,
-- bekommt einen neuen queued_at und landet damit hinten. Das ist Absicht.
-- ---------------------------------------------------------------------------
create table if not exists rsvp (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references event(id) on delete cascade,
  user_id     uuid not null references app_user(id) on delete cascade,
  status      text not null check (status in ('in', 'waiting', 'out')),
  message     text,
  queued_at   timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (event_id, user_id)
);
create index if not exists rsvp_event_idx on rsvp(event_id, status, queued_at);

-- Vertrauen (KONZEPT.md E22): War die Person wirklich da? Bestaetigt nach
-- dem Termin von der Person, die ihn angelegt hat. Leer: noch offen.
alter table rsvp add column if not exists attended boolean;

-- Abzeichen nach einem gemeinsamen Termin, nur positiv (E22). Je Termin,
-- Person und Art hoechstens eins.
create table if not exists kudos (
  event_id    uuid not null references event(id) on delete cascade,
  from_user   uuid not null references app_user(id) on delete cascade,
  to_user     uuid not null references app_user(id) on delete cascade,
  kind        text not null check (kind in ('zuverlaessig', 'freundlich', 'puenktlich')),
  created_at  timestamptz not null default now(),
  primary key (event_id, from_user, to_user, kind),
  check (from_user <> to_user)
);
create index if not exists kudos_to_idx on kudos(to_user);

-- ---------------------------------------------------------------------------
-- Kommentarstrang pro Event (KONZEPT.md E11)
-- ---------------------------------------------------------------------------
create table if not exists comment (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references event(id) on delete cascade,
  user_id     uuid references app_user(id) on delete set null,
  body        text not null,
  deleted_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists comment_event_idx on comment(event_id, created_at);

-- Gruppenchat (KONZEPT.md E11, E21). Bei einer Serie gehoert der Chat der
-- Serie und bleibt ueber alle Wochen derselbe, dann ist event_id leer.
alter table comment add column if not exists series_id uuid references series(id) on delete cascade;
alter table comment alter column event_id drop not null;
create index if not exists comment_series_idx on comment(series_id, created_at);

-- Bis wann jemand einen Chat gelesen hat, fuer die Zahl neuer Nachrichten.
-- chat ist 'e:<termin>' oder 's:<serie>'.
create table if not exists chat_read (
  user_id  uuid not null references app_user(id) on delete cascade,
  chat     text not null,
  read_at  timestamptz not null default now(),
  primary key (user_id, chat)
);

-- Kommentare bleiben nach dem Loeschen eines Kontos stehen, ohne Autor
-- (Anzeige: "Geloeschtes Konto"). Fuer aeltere Datenbanken.
alter table comment alter column user_id drop not null;
alter table comment drop constraint if exists comment_user_id_fkey;
alter table comment add constraint comment_user_id_fkey
  foreign key (user_id) references app_user(id) on delete set null;

-- ---------------------------------------------------------------------------
-- Meldungen (KONZEPT.md E11: Pflicht, sobald Nutzer Text erzeugen koennen)
-- ---------------------------------------------------------------------------
create table if not exists report (
  id           uuid primary key default gen_random_uuid(),
  target_type  text not null check (target_type in ('place', 'event', 'comment', 'user')),
  target_id    uuid not null,
  reporter_id  uuid references app_user(id) on delete set null,
  reason       text not null,
  handled_at   timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists report_open_idx on report(handled_at, created_at);

-- ---------------------------------------------------------------------------
-- Postausgang. Im MVP wird nur protokolliert, nicht versendet.
-- Der Versand haengt an einem noch offenen Punkt in KONZEPT.md Abschnitt 10.
-- ---------------------------------------------------------------------------
create table if not exists outbox (
  id          uuid primary key default gen_random_uuid(),
  to_email    text not null,
  subject     text not null,
  body        text not null,
  sent_at     timestamptz,
  created_at  timestamptz not null default now()
);
alter table outbox add column if not exists actor_id uuid references app_user(id) on delete cascade;

-- ---------------------------------------------------------------------------
-- Ideen und Feedback aus der App. Wird gesammelt und in Schueben ausgewertet
-- (npm run feedback), nicht einzeln beantwortet.
-- ---------------------------------------------------------------------------
create table if not exists feedback (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references app_user(id) on delete set null,
  text         text not null,
  app_version  text,
  handled_at   timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists feedback_open_idx on feedback(handled_at, created_at);

-- ---------------------------------------------------------------------------
-- Freizeit statt nur Sport (KONZEPT.md E23): Kategorie des Termins, Abos
-- und Gegenden auch nach Kategorien.
-- ---------------------------------------------------------------------------
alter table event add column if not exists category text;
alter table series add column if not exists category text;
alter table subscription add column if not exists categories text[] not null default '{}';

-- Zielgruppe (E24): leer heisst fuer alle
alter table event add column if not exists for_genders text[];
alter table event add column if not exists min_age integer;
alter table event add column if not exists max_age integer;
alter table series add column if not exists for_genders text[];
alter table series add column if not exists min_age integer;
alter table series add column if not exists max_age integer;

-- Angaben zur Person, freiwillig, nur fuer Termine mit Zielgruppe. Andere
-- sehen sie nicht.
alter table app_user add column if not exists gender text check (gender in ('female', 'male', 'diverse'));
alter table app_user add column if not exists birth_year integer;
