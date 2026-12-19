import Foundation
import Testing
@testable import AccountSync

@Test("Chart measurement helpers separate measured zeros from unrecorded nulls and compute signed series totals")
func chartMeasurementsAndTotals() throws {
  let zeroWeek = Owner.Section(dict(#"""
  {"title":"Fish ID","blocks":[
    {"kind":"chart","id":"f-calls","title":"Calls by day",
     "labels":["Mon","Tue","Today","Thu","Fri","Sat","Sun"],"today":2,
     "readouts":[
       {"title":"0 named","detail":"Mon 2 Nov"},{"title":"0 named","detail":"Tue 3 Nov"},
       {"title":"0 named","detail":"Wed 4 Nov, so far"},{"title":"Still to come","detail":"Thu 5 Nov"},
       {"title":"Still to come","detail":"Fri 6 Nov"},{"title":"Still to come","detail":"Sat 7 Nov"},
       {"title":"Still to come","detail":"Sun 8 Nov"}],
     "series":[
       {"label":"Named","values":[0,0,0,null,null,null,null]},
       {"label":"No answer","values":[0,0,0,null,null,null,null]}],
     "empty":"No calls in this period yet."}
  ]}
  """#))
  guard case .chart(let quiet)? = zeroWeek.blocks.first else { Issue.record("missing quiet chart"); return }
  #expect(quiet.isEmpty)
  #expect(quiet.hasMeasuredValues)
  #expect(quiet.hasMissingValues)
  #expect(quiet.seriesTotals().map(\.total) == [0, 0])

  let allNull = Owner.Section(dict(#"""
  {"title":"Scoreboard","blocks":[
    {"kind":"chart","id":"w-star","title":"Readers who found their answer",
     "labels":["26 Oct","2 Nov"],"today":1,
     "readouts":[{"title":"readers who found their answer: not counted","detail":"Week of 26 Oct"},
                 {"title":"readers who found their answer: not counted","detail":"Week of 2 Nov, so far"}],
     "series":[{"label":"Readers who found their answer","values":[null,null]}]}
  ]}
  """#))
  guard case .chart(let missing)? = allNull.blocks.first else { Issue.record("missing all-null chart"); return }
  #expect(missing.isEmpty)
  #expect(!missing.hasMeasuredValues)
  #expect(missing.hasMissingValues)
  #expect(OwnerDetailsFormat.growthPeriodSummary(for: missing) == nil)

  let negativeGrowth = Owner.Section(dict(#"""
  {"title":"Content","blocks":[
    {"kind":"chart","id":"n-added","title":"New items by day (Vietnamese)",
     "labels":["2 Nov","3 Nov","Today"],"today":2,
     "readouts":[{"title":"0 fish","detail":"Mon"},{"title":"0 fish","detail":"Tue"},{"title":"0 fish","detail":"Wed"}],
     "series":[
       {"label":"Fish","values":[10,-2,null]},
       {"label":"Plants","values":[0,0,0]},
       {"label":"Guides and video guides","values":[null,-3,0]}]}
  ]}
  """#))
  guard case .chart(let signed)? = negativeGrowth.blocks.first else { Issue.record("missing signed chart"); return }
  #expect(OwnerDetailsFormat.growthPeriodSummary(for: signed) == "3 days: +8 fish · 0 plants · −3 guides")
}

@Test("Scoreboard vector parses all metrics, 12-week charts, grouped comparisons, countries, and unmeasured items without dropping blocks")
func scoreboardVector() throws {
  let section = Owner.Section(dict(named("section thanh-cong")["body"]!))
  let model = try #require(OwnerScoreboardModel(section: section))

  #expect(!model.intro.hasSuffix("What each measure means."))
  #expect(model.intro.contains("Weeks run Monday to Sunday, Vietnam time"))
  #expect(model.beaconAlerts.isEmpty)
  #expect(model.leadMetric.label == "Readers who found their answer")
  #expect(model.leadMetric.value == "12")
  #expect(model.leadMetric.sub != nil)
  #expect(model.secondaryMetrics.map(\.label) == [
    "Readers", "Readers from search", "Sessions with a next step", "Shop clicks per 1,000 readers"
  ])

  #expect(model.charts.count == 2)
  #expect(model.charts[0].title == "Readers who found their answer")
  #expect(model.charts[0].count == 12 && model.charts[0].today == 11 && model.charts[0].hasMissingValues)
  #expect(model.charts[1].title == "Readers" && model.charts[1].whole?.label == "Sessions")

  #expect(model.groups.map(\.title) == ["Reach", "Action", "Coming back", "Community", "App", "Content", "Quality guard"])
  #expect(model.groups.map(\.anchor) == ["g-reach", "g-act", "g-back", "g-community", "g-app", "g-supply", "g-guard"])

  let reach = model.groups[0]
  #expect(reach.items.count == 3)
  if case .comparison(let rows) = reach.items[0] {
    #expect(rows.count == 7)
    #expect(rows[0].measure == "Readers" && rows[0].thisWeek == "21" && rows[0].samePoint == "—" && rows[0].allLastWeek == "—")
  } else {
    Issue.record("expected Reach comparison table")
  }
  if case .countries(let title, _, let rows, _) = reach.items[1] {
    #expect(title == "Countries, this week")
    #expect(rows.first?.code == "VN" && rows.first?.name == "Vietnam" && rows.first?.readers == "14")
  } else {
    Issue.record("expected Countries, this week")
  }
  if case .countries(let title, _, let rows, _) = reach.items[2] {
    #expect(title == "Countries, last week")
    #expect(rows.first?.code == "VN" && rows.first?.name == "Vietnam" && rows.first?.readers == "46")
  } else {
    Issue.record("expected Countries, last week")
  }

  let community = model.groups[3]
  if case .comparison(let rows) = community.items[0] {
    #expect(rows[0].measure == "Comments approved" && rows[0].delta == "+1" && rows[0].deltaTone == .good)
  } else {
    Issue.record("expected Community comparison table")
  }

  #expect(model.notMeasuredAnchor == "g-later")
  #expect(model.notMeasured.count >= 3)
  #expect(model.notMeasured[0].name == "AdSense revenue" && model.notMeasured[0].detail?.hasPrefix("The owner grants") == true)
  #expect(model.extraBlocks.isEmpty)
  #expect(model.countingNotes.joined(separator: " ").contains("GMT+7"))
}

@Test("Scoreboard handles beacon failures, zero weeks, unknown countries, and falls back safely on unfamiliar payloads")
func scoreboardEdgeStates() throws {
  let failing = Owner.Section(dict(#"""
  {"title":"Scoreboard","blocks":[
    {"kind":"note","text":"Weeks run Monday to Sunday, Vietnam time. What each measure means."},
    {"kind":"note","text":"Couldn't load the readers' figures (Analytics Engine): timeout","tone":"bad"},
    {"kind":"figures","items":[{"label":"Readers who found their answer","value":"0"}]},
    {"kind":"chart","id":"w-star","title":"Readers who found their answer",
     "labels":["26 Oct","2 Nov"],"today":1,"missing":"not counted",
     "readouts":[{"title":"readers who found their answer: not counted","detail":"Week of 26 Oct"},
                 {"title":"0 readers who found their answer","detail":"Week of 2 Nov, so far"}],
     "series":[{"label":"Readers who found their answer","values":[null,0]}]},
    {"kind":"heading","level":2,"text":"Reach","anchor":"g-reach"},
    {"kind":"note","text":"Couldn't load the readers' figures","tone":"bad"},
    {"kind":"heading","level":3,"text":"Countries, this week"},
    {"kind":"table","columns":["Country","Readers"],"rows":[[{"text":"??"},{"text":"2"}]],"empty":"None yet."},
    {"kind":"heading","level":3,"text":"Countries, last week"},
    {"kind":"table","columns":["Country","Readers"],"rows":[],"empty":"None yet."}
  ]}
  """#))
  let model = try #require(OwnerScoreboardModel(section: failing))
  #expect(model.beaconAlerts.count == 1)
  #expect(model.charts[0].isEmpty && model.charts[0].hasMeasuredValues)
  #expect(model.groups.count == 1)
  if case .note(_, let tone) = model.groups[0].items[0] {
    #expect(tone == .bad)
  } else {
    Issue.record("expected bad note in Reach")
  }
  if case .countries(_, _, let rows, _) = model.groups[0].items[1] {
    #expect(rows[0].name == "Unknown")
  } else {
    Issue.record("expected unknown country row")
  }
  if case .countries(_, _, let rows, let empty) = model.groups[0].items[2] {
    #expect(rows.isEmpty && empty == "None yet.")
  } else {
    Issue.record("expected empty last-week countries")
  }

  let unfamiliar = Owner.Section(dict(#"{"title":"Scoreboard","blocks":[{"kind":"heading","level":2,"text":"Other"}]}"#))
  #expect(OwnerScoreboardModel(section: unfamiliar) == nil)
}

@Test("Fish ID week and 30-day vectors parse lead figures, interactive chart, keys, unmatched list, and all folded tables")
func fishIdVectors() throws {
  let weekSection = Owner.Section(dict(named("section nhan-dien-ca")["body"]!))
  let week = try #require(OwnerFishIdModel(section: weekSection))

  #expect(week.statsFailure == nil)
  let lead = try #require(week.lead)
  #expect(lead.heading == "This week so far")
  #expect(lead.figures.map(\.label) == ["Claude calls", "Claude cost", "Led to a page"])
  #expect(lead.figures.map(\.value) == ["58", "$0.63", "77%"])
  #expect(lead.chart.title == "Calls by day" && lead.chart.count == 7 && lead.chart.today == 2)
  #expect(!lead.isZeroCallPeriod && lead.zeroCallNote == nil)
  #expect(lead.chartNote == "Days in your time (GMT+7), weeks Monday to Sunday.")

  let keys = try #require(week.keys)
  #expect(keys.anchor == "key" && keys.sinceHeader == "Since 7:00" && keys.rows.count == 2)
  #expect(keys.rows[0].name == "Key 1" && keys.rows[0].subtitle == "aaaa1111")
  #expect(keys.rows[0].state == "Out of credit" && keys.rows[0].stateDetail == "until Thu 5 Nov, 9:00" && keys.rows[0].stateTone == .bad)
  #expect(keys.rows[0].calls == "6 calls" && keys.rows[0].callsDetail == "all answered")
  #expect(keys.detailTable?.folded == "Since 7:00, in detail" && keys.detailTable?.id == "t2")

  let unmatched = try #require(week.unmatched)
  #expect(unmatched.rows.count == 1)
  #expect(unmatched.rows[0].scientificName == "Betta macrostoma" && unmatched.rows[0].count == 13 && unmatched.rows[0].averageConfidence == "80%" && unmatched.rows[0].share == 1)

  let more = try #require(week.more)
  #expect(more.tables.compactMap(\.folded) == [
    "Every period side by side", "Cost by day", "Tokens in by day", "Tokens out by day", "Every request"
  ])
  #expect(more.tables.last?.figure == "59")
  #expect(week.extraBlocks.isEmpty)

  let monthSection = Owner.Section(dict(named("period: fish ID, 30 days")["body"]!))
  let month = try #require(OwnerFishIdModel(section: monthSection))
  #expect(month.lead?.heading == "30 days to yesterday")
  #expect(month.lead?.figures.map(\.value) == ["570", "$6.21", "75%"])
  #expect(month.lead?.chart.count == 30 && month.lead?.chart.today == nil)
  #expect(month.more?.tables.last?.figure == "578")
}

@Test("Fish ID handles zero-call periods, failed stats, missing keys, bad secret note, and unfamiliar fallback")
func fishIdEdgeStates() throws {
  let zeroWeek = Owner.Section(dict(#"""
  {"tz":"Asia/Ho_Chi_Minh","title":"Fish ID","period":"week",
   "periods":[{"key":"week","label":"This week"},{"key":"d30","label":"30 days"}],
   "blocks":[
     {"kind":"heading","level":3,"text":"This week so far"},
     {"kind":"figures","items":[
       {"label":"Claude calls","value":"0"},
       {"label":"Claude cost","value":"$0.00"},
       {"label":"Led to a page","value":"—"}
     ]},
     {"kind":"chart","id":"f-calls","title":"Calls by day",
      "labels":["Mon","Tue","Today","Thu","Fri","Sat","Sun"],"today":2,
      "readouts":[
        {"title":"0 named","detail":"Mon 2 Nov"},{"title":"0 named","detail":"Tue 3 Nov"},
        {"title":"0 named","detail":"Wed 4 Nov, so far"},{"title":"Still to come","detail":"Thu 5 Nov"},
        {"title":"Still to come","detail":"Fri 6 Nov"},{"title":"Still to come","detail":"Sat 7 Nov"},
        {"title":"Still to come","detail":"Sun 8 Nov"}],
      "series":[
        {"label":"Named","values":[0,0,0,null,null,null,null]},
        {"label":"No answer","values":[0,0,0,null,null,null,null]},
        {"label":"Stopped before Claude","values":[0,0,0,null,null,null,null],"tone":"mute"}],
      "empty":"No calls in this period yet."},
     {"kind":"note","text":"Days in your time (GMT+7), weeks Monday to Sunday.","tone":"muted"},
     {"kind":"heading","level":2,"text":"Anthropic keys","anchor":"key"},
     {"kind":"note","text":"No keys set (ANTHROPIC_KEYS): fish ID is off.","tone":"muted"},
     {"kind":"heading","level":2,"text":"Guessed often, no page yet"},
     {"kind":"table","columns":["Scientific name","Times","Sure, on average"],"rows":[],"empty":"None yet."}
   ]}
  """#))
  let parsed = try #require(OwnerFishIdModel(section: zeroWeek))
  let lead = try #require(parsed.lead)
  #expect(lead.isZeroCallPeriod)
  #expect(lead.zeroCallNote?.contains("this week") == true)
  #expect(lead.zeroCallNote?.contains("Switch periods") == true)
  #expect(lead.chart.isEmpty && lead.chart.hasMeasuredValues)
  #expect(parsed.keys?.emptyNote == "No keys set (ANTHROPIC_KEYS): fish ID is off.")
  #expect(parsed.unmatched?.rows.isEmpty == true && parsed.unmatched?.empty == "None yet.")

  let statsDown = Owner.Section(dict(#"""
  {"title":"Fish ID","blocks":[
    {"kind":"note","text":"Couldn't load the fish ID log: AE error","tone":"bad"},
    {"kind":"heading","level":2,"text":"Anthropic keys","anchor":"key"},
    {"kind":"table","columns":["Key","State","Since 7:00"],"rows":[[{"text":"Key 1","sub":"aaaa"},{"text":"Working"},{"text":"1 call","sub":"all answered"}]]},
    {"kind":"note","text":"1 line of ANTHROPIC_KEYS can't be read and is skipped: fix the secret.","tone":"bad"}
  ]}
  """#))
  let degraded = try #require(OwnerFishIdModel(section: statsDown))
  #expect(degraded.statsFailure != nil && degraded.lead == nil)
  #expect(degraded.keys?.rows.count == 1 && degraded.keys?.badSecretNote != nil)

  let unfamiliar = Owner.Section(dict(#"{"title":"Fish ID","blocks":[{"kind":"note","text":"hello"}]}"#))
  #expect(OwnerFishIdModel(section: unfamiliar) == nil)
}

@Test("Content and engine vector parses Quality, Totals, Growth totals, Engine alert and 8-col sources, Missing, and expandable low-score reviews")
func contentVector() throws {
  let section = Owner.Section(dict(named("section noi-dung")["body"]!))
  let model = try #require(OwnerContentModel(section: section))

  #expect(model.buildNote.hasPrefix("From the build of Wed 4 Nov, 13:00."))
  #expect(model.sections.count == 10)

  // 1. Quality
  guard case .quality(let quality) = model.sections[0] else { Issue.record("expected Quality first"); return }
  #expect(quality.anchor == "chat-luong" && quality.statusNote == nil)
  #expect(quality.summaryFigures.map(\.label) == ["Pages with data", "Ranked", "Search Console"])
  #expect(quality.lists.map(\.title) == ["Rewrite first", "Decaying", "Gaps: asked for, not written", "Best pages", "Worst pages"])
  if case .scored(let rows, _) = quality.lists[0].kind {
    #expect(rows.count == 1 && rows[0].page.title == "Cá boraras đỏ" && rows[0].score == "28" && rows[0].page.to != nil)
  } else {
    Issue.record("expected Rewrite first scored list")
  }
  if case .gaps(let rows, _) = quality.lists[2].kind {
    #expect(rows.count == 2 && rows[0].askedFor == "cá betta ăn gì" && rows[0].source == "Google")
  } else {
    Issue.record("expected Gaps list")
  }
  #expect(quality.extraBlocks.isEmpty)

  // 2. Totals
  guard case .totals(let totals) = model.sections[1] else { Issue.record("expected Totals second"); return }
  #expect(totals.anchor == "tong" && totals.figures.count == 4 && totals.rows.count == 8)
  #expect(totals.rows[0].kind == "Fish" && totals.rows[0].items == "730" && totals.rows[0].indonesian == "150" && totals.rows[0].thai == "95" && totals.rows[0].malay == "0")

  // 3. Growth
  guard case .growth(let growth) = model.sections[2] else { Issue.record("expected Growth third"); return }
  #expect(growth.anchor == "tang" && growth.charts.count == 2 && growth.extraBlocks.isEmpty)
  #expect(growth.charts[0].periodSummary == "9 days: +30 fish · +2 plants · +10 guides")
  #expect(growth.charts[1].periodSummary == "9 days: +100 Indonesian · +15 Thai · 0 Malay")
  #expect(growth.bySourceTitle == "By source, since 26 Oct" && growth.bySourceRows.first?.source == "Seriously Fish" && growth.bySourceRows.first?.added == "+20")

  // 4. Engine
  guard case .engine(let engine) = model.sections[3] else { Issue.record("expected Engine fourth"); return }
  #expect(engine.anchor == "engine")
  #expect(engine.waitAlert?.contains("Cloudflare, Turnstile") == true)
  #expect(engine.videoFigures.map(\.label) == ["Videos to write", "Written", "Skipped", "Failed 3 times"])
  #expect(engine.videoChart?.count == 30)
  #expect(engine.rewriteFigures.count == 2 && engine.rewriteFigures[0].meter != nil)
  #expect(engine.sources.count == 2)
  let firstSource = engine.sources[0]
  #expect(firstSource.name == "2Hr Aquarist" && firstSource.badge == "needs you" && firstSource.tone == .wait)
  #expect(firstSource.waiting == "130" && firstSource.failed == "5" && firstSource.blocked == "5")
  #expect(firstSource.lastChange == "Wed 4 Nov, 12:00" && firstSource.found == "300 / 340" && firstSource.made == "120" && firstSource.skipped == "40")
  #expect(engine.footnote?.contains("Last run on the build machine") == true)
  #expect(engine.extraBlocks.isEmpty)

  // 5. Missing + low score reviews
  guard case .missing(let missing) = model.sections[4] else { Issue.record("expected Missing fifth"); return }
  #expect(missing.anchor == "thieu" && missing.kinds.count == 2)
  #expect(missing.kinds[0].title == "Fish · 730 items" && missing.kinds[0].items.count == 2 && missing.kinds[0].items[0].foldedTable?.id == "t9")
  let low = try #require(missing.lowScore)
  #expect(low.counts.count == 3 && low.rows.count == 30 && low.moreNote == "And 5 more.")
  #expect(low.rows[0].score == "0.50" && low.rows[0].readers == nil)
  #expect(low.rows[0].review.title.contains("Phụ đề tự động") && low.rows[0].review.title.contains("Keep them hedged & <don't> give"))
  #expect(low.rows[0].review.text == "Review of the video guide, 3 Nov · 3 notes")

  // 6. Photos queue count stays plain (never wait orange)
  guard case .generic(let photos) = model.sections[5] else { Issue.record("expected Photos sixth"); return }
  #expect(photos.anchor == "anh")
  if case .figures(let items) = photos.blocks[0] {
    let mirror = items.first { $0.label == "Waiting to copy to the photo server" }
    #expect(mirror?.value == "14" && mirror?.delta == nil)
  } else {
    Issue.record("expected Photos figures")
  }

  // 7. How it's counted collects Quality HELP, nightly 3:17 timing, 30-day windows, and < 0.75 bar
  let joined = model.countingNotes.joined(separator: "\n")
  #expect(joined.contains("Score, 0 to 100"))
  #expect(joined.contains("3:17"))
  #expect(joined.contains("30-day"))
  #expect(joined.contains("0.75"))
}

@Test("Content and engine handles null scores, 5-column low-score rows with Readers, short growth history, and failed stats fallback")
func contentEdgeStates() throws {
  let edge = Owner.Section(dict(#"""
  {"tz":"Asia/Ho_Chi_Minh","title":"Content and engine","blocks":[
    {"kind":"note","text":"From the build of Wed 4 Nov, 13:00."},
    {"kind":"heading","level":2,"text":"Quality","anchor":"chat-luong"},
    {"kind":"note","text":"Score, 0 to 100. Reading and search."},
    {"kind":"figures","items":[{"label":"Pages with data","value":"1"}]},
    {"kind":"heading","level":3,"text":"Decaying"},
    {"kind":"note","text":"Down 30%","tone":"muted"},
    {"kind":"table","columns":["Page","Score","Why"],"rows":[[{"text":"Cá X","href":"/ca/x/"},{"text":"—"},{"text":"No recent tabs"}]]},
    {"kind":"heading","level":2,"text":"Growth","anchor":"tang"},
    {"kind":"note","text":"The totals are saved once a night; growth shows after two nights.","tone":"muted"},
    {"kind":"heading","level":2,"text":"Engine","anchor":"engine"},
    {"kind":"note","text":"This build has no engine-state.","tone":"muted"},
    {"kind":"heading","level":2,"text":"Missing","anchor":"thieu"},
    {"kind":"heading","level":3,"text":"Out of search for a low score"},
    {"kind":"table","columns":["Page","Kind","Score","Readers","Last review"],"rows":[
      [{"text":"/ca/a/","href":"/ca/a/"},{"text":"Fish","sub":"Vietnamese"},{"text":"0.62"},{"text":"14"},{"text":"Short note","sub":"Review, 4 Nov"}]
    ]}
  ]}
  """#))
  let parsed = try #require(OwnerContentModel(section: edge))
  if case .quality(let q) = parsed.sections[0], case .scored(let rows, _) = q.lists[0].kind {
    #expect(rows[0].score == "—")
  } else {
    Issue.record("expected Decaying null score")
  }
  if case .growth(let g) = parsed.sections[1] {
    #expect(g.statusNote?.tone == .muted && g.charts.isEmpty)
  } else {
    Issue.record("expected short-history Growth")
  }
  if case .engine(let e) = parsed.sections[2] {
    #expect(e.statusNote?.text == "This build has no engine-state.")
  } else {
    Issue.record("expected no-engine status")
  }
  if case .missing(let m) = parsed.sections[3], let row = m.lowScore?.rows.first {
    #expect(row.readers == "14" && row.score == "0.62" && row.review.title == "Short note" && row.review.text == "Review, 4 Nov")
  } else {
    Issue.record("expected 5-column low-score row with Readers")
  }

  let statsFailed = Owner.Section(dict(#"{"title":"Content and engine","blocks":[{"kind":"note","text":"Couldn't load content.json","tone":"bad"}]}"#))
  #expect(OwnerContentModel(section: statsFailed) == nil)
}
