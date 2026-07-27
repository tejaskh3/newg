export interface Framing {
  leaning: string;
  reasoning: string;
  emphasis: string[];
  omissions: string[];
  steelman: string;
  sourceCount: number;
}

export interface Source {
  name: string;
  kind: string;
  leaning: string;
  title: string;
  url: string;
  publishedAt: string;
}

export interface Topic {
  rank: number;
  title: string;
  oneLine: string;
  whyItMatters: string;
  neutralSummary: string;
  disputedFacts: string[];
  publicSentiment: string | null;
  framings: Framing[];
  sources: Source[];
}

export interface DigestDto {
  date: string;
  status: string;
  generatedAt: string;
  topics: Topic[];
}

export interface DigestListEntry {
  date: string;
  status: string;
  topics: number;
}
