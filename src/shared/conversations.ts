// A conversation belongs to a room character. Only the server can create contacts.
export const TOPICS = ['Work', 'Family', 'Lately', 'Nearby', 'Neighbors', 'Job leads', 'Rumors'] as const;
export type Topic = typeof TOPICS[number];
export interface Encounter {
  id: number;
  name: string;
  when: string;
  where: string;
  feeling: string;
  notes: Partial<Record<Topic | 'Greeting' | 'Offer', string>>;
  contact?: boolean;
}
export type Ask = { t: 'ask'; ped: number; topic: Topic | 'Wellbeing' | 'Offer'; firm?: number };
export type SocialRequest = Ask | { t: 'journal'; page: number } | { t: 'reach'; id: number; via: 'call' | 'text' };
export type SocialReply =
  | { t: 'topics'; ped: number; name: string; wellbeing?: true; firms: [number, string][] }
  | { t: 'overheard'; ped: number; name: string; says: string }
  | { t: 'journal'; page: number; more: boolean; entries: Encounter[]; contacts: [number, string][] }
  | { t: 'callback'; name: string; says: string };
