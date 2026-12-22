export interface RiotAccount {
    puuid: string;
    gameName: string;
    tagLine: string;
}

export interface Participant {
    puuid: string;
    participantId: number;
    riotIdGameName: string;
    riotIdTagline: string;
    championName: string;
    kills: number;
    deaths: number;
    assists: number;
    totalMinionsKilled: number;
    neutralMinionsKilled: number;
    goldEarned: number;
    totalDamageDealtToChampions: number;
    teamPosition: string;
    teamId: number;
    win: boolean;
    item0: number;
    item1: number;
    item2: number;
    item3: number;
    item4: number;
    item5: number;
    item6: number;
}

export interface MatchDetails {
    metadata: {
        matchId: string;
        participants: string[];
    };
    info: {
        gameDuration: number;
        gameVersion: string;
        queueId: number;
        participants: Participant[];
    };
}
export interface Position {
    x: number;
    y: number;
}

export interface TimelineEvent {
    type: string;
    timestamp: number;
    killerId?: number;
    victimId?: number;
    assistingParticipantIds?: number[];
    participantId?: number;
    itemId?: number;
    beforeId?: number;
    afterId?: number;
    goldGain?: number;
    position?: Position;
}

export interface ParticipantFrame {
    participantId: number;
    currentGold: number;
    totalGold: number;
    level: number;
    xp: number;
    minionsKilled: number;
    jungleMinionsKilled: number;
    position: Position;
}

export interface TimelineFrame {
    timestamp: number;
    events: TimelineEvent[];
    participantFrames: Record<string, ParticipantFrame>;
}

export interface MatchTimeline {
    metadata: {
        matchId: string;
        participants: string[];
    };
    info: {
        frameInterval: number;
        frames: TimelineFrame[];
    };
}

export interface StoredMatch {
    match: MatchDetails;
    timeline: MatchTimeline;
}
