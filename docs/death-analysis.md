# RC-001 — Player Death Analysis

## Module & File Architecture

```mermaid
flowchart LR
    Data["data/<matchId>/\nmatch.json + timeline.json"] --> Storage["storage.service.ts\nloadMatch()"]
    Storage --> Index["index.ts\n(CLI: matchId + puuid or gameName#tagLine)"]
    Index --> Analysis["analysis.service.ts\n(pure entry point / re-exports)"]
    Analysis --> PlayerSvc["player.service.ts\nfindPlayer(), findPlayerByRiotId(), findLaneOpponent()"]
    Analysis --> DeathSvc["death-analysis.service.ts\nanalyzePlayerDeaths()"]
    DeathSvc --> PlayerSvc
    DeathSvc --> TimeUtil["time.utils.ts\nformatGameTime()"]
    DeathSvc --> AnalysisTypes["analysis.types.ts\nPlayerDeath"]
    DeathSvc --> RiotTypes["riot.types.ts\nMatchDetails, MatchTimeline, Position"]
```

## Step-by-Step Flow Inside `analyzePlayerDeaths`

```mermaid
flowchart TD
    Start["Input: (match, timeline, puuid)"] --> CheckMatchId{"match.metadata.matchId ===\ntimeline.metadata.matchId?"}
    CheckMatchId -- "No" --> ThrowMismatch["Throw Error:\nMatch ID mismatch"]
    CheckMatchId -- "Yes" --> FindPlayer{"findPlayer(match, puuid)"}
    FindPlayer -- "Not found" --> ThrowErr["Throw Error:\nMissing player with puuid..."]
    FindPlayer -- "Found" --> BuildMap["Build Map once:\nparticipantId -> championName\n(O(1) lookups)"]
    BuildMap --> Loop["Loop all frames & events\nin timeline.info.frames"]
    Loop --> CheckKill{"event.type === 'CHAMPION_KILL'\nAND victimId === target.participantId?"}
    CheckKill -- "No" --> Skip["Skip event\n(non-deaths, kills, other players)"]
    Skip --> Loop
    CheckKill -- "Yes" --> Transform["Build PlayerDeath object:\n- gameTime via formatGameTime()\n- killer: Map.get(killerId) ?? null\n- assists: mapped IDs (unknowns filtered)\n- position: cloned { x, y } or null"]
    Transform --> Push["Push to new deaths[] array"]
    Push --> Loop
    Loop -- "Done looping" --> Sort["Sort deaths[] by timestamp ascending\n(original match & timeline untouched)"]
    Sort --> Return["Return PlayerDeath[]\n([] if zero deaths)"]
```
